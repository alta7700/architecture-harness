// Use the accepted installation's independent PostgreSQL 18 grammar.
import { readFileSync } from 'node:fs';
import { parse } from '../node_modules/architecture-harness-greenfield-tools/node_modules/libpg-query/wasm/index.cjs';
const output = [];
for (const sql of JSON.parse(readFileSync(0))) {
  try { output.push((await parse(sql)).stmts.map(s=>s.stmt)); }
  catch { output.push([]); }
}
console.log(JSON.stringify(output));
