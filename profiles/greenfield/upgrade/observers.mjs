import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { jsonAt } from './project.mjs';

// The immutable 0.3.0 fixture verifier also inspects original observers on D/D.
// Use its actual parser so an incomplete target is reported before asking for adoption.
export async function inspectLegacyObservers(project, base, installed) {
  const policy = jsonAt(project, base, '.architecture/project.json');
  const probes = jsonAt(project, base, policy.greenfield.transactionProbes);
  const { sqlEffects } = await import(pathToFileURL(join(installed.tools, 'sql-effects.mjs')));
  const observations = [];
  for (const [command, recipe] of Object.entries(probes.commands)) {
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
  return { rule: 'UOW-01', stage: 'legacy observer compatibility', observations,
    exit: observations.some(({ reasons }) => reasons.length) ? 2 : 0 };
}
