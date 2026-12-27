// Supplemental isolated SQL fixtures. No service grant is used or inferred.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { base, checker, commit, read, root, write } from '../controls/project.mjs';

const out = process.argv[3];
const path = 'src/library/modules/lending/infrastructure/postgres.py';
const original = read(path);
const migration = '202612260002_titles.sql';
write('db/migrations/' + migration, readFileSync(join(checker, 'postgres', migration)));
process.env.GIT_AUTHOR_DATE = process.env.GIT_COMMITTER_DATE = '2026-12-01T00:00:00Z';
const own = 'UPDATE lending.permissions SET eligible=false WHERE reader=$1';
const foreign = 'UPDATE catalog.titles SET title=$1';
const unknown = 'DELETE FROM public.schema_migrations WHERE version=$1';
for (const [name, sql, exit] of [
  ['own', [own], 0], ['foreign', [foreign], 1], ['unknown', [unknown], 2], ['mixed', [foreign, unknown], 2]
]) {
  const lines = sql.map(s => '            await self.sql.execute("' + s + '", request.reader)');
  write(path, original.replace('        permission =', [
    '        if request.key == "inactive":', ...lines, '        permission ='
  ].join('\n')));
  const head = commit();
  const space = statfsSync(out);
  console.log(name, 'available bytes', space.bavail * space.bsize);
  const run = spawnSync(process.execPath, [join(checker,'postgres/job.mjs'), 'architecture',
    base, head, 'transition', 'effects-only'], {cwd:root, encoding:'utf8', maxBuffer:32<<20});
  writeFileSync(join(out, name+'.json'), run.stdout);
  writeFileSync(join(out, name+'.exit'), run.status+'\n');
  const report = JSON.parse(run.stdout);
  assert.equal(run.status, exit, run.stderr + JSON.stringify(report.verdict));
  assert.equal(report.input.headCommit, head);
  for (const s of sql) assert(report.evidence.backend.payload.checks.effects.links.some(l =>
    l.sql === s && l.actor === 'lending' && l.operation === 'POST /loans' && l.site.path === path));
}
