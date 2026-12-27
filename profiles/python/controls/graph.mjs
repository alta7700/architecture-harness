import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { checker, root, read, write } from './project.mjs';

const worker = name => JSON.parse(execFileSync(join(checker, 'python/.venv/bin/python'),
  ['-IB', join(checker, 'discovery', name + '.py')], { cwd: root }));
const graph = () => worker('graph');
const initial = graph();
assert.deepEqual([initial.gaps, initial.issues], [[],[]]);
assert(initial.edges.every(e => e.grimp.line_number === Number(e.location.split(':')[1])));
const domain = 'src/library/modules/lending/domain/issuance.py';
const presentation = 'src/library/modules/lending/presentation/http.py';
const bootstrap = 'src/library/app/bootstrap/';
const catalog = 'src/library/modules/catalog/';
const lending = 'src/library/modules/lending/public.py';
write(catalog + '__init__.py','');
write(catalog + 'domain/__init__.py','');
write(catalog + 'domain/title.py','class Title: pass\nclass Label: pass\n');
write(catalog + 'public.py', 'from .domain.title import Title as Display, Label\n');
write(bootstrap + 'neighbor.py', 'def wire(): pass\n');
function control(file, code, match, incomplete = false) {
  const original = read(file);
  write(file, original + '\n' + code + '\n');
  const result = graph();
  write(file, original);
  const reasons = result.issues.map(i => i.reason);
  if (match) assert(reasons.some(r => r.includes(match)), JSON.stringify(result.issues));
  else assert(!reasons.length, JSON.stringify(reasons));
  assert.equal(result.gaps.length > 0, incomplete, JSON.stringify(result.gaps));
  console.log(match ?? (incomplete ? 'unknown dispatch' : 'direct access'), reasons.length, result.gaps.length);
  return result;
}
control(domain, 'from ..infrastructure.postgres import Repository as R', 'forbidden direction');
control(domain, 'import fastapi as api', 'forbidden framework');
control(domain, 'from library.modules.catalog.public import Display as D', 'runtime context');
control(lending, 'from library.modules.catalog.domain.title import Title as Published', 'private entry');
control(domain, 'from library.app.bootstrap import server as S', 'bootstrap dependency');
control(bootstrap+'server.py','from .neighbor import wire as sibling', 'sibling bootstrap');
control(presentation, 'def leak(request): return request.app.state.container', 'presentation access to container');
control(presentation, 'def leak(x):\n    finish=x.commit\n    finish()', 'presentation access to commit');
control(presentation, 'async def route(name): await handlers[name]()', null, true);
control(presentation, 'def leak(x): getattr(x,"commit")()', 'access to commit', true);
control(bootstrap+'server.py', 'from library.modules.lending.public import unit_of_work as bypass', 'private adapter re-export');
control(domain, 'import typing as t\nt.TYPE_CHECKING=True\nif t.TYPE_CHECKING:\n    from library.modules.catalog.public import Display','runtime context');
control(domain, 'from typing import TYPE_CHECKING as T\nT=True\nif T:\n    from library.modules.catalog.public import Display', 'runtime context');
const typed = 'from typing import TYPE_CHECKING as T\nif T:\n    from library.modules.catalog.public import Display as D, Label';
write(lending,read(lending) + '\n' + typed + '\n');
const one = graph();
assert.deepEqual([one.gaps,one.issues],[[],[]]);
const input = one.edges.filter(e => e.guard === 'T');
assert.equal(input.length,2);
assert.equal(input[0].alias,'D');
assert.equal(input[0].exportLine,1);
assert.equal(one.edges[input[0].reexports[0]].symbol,'Title');
assert.equal(one.handlers[0].name,'issue_handler.<locals>.handle');
assert(input.every(e => e.grimp && e.context === 'catalog'));
const cycle = control(catalog + 'public.py', 'import typing as t\nif t.TYPE_CHECKING:\n    from library.modules.lending.public import Handler', 'dependency cycle');
assert(cycle.cycles.some(loop => loop.length === 2 && loop.every(i => cycle.edges[i].guard)));
console.log('type guards and alias re-export', input.length, 'cycle paths', cycle.cycles.length);

// Only synthetic reducer inputs exercise severity. No project adoption is created.
const { measure, assess, coupling, complexity, pendingDispositions } =
  await import(join(checker,'discovery/budgets.mjs'));
