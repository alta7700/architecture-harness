// Treat file names and task explanations as text in the hosted check output.
import { appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './policy.mjs';
const [upstream, verification, base, source] = process.argv.slice(2);
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const get = (dir, name) => (existsSync(join(dir, name)) ? readJson(join(dir, name)) : null);
const app = get(upstream, 'application.json'),
  arch = get(verification, 'composition.json');
const rows = (app?.tasks ?? []).map((t) =>
  [t.id, t.status, typeof t.reason === 'string' ? t.reason : JSON.stringify(t.reason)]
    .map((x) => esc(x).slice(0, 320))
    .join(' — ')
);
const body = [
  '### Application and architecture',
  `Base <code>${esc(base)}</code> · Head <code>${esc(source)}</code>`,
  'Application ' +
    esc(app?.verdict?.exit ?? 'incomplete') +
    ' · Architecture ' +
    esc(arch?.verdict?.exit ?? 'incomplete'),
  '<pre>' + rows.slice(0, 80).join('\n') + '</pre>',
  esc(app?.reason ?? ''),
  'Download delivery-application and delivery-verification from their matching Actions runs for all tasks and raw checks.'
];
appendFileSync(process.env.GITHUB_STEP_SUMMARY, body.join('\n\n') + '\n');
