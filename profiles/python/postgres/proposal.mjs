// Emit a review proposal only from a complete synthetic run on the service revision.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { digest } from '../node_modules/architecture-harness/dist/core/public.js';
import { complexity,coupling } from '../discovery/budgets.mjs';
import { proposal } from '../discovery/intent.mjs';
import { pin } from './basis.mjs';

export function bindings(pg,d) {
  const effects=pg.payload.checks.effects;
  return {packages:d.proposed.packages,modules:d.proposed.modules,files:d.proposed.files,
    variants:Object.fromEntries(Object.entries(d.contracts).map(([name,variant])=>[name,{
      routes:variant.routes, schemaSha256:variant.schemaSha256, sdk:variant.client.hashes,
      registrations:d.head.inventory[name].registrations,
      executed:d.head.observations[name].traces.slice(1).map(t=>({operation:t.operation,calls:t.calls}))
    }])),
    sql:effects.links.map(l=>({operation:l.operation,actor:l.actor,site:l.site,files:l.files,
      sqlSha256:digest(l.sql),parameters:l.parameters,columns:l.columns,
      effects:l.effects.map(({oid,...item})=>item)})),
    participants:Object.fromEntries(['commands','reads'].map(check=>[check,
      [...new Set(pg.payload.checks[check].links.map(l=>l.actor))].sort()]))};
}

if (process.argv[1]===import.meta.filename) {
  const {sha256,...arch}=JSON.parse(readFileSync(process.argv[2]));
  assert.equal(digest(arch),sha256);
  assert.deepEqual(arch.verdict,{exit:2,blocking:[],incomplete:['Missing independent review and maintainer adoption at base']});
  const {binding,migrations}=arch.context;
  assert.deepEqual(binding.runner,pin());
  assert.equal(binding.baseCommit,binding.headCommit);
  assert.equal(binding.adopted,false);
  const d=arch.discovery.evidence.backend;
  const facts=bindings(arch.postgres.evidence.backend,d);
  const metrics=d.head.metrics;
  const budgets=Object.keys(metrics.contexts).sort().flatMap(scope=>[
    {scope,metric:coupling,threshold:metrics.contexts[scope].length,severity:'warning'},
    {scope,metric:complexity,threshold:Math.max(...metrics.functions.filter(f=>f.path.startsWith(scope+'/')).map(f=>f.value)),severity:'warning'}
  ]);
  const project={schemaVersion:1,profile:binding.profile,service:binding.headCommit,
    intentSha256:digest(proposal),bindingsSha256:digest(facts),migrations:migrations.history,
    permittedContextEdges:[],budgets};
  console.log(JSON.stringify({project,bindings:facts,intent:proposal},null,2));
}
