import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

try {
  const { stores, bindings } = JSON.parse(readFileSync('.architecture/migrations.json', 'utf8'));
  const selected = stores.filter(store => store.engine === 'postgresql');
  if (selected.length !== 1) throw Error('This first-run job requires one PostgreSQL verification target');
  const binding = bindings[selected[0].id];
  const target = new URL(process.env.HARNESS_POSTGRES_URL);
  if (!['postgres:', 'postgresql:'].includes(target.protocol) || !/^\/[A-Za-z0-9_]+_test$/.test(target.pathname))
    throw Error('Use a disposable PostgreSQL _test database');
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  if (!/^[\w][\w:-]*$/.test(binding.script) || !Object.hasOwn(manifest.scripts, binding.script))
    throw Error('Missing adopted npm migration script');
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(binding.targetEnv)) throw Error('Invalid migration target environment binding');
  execFileSync('npm', ['run', binding.script], { stdio: 'inherit', env: { ...process.env, [binding.targetEnv]: target.href } });
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
