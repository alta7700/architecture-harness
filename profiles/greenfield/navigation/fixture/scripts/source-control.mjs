import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('../', import.meta.url));
const root = "createRoot(document.getElementById('root')!).render(";
const controls = {
  'missing-page': ['routes.tsx', '          <Route path="returns" element={<h1>Return desk</h1>} />\n', ''],
  'extra-page': ['routes.tsx', '</Routes>', '<Route path="other" element={<p>Another desk</p>} /></Routes>'],
  'duplicate-page': ['routes.tsx', 'path="returns"', 'path="loans"'],
  'wrong-link': ['routes.tsx', '<NavLink to="/returns">Returns', '<NavLink to="/loans">Returns'],
  'index-push': ['routes.tsx', '<Navigate to="/loans" replace />', '<Navigate to="/loans" />'],
  'replace-link': ['routes.tsx', '<NavLink to="/returns">', '<NavLink to="/returns" replace>'],
  'duplicate-landmark': ['routes.tsx', '<h1>Return desk</h1>', '<><h1>Return desk</h1><h1>Return desk</h1></>'],
  'dynamic-page': ['routes.tsx', 'path="returns"', "path={window.location.pathname.slice(1)}"],
  'extra-active': ['routes.tsx', '        <NavLink to="/returns">Returns</NavLink>',
    '        <NavLink to="/returns">Returns</NavLink>\n        <a href="/desk/loans" aria-current="page">Loans</a>'],
  'unused-second-router': ['main.tsx', root,
    'function UnusedRouter() { return <BrowserRouter basename="/desk"><AdminRoutes /></BrowserRouter>; }\n\n' + root],
};

export function applySourceFault(project, fault) {
  const change = Object.hasOwn(controls, fault) && controls[fault];
  if (!change) throw Error('Unknown source control');
  if (realpathSync(project) === realpathSync(fixture))
    throw Error('Use an independent copy of the fixture');
  const app = join(project, 'apps/admin');
  if (JSON.parse(readFileSync(join(app, 'package.json'))).name !== '@fixture/admin')
    throw Error('Expected the synthetic admin workspace');
  const [file, from, to] = change;
  const path = join(app, 'src', file);
  const original = readFileSync(path, 'utf8');
  if (original.split(from).length !== 2) throw Error('The control requires the original source');
  let value = original.replace(from, to);
  if (fault === 'unused-second-router')
    value = value.replace(root + '\n  <BrowserRouter basename="/desk">', root + '\n  <BrowserRouter basename="/unmounted">');
  writeFileSync(path, value);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [fault, target] = process.argv.slice(2);
  if (!target) throw Error('Usage: source-control.mjs CONTROL /path/to/disposable-fixture-copy');
  applySourceFault(target, fault);
}
