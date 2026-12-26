import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const [root, side] = process.argv.slice(2);
const tap = readFileSync(join(root, side + '.tap'), 'utf8');
const names = [...tap.matchAll(/^ok \d+ - (.+)$/gm)].map(m => m[1]).sort();
assert.equal(Number(tap.match(/^# tests (\d+)/m)?.[1]), names.length);
assert(names.length > 0 && !/^not ok |# (?:skipped|fail|todo|cancelled) [1-9]/m.test(tap));
console.log('Passed tests', names.length);
for (const name of names) console.log('ok', name);
const controls = join(root, side + '-results', 'controls');
for (const category of ['ownership','contracts','transactions']) {
  console.log(category, 'process-exit blocking gaps');
  const records = readdirSync(join(controls,category)).sort();
  assert(records.length);
  for (const file of records) {
    const { processExit, report } = JSON.parse(readFileSync(join(controls,category,file)));
    console.log(file, processExit ?? 'direct', report.blocking.length, report.gaps.length);
  }
}
