import { posix } from 'node:path';
import ts from 'typescript';
import { staticRoutes } from './storefront-routes.mjs';
import { inspectStorefront } from './storefront-source.mjs';

// All inputs are read from the selected commit. Site configuration is never executed during discovery.
export function discoverSite(root, paths, read, manifest) {
  const config = root + '/astro.config.mjs',
    prefix = root + '/src/';
  const pages = paths.filter((p) => p.startsWith(prefix + 'pages/')).sort();
  const candidates = paths.filter(
    (p) => p.startsWith(root + '/') && /(?:sdk\.gen\.ts|\.astro|\.[cm]?[jt]sx?|\.css)$/.test(p)
  );
  const files = Object.fromEntries(candidates.map((p) => [p, read(p)]));
  const gaps = [];
  if (!files[config]) return { pages, gaps: ['Missing Astro config ' + config] };
  const sdkFiles = candidates.filter((p) => p.endsWith('/sdk.gen.ts'));
  const sdk = sdkFiles.length === 1 ? posix.dirname(sdkFiles[0]) : '';
  if (!sdk) gaps.push('Resolve the generated SDK directory for ' + root);
  const routes = staticRoutes({ root, config, pages }, files);
  gaps.push(...routes.gaps.map((g) => g.location + ': ' + g.reason));
  const assets = candidates.filter((p) => p.endsWith('.css'));
  const observed = inspectStorefront({
    files,
    root: root + '/src',
    sdk,
    assets,
    dependencies: Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }),
    callers: Object.fromEntries(pages.map((p) => [p, []]))
  });
  gaps.push(...observed.gaps.map((g) => g.location + ': ' + g.reason));
  const links = observed.links;
  const adapters = links.filter((e) => sdk && e.to.startsWith(sdk + '/') && !e.from.startsWith(sdk + '/'));
  const realms = {};
  for (const name of ['build', 'browser']) {
    const queue = links
      .filter((e) => e.realm === name || (name === 'build' && pages.includes(e.from) && e.realm === 'module'))
      .map((e) => e.to);
    const reached = new Set(queue);
    for (const entry of queue)
      for (const edge of links.filter((e) => e.from === entry))
        if (!reached.has(edge.to)) {
          reached.add(edge.to);
          queue.push(edge.to);
        }
    realms[name] = [...new Set(adapters.filter((e) => reached.has(e.from)).map((e) => e.from))].sort();
  }
  if (!realms.build.length || !realms.browser.length)
    gaps.push('Resolve build and browser SDK caller entries for ' + root);
  const sdkSource = ts.createSourceFile('sdk.ts', files[sdkFiles[0]] ?? '', ts.ScriptTarget.Latest, true);
  const routesUsed = new Set();
  function visit(n) {
    if (
      ts.isPropertyAssignment(n) &&
      n.name.getText(sdkSource) === 'url' &&
      ts.isStringLiteral(n.initializer)
    )
      routesUsed.add(n.initializer.text);
    ts.forEachChild(n, visit);
  }
  visit(sdkSource);
  const apiPaths = [...routesUsed].sort();
  const origins = realms.browser.flatMap((p) =>
    files[p].includes('window.location.origin') ? [{ file: p, origin: 'same-origin' }] : []
  );
  if (!apiPaths.length || !origins.length)
    gaps.push('Resolve public SDK request paths and browser API origin for ' + root);
  return {
    pages,
    sdk,
    adapters: realms,
    apiPaths,
    origins,
    assets,
    imports: links,
    operations: observed.operations,
    gaps
  };
}
