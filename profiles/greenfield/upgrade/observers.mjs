import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { jsonAt } from './project.mjs';

// The immutable 0.3.0 fixture verifier also inspects original observers on D/D.
// Use its actual parser so an incomplete target is reported before asking for adoption.
export async function inspectLegacyObservers(project, base, installed, catalog, db) {
  const policy = jsonAt(project, base, '.architecture/project.json');
  const probes = jsonAt(project, base, policy.greenfield.transactionProbes);
  const inventory = jsonAt(project, base, policy.greenfield.transactions);
  if (installed.version === '0.3.1') {
    const { observerScope, analyzeSelect } = await import(
      pathToFileURL(join(installed.tools, 'observer-scope.mjs'))
    );
    const { readPostgres } = await import(pathToFileURL(join(installed.tools, 'postgres-catalog.mjs')));
    return assessObservers(inventory, probes, (sql) =>
      observerScope(sql, catalog, (query) =>
        analyzeSelect((statement) => readPostgres(db, statement), query),
      ),
    );
  }
  const { sqlEffects } = await import(pathToFileURL(join(installed.tools, 'sql-effects.mjs')));
  return assessObservers(inventory, probes, sqlEffects);
}

export async function assessObservers(inventory, probes, sqlEffects) {
  const observations = [];
  const expected = new Set(inventory.commands.map((item) => item.owner + '.' + item.operation));
  if (!expected.size || expected.size !== inventory.commands.length)
    throw Error('Empty or ambiguous UoW command inventory');
  for (const command of new Set([...expected, ...Object.keys(probes.commands)])) {
    const recipe = probes.commands[command];
    if (!expected.has(command) || !recipe) {
      observations.push({
        command,
        reasons: [recipe ? 'Unbound transaction recipe' : 'Missing transaction recipe'],
      });
      continue;
    }
    if (recipe.shared) continue;
    const { effects, reads, gaps } = await sqlEffects(recipe.observe);
    const reasons = [...gaps];
    if (effects.length) reasons.push('Observer contains a write');
    if (!reads.length) reasons.push('Observer has no identified local table');
    if (reads.some((name) => !/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(name))) {
      reasons.push('Observer reads an unsupported relation');
    }
    observations.push({ command, reasons });
  }
  return {
    rule: 'UOW-01',
    stage: 'legacy observer compatibility',
    observations,
    exit: observations.some(({ reasons }) => reasons.length) ? 2 : 0,
  };
}
