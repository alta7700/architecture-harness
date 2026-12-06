import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { fixture } from '../../../test/support/onboarding.mjs';

const checker = process.env.HARNESS_CHECKER;
if (!checker) throw Error('Point HARNESS_CHECKER at the verified Astro installation');
const cli = resolve(checker, 'node_modules/architecture-harness/dist/driver/cli.js');
const start = "import {createRoot as mount} from 'react-dom/client'; mount(document.body);";

test('Astro can be the sole frontend or share the backend with a separate React app', (t) => {
  const { write, commit, run } = fixture(t, cli, {
    HARNESS_GREENFIELD_TOOLS: resolve(checker, 'node_modules/architecture-harness-greenfield-tools')
  });
  const dependency = { dependencies: { astro: '5.18.2' } };
  const lock = { packages: { 'node_modules/astro': { version: '5.18.2', integrity: 'sha512-fixture' } } };
  write('package-lock.json', JSON.stringify(lock));
  write('components/screen/package.json', JSON.stringify(dependency));
  write('components/screen/src/filter.ts', 'export const active = true;');
  assert.equal(run(commit()).exit, 2);
  function site(root) {
    write(root + '/package.json', JSON.stringify(dependency));
    write(root + '/tsconfig.json', '{"extends":"astro/tsconfigs/strict","include":["src/**/*"]}');
    write(
      root + '/astro.config.mjs',
      "import {defineConfig} from 'astro/config'; export default defineConfig({output:'static'});"
    );
    write(
      root + '/src/pages/index.astro',
      "---\nimport {read} from '../build'; import cover from '../images/cover.png'; read();\n---\n<h1>Books</h1><script>import {mount} from '../browser'; mount();</script>"
    );
    write(root + '/src/images/cover.png', Buffer.from([137, 80, 78, 71, 255]));
    write(
      root + '/src/build.ts',
      "import {books} from './generated/sdk.gen'; export function read(){ return books() }"
    );
    write(
      root + '/src/browser.ts',
      "import {books} from './generated/sdk.gen'; import {createClient} from './generated/client'; const client=createClient({baseUrl:window.location.origin}); export function mount(){ return books({client}) }"
    );
    write(root + '/src/generated/client.ts', 'export function createClient(config:object){return config}');
    write(root + '/src/generated/sdk.gen.ts', "export const books=(origin?: string)=>({url:'/v1/books'});");
  }
  site('components/screen');
  let result = run(commit());
  assert.equal(result.exit, 0, JSON.stringify(result.report.gaps));
  assert.equal(result.report.candidates.astro[0].file, 'components/screen/astro.config.mjs');
  assert.deepEqual(result.report.candidates.react, []);
  write('components/desk/package.json', '{}');
  write('components/desk/tsconfig.json', '{}');
  write('components/desk/src/main.tsx', start);
  result = run(commit());
  assert.equal(result.exit, 0);
  assert.equal(result.report.candidates.react.length, 1);
  site('components/another-site');
  result = run(commit());
  assert.equal(result.exit, 2);
  assert.equal(result.report.candidates.astro.length, 2);
});