const { digest, finish } = await import(join(checker,'node_modules/architecture-harness/dist/core/public.js'));
const metrics = measure(root,one);
assert.deepEqual(metrics.gaps,[]);
const scope = 'src/library/modules/lending';
assert.deepEqual(metrics.contexts[scope],['catalog']);
assert.equal(metrics.functions.find(f => f.name === 'decide').value,4);
const evaluate = (b, hard=[]) => {
  const { findings, gaps } = assess(metrics,{ policy: { budgets: [b] }, decision: { hard } });
  const input = { profile: 'control', measurement: digest(metrics) };
  const row = { rule: 'BUD-01', check: 'module-budgets', scope, expected: one.files };
  return finish(null,input,[row],[{ schemaVersion: 1, check:row.check, scope, findings, unresolved:gaps,
    covered:one.files, reporter:'json', adapter:'control',tool:'Ruff + Grimp', command:metrics.args,
    rawExit:0, evidenceRef:'#/evidence/metrics', observedInputSha256:digest(input) }],{metrics},[],[]);
};
const warning = { scope, metric:coupling, threshold:0, severity:'warning' };
const report = evaluate(warning);
assert.equal(report.verdict.exit,0);
assert.equal(report.verdict.warnings.length,1);
const disposition = { reviewer:'reviewer', reportSha256:digest(report),
  warnings: { [report.verdict.warnings[0]]:'One approved type edge across two imports' } };
for (const invalid of [null,{...disposition,warnings:{}},{...disposition,reportSha256:'wrong'}])
  assert.equal(pendingDispositions(report,'reviewer','author',invalid).length,1);
assert.equal(pendingDispositions(report,'reviewer','reviewer',disposition).length,1);
assert.deepEqual(pendingDispositions(report,'reviewer','author',disposition),[]);
const hard = { ...warning, severity:'error', decision:'synthetic-limit' };
const binding = [{id:hard.decision,binding:digest(hard)}];
assert.equal(evaluate(hard).verdict.exit,2);
assert.equal(evaluate({...hard,threshold:1},binding).verdict.exit,2);
assert.equal(evaluate(hard,binding).verdict.exit,1);
assert.equal(evaluate({...warning,threshold:1}).verdict.warnings.length,0);
assert.equal(evaluate({...warning,metric:complexity,threshold:4}).verdict.warnings.length,1);
assert.equal(assess(measure(root,{...one,functions:[]}),null).gaps.length,1);
console.log('C901 functions', metrics.functions.length, 'unique targets 1, warning 0, binding absent/stale 2, hard 1');

// A real guard does not bypass a forbidden edge or exempt an authorized cycle.
const { boundaries } = await import(join(checker,'discovery/boundaries.mjs'));
function resultFor(graph, permittedContextEdges) {
  return boundaries({}, { graph, observations:{} }, { policy:{ permittedContextEdges } });
}
const allowed = [['lending','catalog'],['catalog','lending']];
assert.equal(resultFor(one,[]).findings.length,2);
assert.deepEqual(resultFor(one,allowed).findings,[]);
assert(resultFor(cycle,allowed).findings.some(f => f.reason.includes('dependency cycle')));

// Regression cases from independent review. All share the same installed worker.
for (const [statement, member] of [
  ['import library.modules.lending.public as api', 'api'],
  ['from library.modules.lending import public as api', 'api'],
  ['import library.modules.lending.public', 'library.modules.lending.public'],
  ['from library.modules.lending import public as api\nother=api', 'other']
]) {
  const bad = control(bootstrap+'server.py', statement+'\nobtain='+member+'.unit_of_work', 'private adapter re-export');
  const uses = bad.qualified.filter(u => u.symbol === 'unit_of_work');
  assert.equal(uses.length,1);
  assert.equal(bad.edges[uses[0].reexports[0]].target,'library.modules.lending.infrastructure.postgres');
}
control(bootstrap+'server.py','from library.modules.lending import public as api\nmake=api.http_api', null);
const saved = read(lending);
write(lending,saved+'\nprovide = unit_of_work\n');
control(bootstrap+'server.py','from library.modules.lending.public import provide', 'private adapter re-export');
write(lending,saved);
const container = control(presentation,`def post(request):
    container = request.scope['container']
    end = container['commit']
    end()`, 'presentation access to commit',true);
assert(container.issues.some(i => i.reason.includes('access to container')));
assert(container.gaps.some(g => g.includes('unresolved dispatch end')));
control(presentation,'def dispatch(key):\n    handle = registry[key]\n    return handle()',null,true);
control(presentation,'def dispatch(key):\n    chosen = registry.get(key)\n    execute = chosen\n    return execute()',null,true);
control(presentation,'async def direct(handle, request):\n    return await handle(request)',null);
for (const value of ['pg.unit_of_work','origin.unit_of_work','alias']) {
  write(lending,saved+'\nfrom .infrastructure import postgres as pg\norigin=pg\nalias=origin.unit_of_work\nprovide='+value+'\n');
  control(bootstrap+'server.py','from library.modules.lending.public import provide', 'private adapter re-export');
}
write(lending,saved+'\nprovide = factories[key]\n');
control(bootstrap+'server.py','from library.modules.lending.public import provide',null,true);
write(lending,saved);
control(presentation,"def view(order): return order['state']",null);
control(presentation,"def view(): return {'state':'ok'}['state']",null);
control(presentation,"def view(order): return order.get('state')",null);
control(presentation,"def view(request): return request.scope['state']",'access to state',true);
