import { DockerRun } from './remote-docker.mjs';
import { readFileSync } from 'node:fs';
import { checkOwnership } from './ownership.mjs';
import { inspectCatalog } from './postgres-catalog.mjs';
import { checkTransactions } from './transactions.mjs';
import { checkPublicApi } from './public-api.mjs';

try {
  const operation = process.argv[2];
  if (operation === 'cleanup' && process.env.HARNESS_WORKER_STATE && process.env.HARNESS_WORKER_ID) {
    const run = new DockerRun(), gaps = [];
    run.cleanup(gaps, true);
    if (gaps.length) throw Error(gaps[0].reason);
    console.log(run.id);
  } else if (operation === 'catalog') {
    console.log(JSON.stringify(inspectCatalog(process.env.HARNESS_POSTGRES_URL)));
  } else if (operation === 'ownership') {
    const { files, binding, migrationFiles } = JSON.parse(readFileSync(0, 'utf8'));
    const result = await checkOwnership(files, binding, process.env.HARNESS_POSTGRES_URL, migrationFiles);
    console.log(JSON.stringify(result));
    process.exitCode = result.exit;
  } else if (operation === 'contracts') {
    const result = checkPublicApi(JSON.parse(readFileSync(0, 'utf8')));
    console.log(JSON.stringify(result));
    process.exitCode = result.exit;
  } else if (operation === 'transactions') {
    const result = await checkTransactions(JSON.parse(readFileSync(0, 'utf8')));
    console.log(JSON.stringify(result));
    process.exitCode = result.exit;
  } else throw Error('Unknown greenfield worker operation');
} catch (error) {
  console.log(JSON.stringify({ exit: 2, covered: [], blocking: [], gaps: [{ reason: error.message }] }));
  process.exitCode = 2;
}
