import { createHash } from 'node:crypto';
import { routeInventory } from './route-inventory.mjs';
import { compareContracts } from './contracts.mjs';
import { contractWorker, dependencyImage, materialize, nodeImage, scratch } from './container.mjs';

export function checkPublicApi({ files, sources, manifests, binding, baseline, feature }) {
  const sha = (text) => createHash('sha256').update(text).digest('hex');
  const inventory = routeInventory(sources, binding);
  const blocking = [],
    gaps = [];
  const observed = { inventory, nodeImage };
  const source = files[binding.server.file];
  if (!source || sha(source) !== binding.server.sha256)
    gaps.push({
      location: binding.server.file,
      reason: 'Bound server entry no longer certifies this HTTP adapter'
    });
  try {
    const image = dependencyImage(manifests);
    scratch('architecture-contract-', (dir) => {
      materialize(dir, files);
      const rendered = contractWorker(image, dir, { mode: 'render', binding });
      if (!rendered?.paths) throw Error('Missing isolated renderer result');
      const document = JSON.stringify(rendered, null, 2) + '\n';
      observed.documentSha256 = sha(document);
      const compared = compareContracts(rendered, baseline, feature, inventory);
      blocking.push(...compared.blocking);
      gaps.push(...compared.gaps);
      if (files[binding.schema] !== document)
        blocking.push({ location: binding.schema, reason: 'Stale generated OpenAPI' });
      const { types } = contractWorker(image, dir, { mode: 'types', binding, document: rendered });
      if (typeof types !== 'string') throw Error('Missing generated TypeScript output');
      observed.clientSha256 = sha(types);
      if (files[binding.clientTypes] !== types)
        blocking.push({ location: binding.clientTypes, reason: 'Stale generated client' });
      const compile = contractWorker(image, dir, { mode: 'compile', binding, types });
      observed.compiler = compile;
      if (compile.exit === null || !Number.isInteger(compile.exit))
        throw Error('Missing real client compiler result');
      if (compile.exit !== 0)
        blocking.push({
          location: binding.clientConfig,
          reason: 'Client fails against fresh types: ' + compile.diagnostic
        });
    });
  } catch (error) {
    gaps.push({ location: 'isolated contract worker', reason: error.message });
  }
  return {
    exit: gaps.length ? 2 : blocking.length ? 1 : 0,
    covered: Object.keys(sources),
    observed,
    blocking,
    gaps
  };
}
