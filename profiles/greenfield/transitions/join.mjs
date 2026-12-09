import { isDeepStrictEqual as same } from 'node:util';

export function verifySchemaPair(expected, application, harness) {
  const {schema, change, shared} = expected;
  const evidence = harness.evidence;
  if (application.change !== change || harness.change !== change ||
      !same(application.schema, schema) || !same(evidence.schema, schema) ||
      harness.input.effectivePolicySha256 !== schema.effectivePolicySha256)
    throw Error('Schema decision, policy, submitted change or migration inputs differ from Git');
  const db = evidence.database;
  if (!same(db, application.database) || db?.version !== 1 || !/^18\d{4}$/.test(db.server) ||
      db.schemaSha256 !== schema.expected.schemaSha256 || db.businessSchemaSha256 !== schema.expected.businessSchemaSha256 ||
      !same(db.applied,schema.history.map(h => h.rows)))
    throw Error('Observed PostgreSQL schema or journal differs across the independent jobs');
  const tx = evidence.transactions;
  if (tx?.exit !== 0 || !same(tx.schemaTransition?.businessSchemaSha256, db.businessSchemaSha256) ||
      !same(tx.schemaTransition.historyTables,schema.history.map(h => h.table)))
    throw Error('Missing independent transaction fixture observation');
  if (schema.transition) {
    const q = evidence.migrationQualification;
    if (q?.planSha256 !== schema.migration.sha256 || q.rollback?.sqlstate !== '22012' ||
        ![q.cleanInstall,q.upgraded].every(v => v?.repeated && same(v.observation,db)) ||
        application.mode !== 'full' || application.uncached !== true ||
        !application.tasks?.every(t => t.status === 'passed' && t.exit === 0))
      throw Error('A schema transition requires a qualified migration and the complete uncached task plan');
  }
  if (!same((tx.sharedCommands ?? []).map(c=>c.command).sort(),shared.map(c=>c.command).sort()))
    throw Error('Shared transaction inventory differs from the accepted command bindings');
  for (const command of shared) {
    const actual = tx.sharedCommands.find(c=>c.command===command.command);
    if (actual.isolation !== command.isolation ||
        !same(actual.preconditions,command.preconditions.map(table=>({table,commandFirst:true,contenderFirst:true}))) ||
        !same(actual.participants.map(p=>({owner:p.owner,operation:p.operation,writes:p.writes})),
          command.participants.map(p=>({owner:p.owner,operation:p.operation,writes:p.writes}))))
      throw Error('Participant or lock inventory differs for ' + command.command);
    for(const participant of actual.participants) {
      const expectedBranches=command.branches.filter(b=>b.participants.includes(participant.owner)).map(b=>b.id);
      if (!same(participant.observations.map(o=>o.branch).sort(),expectedBranches.sort()) ||
          !participant.observations.every(o=>o.sameTransaction===true && o.isolation===command.isolation &&
          o.sites?.length && participant.writes.every(t=>o.targets.includes(t)))) throw Error('Missing writes for '+participant.owner);
      if (!actual.modes.some(m=>m.mode==='fault' && m.faultOwner===participant.owner))
        throw Error('Missing fault after '+participant.owner);
    }
    const runs = tx.observed.filter(r => r.command === command.command);
    if (!command.branches.every(b => runs.some(r => r.mode === 'branch' && r.branch === b.id && same(r.after,b.state))) ||
        !['fault','before-commit','lost-commit','retry','late'].every(mode => runs.some(r => r.mode === mode)) ||
        !command.preconditions.every(() => ['conflict-commandFirst','conflict-contenderFirst'].every(
          mode => runs.filter(r => r.mode === mode && r.trace.waited).length === command.preconditions.length)))
      throw Error('Missing shared-command outcomes for ' + command.command);
    for (const participant of command.participants) {
      const row = runs.find(r => r.mode === 'late');
      const valid = ['during','after'].every(stage =>
        row?.trace.expiry?.[stage]?.[participant.operation]?.refused &&
        row.trace.expiry[stage][participant.operation].dispatched === 0);
      if (!valid) throw Error('Missing scoped operation expiry for ' + participant.owner);
    }
  }
}
