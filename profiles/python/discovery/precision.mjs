import assert from 'node:assert/strict';

const ids = ['9007199254740991','9007199254740992','9007199254740993','9223372036854775807'];
const cases = ['issue','list','string'].flatMap(source=>ids.map(id=>[source,id]))
  .concat([['invalid','0'],['invalid','-1'],['invalid','1.5'],['string','9223372036854775808']]);

export function precision(trials, inputs) {
  assert.deepEqual(trials.map(t=>[t.source,t.exact]),cases);
  const initial = [inputs.issue,inputs.list].map(entry=>entry.operation.split(' '));
  for(const {source,exact,inputs:entry,before,after,output,requests} of trials) {
    const target=ids.includes(exact)?exact:ids[0];
    assert.equal(entry.issue,Number(target));
    assert.equal(entry.listed,Number(target));
    assert.equal(entry.value,source==='string'?exact:Number(exact));
    assert.deepEqual(before.loans.map(r=>r.loan_id).sort(),[...ids].sort());
    assert(before.loans.every(row=>row.reader==='ada' && row.returned_at===null));
    const loan=before.loans.find(row=>row.copy_id==='book');
    assert.equal(loan.loan_id,target);
    assert.deepEqual(entry.requests,initial);
    const accepted=ids.includes(exact) && (source==='string' || target===ids[0]);
    const expected=structuredClone(before);
    const calls=structuredClone(initial);
    if(accepted) {
      calls.push(inputs.return.operation.replace('{loanId}',target).split(' '));
      const receipt={reader:'ada',operation:'return',loan_id:target,copy_id:'book'};
      assert.deepEqual(output.outcome,{status:200,id:target,receipt});
      const closed=after.loans.find(r=>r.loan_id===target);
      assert(Number.isFinite(Date.parse(closed.returned_at)));
      expected.loans.find(r=>r.loan_id===target).returned_at=closed.returned_at;
      const attempt={...receipt,request_key:'discovery',issued_at:loan.issued_at};
      expected.attempts.push(attempt);
      expected.outbox.push({...attempt,kind:'LoanReturned'});
    } else assert(output.outcome.refused);
    assert.deepEqual(requests,calls);
    assert.deepEqual(output.requests,calls);
    for(const table of ['attempts','outbox']) {
      const order=(a,b)=>a.operation.localeCompare(b.operation);
      expected[table].sort(order);
      assert.deepEqual([...after[table]].sort(order),expected[table]);
      expected[table]=after[table];
    }
    assert.deepEqual(after,expected);
  }
}
