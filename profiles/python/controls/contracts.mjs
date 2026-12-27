import assert from 'node:assert/strict';
import { run, read, write, commit } from './project.mjs';
const path = 'src/library/modules/lending/presentation/http.py';
const code = read(path);
const control = process.argv[3];
if (control === 'routes') {
  write(path, code.replace('    return router', `
    import os
    if os.environ.get("LIBRARY_PREVIEW") == "1":
        @router.get("/preview")
        async def preview():
            return 1
    else:
        @router.post("/hidden", include_in_schema=False)
        async def hidden():
            return await handle(Request("ada", "hidden", "other"))

    return router`));
} else {
  const field = { stale:'    issued_at: datetime\n    extra: str = "demo"',
    unused:'', used:'    issued_at: datetime' }[control];
  assert.notEqual(field,undefined);
  write(path,code.replace('class Body',`from datetime import datetime
class Receipt(BaseModel):
    loan_id: int
    copy_id: str
${control === 'used' ? '' : '    reader: str'}
${field}

class Body`));
}
const r = run(commit());
const backend = r.evidence.backend;
const verdict = r.adapterResults.find(v => v.check === 'public-contracts');
const reasons = verdict.findings.map(f => f.reason);
const { normal,preview } = backend.contracts;
for (const x of [normal,preview]) {
  assert.equal(x.routes.find(r => r.operation === 'POST /loans').exercised,2);
}
assert(Object.values(backend.head.observations).every(x => x.caller?.status === 201));
if (control === 'routes') {
  const hidden = normal.routes.find(r => r.operation === 'POST /hidden');
  assert.deepEqual(hidden,{operation:'POST /hidden',owner:'lending',exposure:'hidden',
    exercised:0,required:true,configurationOnly:true});
  assert(!normal.published.includes('POST /hidden'));
  assert(!normal.published.includes('GET /preview'));
  assert(preview.published.includes('GET /preview'));
  for (const op of ['POST /hidden','GET /preview']) {
    assert(reasons.some(r => r.includes(op)));
    assert(verdict.unresolved.some(g => g.includes('missing invocation ' + op)));
  }
  assert(verdict.unresolved.includes('preview: unsupported OpenAPI shape'));
  assert.equal(normal.client.exit,0);
} else {
  assert.deepEqual(verdict.unresolved,[]);
  for (const x of [normal,preview]) {
    assert(x.client.stale.includes('types.gen.ts'));
    assert.equal(x.client.exit === 0,control !== 'used');
  }
  assert.equal(reasons.some(r => r.includes('Lost response guarantee issued_at')),control === 'unused');
  assert.equal(reasons.some(r => r.includes('Consumer typecheck failed')),control === 'used');
  if (control === 'stale') assert(reasons.every(r => r.includes('Stale generated client')));
  if (control === 'used') assert(normal.client.diagnostics.includes("Property 'reader'"));
}
console.log(control, 'HTTP 201, tsc',normal.client.exit,'findings',reasons.length,'gaps',verdict.unresolved.length);
