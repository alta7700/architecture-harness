import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { differences } from './storefront-sdk.mjs';
import { staticRoutes } from './storefront-routes.mjs';
import { inspectStorefront } from './storefront-source.mjs';
import { routeInventory } from './route-inventory.mjs';
import { compareContracts } from './contracts.mjs';
import { DockerRun } from './remote-docker.mjs';
import { contractWorker, contractInputs, dependencyImage, materialize, nodeImage, scratch } from './container.mjs';

export function checkPublicApi({ files, sources, manifests, binding, baseline, feature, assets = [] }) {
  const sha = (text) => createHash('sha256').update(text).digest('hex');
  const site = binding.storefront;
  const apiSources = site
    ? Object.fromEntries(Object.entries(sources).filter(([p]) => !p.startsWith(site.root + '/')))
    : sources;
  const inventory = routeInventory(apiSources, binding);
  const blocking = [],
    gaps = [];
  const observed = { inventory, nodeImage };
  const reactRoot =
    site && binding.clientConfig
      ? binding.clientConfig.slice(0, binding.clientConfig.lastIndexOf('/') + 1)
      : null;
  const covered = new Set(Object.keys(apiSources).filter((p) => !reactRoot || !p.startsWith(reactRoot)));
  const source = files[binding.server.file];
  if (!source || sha(source) !== binding.server.sha256)
    gaps.push({
      location: binding.server.file,
      reason: 'Bound server entry no longer certifies this HTTP adapter'
    });
  const run = new DockerRun();
  try {
    const image = dependencyImage(manifests, run);
    scratch('architecture-contract-', (dir) => {
      materialize(dir, files);
      const mounts = contractInputs(run, files);
      const invoke = (request) => contractWorker(image, dir, request, { run, mounts });
      if (site)
        observed.materialized = Object.fromEntries(
          Object.entries(files)
            .filter(([p, v]) => typeof v !== 'string' || p.endsWith('.astro'))
            .map(([p, v]) => {
              const contents = readFileSync(join(dir, p));
              if (!contents.equals(typeof v === 'string' ? Buffer.from(v) : Buffer.from(v.base64, 'base64')))
                gaps.push({ location: p, reason: 'Materialized bytes differ' });
              return [p, sha(contents)];
            })
        );
      const rendered = invoke({ mode: 'render', binding });
      if (!rendered?.paths) throw Error('Missing isolated renderer result');
      const document = JSON.stringify(rendered, null, 2) + '\n';
      observed.documentSha256 = sha(document);
      const compared = compareContracts(rendered, baseline, feature, inventory);
      blocking.push(...compared.blocking);
      gaps.push(...compared.gaps);
      if (files[binding.schema] !== document)
        blocking.push({ location: binding.schema, reason: 'Stale generated OpenAPI' });
      if (site) {
        const routes = staticRoutes(site, files);
        observed.staticRoutes = routes.routes;
        gaps.push(...routes.gaps);
        const { generated } = invoke({
          mode: 'storefront-sdk',
          binding,
          document: rendered
        });
        const expectedPrefix = site.sdk + '/';
        const actual = Object.fromEntries(
          Object.entries(files)
            .filter(([p]) => p.startsWith(expectedPrefix))
            .map(([p, v]) => [p.slice(expectedPrefix.length), v])
        );
        for (const file of differences(generated, actual))
          blocking.push({ location: expectedPrefix + file, reason: 'Stale generated SDK output' });
        observed.sdkSha256 = sha(
          JSON.stringify(Object.entries(generated).sort(([a], [b]) => a.localeCompare(b)))
        );
        const ids = inventory.routes.map((r) => r.operationId);
        const exports = ts
          .createSourceFile('sdk.gen.ts', generated['sdk.gen.ts'], ts.ScriptTarget.Latest, true)
          .statements.flatMap((s) =>
            ts.isVariableStatement(s) && s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
              ? s.declarationList.declarations.map((d) => d.name.getText())
              : []
          );
        if (
          ids.some((id) => !id || !exports.includes(id)) ||
          new Set(ids).size !== ids.length ||
          new Set(exports).size !== exports.length
        )
          blocking.push({
            location: binding.registry,
            reason: 'Missing or colliding operation identity in the public SDK'
          });
        const manifest = JSON.parse(manifests[site.root + '/package.json']);
        const checked = inspectStorefront({
          files,
          root: site.root + '/src',
          sdk: site.sdk,
          assets,
          dependencies: Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }),
          callers: site.callers,
          buildAdapter: site.buildAdapter,
          browserAdapter: site.browserAdapter,
          apiPath: site.apiPath,
          apiOrigin: site.apiOrigin
        });
        gaps.push(...checked.gaps);
        blocking.push(...checked.blocking);
        observed.callers = checked.operations;
        observed.callerWitnesses = checked.witnesses;
        for (const witness of checked.witnesses.filter((w) => w.realm === 'browser')) {
          if (witness.origin !== 'same-origin')
            gaps.push({ location: witness.file, reason: 'Unresolved browser SDK client origin' });
        }
        const compile = invoke({ mode: 'storefront-compile', binding, generated });
        observed.storefrontCompiler = compile;
        for (const path of new Set([
          ...checked.covered,
          ...site.pages,
          site.buildAdapter,
          site.browserAdapter
        ])) {
          if (compile.covered?.includes(path)) covered.add(path);
          else gaps.push({ location: path, reason: 'Missing from Astro compiler inputs' });
        }
        for (const path of Object.keys(sources)) {
          if (path.startsWith(site.sdk + '/')) covered.add(path); // Covered by exact generated-tree comparison above.
        }
        if (!Array.isArray(compile.covered) || !Number.isInteger(compile.exit))
          gaps.push({
            location: site.root,
            reason: 'Missing real Astro compiler result: ' + compile.diagnostic
          });
        else if (compile.exit)
          blocking.push({
            location: site.root,
            reason: 'Storefront fails against fresh SDK: ' + compile.diagnostic
          });
      }
      if (binding.clientTypes) {
        const { types } = invoke({ mode: 'types', binding, document: rendered });
        if (typeof types !== 'string') throw Error('Missing generated TypeScript output');
        observed.clientSha256 = sha(types);
        if (files[binding.clientTypes] !== types)
          blocking.push({ location: binding.clientTypes, reason: 'Stale generated client' });
        const compile = invoke({ mode: 'compile', binding, types });
        observed.compiler = compile;
        if (reactRoot)
          for (const path of Object.keys(sources).filter((p) => p.startsWith(reactRoot))) {
            if (compile.covered?.includes(path)) covered.add(path);
            else gaps.push({ location: path, reason: 'Missing from React compiler inputs' });
          }
        if (compile.exit === null || !Number.isInteger(compile.exit))
          throw Error('Missing real client compiler result');
        if (compile.exit !== 0)
          blocking.push({
            location: binding.clientConfig,
            reason: 'Client fails against fresh types: ' + compile.diagnostic
          });
      }
    });
  } catch (error) {
    gaps.push({ location: 'isolated contract worker', reason: error.message });
  } finally {
    run.cleanup(gaps);
  }
  return {
    exit: gaps.length ? 2 : blocking.length ? 1 : 0,
    covered: [...covered],
    observed,
    blocking,
    gaps
  };
}
