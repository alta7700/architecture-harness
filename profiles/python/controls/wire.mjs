import assert from 'node:assert/strict';
import { join } from 'node:path';
import { checker, run, read, write, commit } from './project.mjs';
const { validateReceipt } = await import(join(checker,'discovery/contracts.mjs'));
const model = { required:['time'], properties:{time:{type:'string',format:'date-time'}} };
for (const [time,expected] of [
  ['2024-02-29T23:59:59.012345+00:00','valid'],['2024-12-01T00:00:00Z','valid'],
  ['2025-02-29T12:00:00Z','invalid'],['2025-01-01T12:00:00+24:00','invalid'],
  ['2025-02-01T12:00:00','invalid'],['2025-02-01T24:00:00Z','invalid'],
  ['2016-12-31T23:59:60Z','gap'], [null,'invalid'],[42,'invalid']]) {
  let result='valid';
  validateReceipt({time},model,()=>{result='invalid';},()=>{result='gap';});
  assert.equal(result,expected);
}
const path = 'src/library/modules/lending/presentation/http.py';
const original = read(path);
for (const [name,copy,issued,expected] of [
  ['types','None','42',['type for copy_id','type for issued_at']],
  ['format','result.copy_id','"2025-02-29T21:15:00Z"',['date-time for issued_at']]
]) {
  write(path, original.replace('        return result', `        from fastapi.responses import JSONResponse
        return JSONResponse({"loan_id": result.loan_id, "reader": result.reader, "copy_id": ${copy}, "issued_at": ${issued}}, status_code=201)`));
  const report=run(commit());
  const { head,contracts }=report.evidence.backend;
  const contract=report.adapterResults.find(r=>r.check==='public-contracts');
  assert.deepEqual(contract.unresolved,[]);
  assert.equal(report.verdict.blocking.length,2*expected.length);
  for (const variant of ['normal','preview']) {
    const raw=head.observations[variant];
    assert.equal(raw.response.status,201);
    assert.equal(raw.caller.status,201);
    assert.equal(contracts[variant].client.exit,0);
    assert.deepEqual(contracts[variant].client.stale,[]);
    for (const reason of expected)
      assert(contract.findings.some(f=>f.location===variant && f.reason.includes(reason)));
  }
  console.log('invalid wire',name,'201, fresh SDK, compiler 0, blockers',report.verdict.blocking.length);
}
