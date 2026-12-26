import assert from 'node:assert/strict';
import { run, read, write, commit } from './project.mjs';

// The endpoint captures a replacement, but calls the original through a second binding.
const path = 'src/library/modules/lending/presentation/http.py';
write(path, read(path).replace('    router = APIRouter()', `    original = handle
    async def replacement(request):
        raise AssertionError("not exercised")
    handle = replacement
    router = APIRouter()`).replace('result = await handle(', 'assert handle is not None\n            result = await original('));
const report = run(commit());
const trace = report.evidence.backend.dispatch.normal[0];
assert.equal(report.evidence.backend.head.observations.normal.response.status, 201);
assert.equal(trace.declaration.length, 1);
assert(trace.registered[0].bindings.handle.name.endsWith('replacement'));
assert(trace.calls.some(c => c.name === trace.expected.bindings.handle.name));
assert(report.verdict.incomplete.some(g => g.includes('unexercised registered handler')));
assert(report.adapterResults[0].findings.some(f => f.reason.includes('Registered handler differs')));
console.log('swapped binding 201, original invoked, active unexercised 2 with blocker');
