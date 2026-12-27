// An unavailable HTTP service must not discard a proved ownership violation.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { base, checker, root, commit, read, write } from './project.mjs';

const name = '202612260002_titles.sql';
write('db/migrations/'+name,readFileSync(join(checker,'postgres',name)));
const repo = 'src/library/modules/lending/infrastructure/postgres.py';
write(repo,read(repo).replace('        permission =',`        if request.key == "unused":
            await self.sql.execute("UPDATE catalog.titles SET title=$1", request.reader)
        permission =`));
write('src/library/app/bootstrap/server.py','raise ValueError("Synthetic unavailable service")\n');
const child = spawnSync(process.execPath,[join(checker,'postgres/job.mjs'),'architecture',base,commit(),'transition','single'],
  {cwd:root,encoding:'utf8',maxBuffer:16<<20});
const report = JSON.parse(child.stdout);
assert.equal(child.status,2);
assert.equal(report.verdict.blocking.length,1);
assert(report.verdict.incomplete.some(g=>g.includes('capture failed')));
const proof = report.evidence.backend.payload.checks.effects;
assert(proof.violations.some(v=>v.includes('foreign UPDATE catalog.titles')));
assert(proof.gaps.some(v=>v.includes("unavailable registration")));
assert(proof.links.some(l=>l.operation===null && l.actor==="lending" &&
  l.effects.some(e=>e.target==="catalog.titles" && e.action==="UPDATE")));
console.log('interrupted capture 2, retained',proof.violations);
