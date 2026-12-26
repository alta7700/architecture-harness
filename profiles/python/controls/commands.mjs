import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { base, checker, commit, root, write, read } from './project.mjs';

const path='src/library/shared/postgres.py', original=read(path);
const controls={
  early:[original.replace('await transaction.commit()','pass')
    .replace('            accepted = commit(result)','            await transaction.commit()\n            accepted = commit(result)'),'early commit'],
  isolation:[original.replace('read_committed','repeatable_read'),'changed isolation'],
  expiry:[original.replace('scope.expire()', 'pass')
    .replace('accepted = commit(result)','accepted = commit(result)\n            scope.expire()'),'scope open at policy'],
  completion:[original.replace('self._owner = None','pass'),'escaped statement during policy'],
  released:[original.replace('self._connection = connection','self._connection = connection\n        self._raw = connection._con')
    .replace('        self._check()\n        return await self._connection.fetchrow',
      '        if self._connection._con is None:\n            self._connection = self._raw\n        else:\n            self._check()\n        return await self._connection.fetchrow'),'escaped statement during released']
};
for (const [name,[text,reason]] of Object.entries(controls)) {
  write(path,text);
  const child=spawnSync(process.execPath,[join(checker,'postgres/job.mjs'),'architecture',base,commit(),'baseline','single'],
    {cwd:root,encoding:'utf8',maxBuffer:128<<20});
  writeFileSync(join(process.argv[3],name+'.json'),child.stdout);
  const report=JSON.parse(child.stdout);
  assert.equal(child.status,1,child.stderr+JSON.stringify(report.verdict));
  const proof=report.evidence.backend.payload.checks.commands;
  assert(proof.violations.some(v=>v.includes(reason)),proof.violations);
  assert.equal(proof.raw.single.calls[0].http.status,201);
  assert.equal(proof.raw.single.after.rows.loans.length,1);
  console.log(name,child.status,proof.violations);
}
