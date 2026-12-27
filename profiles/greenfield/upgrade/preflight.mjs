import { inspectLegacyObservers } from './observers.mjs';
import { jsonAt, resolveBase } from './project.mjs';
import { verifyCurrent, versionOf } from './releases.mjs';
import { measureSchema } from './schema.mjs';

// This phase collects evidence. Adoption and publication must use their own verified receipts.
export async function inspectUpgradeInputs({ project, branch, source, target, adminUrl }) {
  const { base, ref } = resolveBase(project, branch);
  const oldVersion = versionOf(source.runner);
  const targetVersion = versionOf(target.runner);
  if (oldVersion !== '0.2.1' || !['0.3.0', '0.3.1'].includes(targetVersion))
    throw Error('Unsupported checker pair');
  const adoption = verifyCurrent(project, base, source);
  const policy = jsonAt(project, base, '.architecture/project.json');
  if (
    policy.profile !== 'greenfield-astro@0.1.0' ||
    !['backend', 'react', 'astro'].every((role) => policy.greenfield.workspaces.some((w) => w.role === role))
  ) {
    throw Error('Expected the adopted mixed Astro/React profile');
  }

  const result = {
    phase: 'preparation',
    base,
    ref,
    origin: adoption.origin,
    oldVersion,
    targetVersion,
  };
  // An unsupported immutable observer already precludes adoption. No database or project changes are needed.
  let observers;
  if (targetVersion === '0.3.0') {
    observers = await inspectLegacyObservers(project, base, target);
    if (observers.exit) return { ...result, observers, exit: observers.exit };
  }
  const schema = await measureSchema(project, base, target, adminUrl, async ({ observed, db }) => {
    if (!observers)
      observers = await inspectLegacyObservers(project, base, target, observed.business.catalog, db);
  });
  return { ...result, observers, schema, exit: observers.exit };
}
