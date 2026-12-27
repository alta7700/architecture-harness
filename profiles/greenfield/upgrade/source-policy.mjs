import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The installed policy verifier reads Git objects relative to its process working directory.
const [checker, base] = process.argv.slice(2);
const driver = join(checker, 'node_modules/architecture-harness/dist/driver');
const { Snapshot } = await import(pathToFileURL(join(driver, 'git.js')));
const { resolvePolicy } = await import(pathToFileURL(join(driver, 'policy.js')));
const snapshot = new Snapshot(base);
const findings = [],
  problems = [];
try {
  resolvePolicy(snapshot, snapshot, null, findings, problems);
} catch (error) {
  problems.push(error.message);
}
console.log(JSON.stringify({ findings, problems }));
