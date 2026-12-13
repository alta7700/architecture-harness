import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { additiveSql } from './postgres-ddl.mjs';
import {
  inferMigrationDirectory,
  observeMigrationDatabase,
  verifyMigrationPlan
} from './postgres-migrations.mjs';
import { applyMigration, qualifyMigration } from './postgres-qualification.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const connection = process.env.HARNESS_POSTGRES_URL;
try {
  const request = JSON.parse(readFileSync(0, 'utf8'));
  let result;
  switch (process.argv[2]) {
    case 'shared-plan':
      result = await (await import('./shared-replay.mjs')).planShared(request);
      break;
    case 'review-receipts':
      try {
        result = await (await import('./shared-replay.mjs')).replayShared(request, true);
      } catch (error) {
        result = error.diagnostics ?? { blocking: [], gaps: [{ reason: error.message }] };
      }
      break;
    case 'shared-replay':
      result = await (await import('./shared-replay.mjs')).replayShared(request);
      break;
    case 'directory':
      result = inferMigrationDirectory(request);
      break;
    case 'plan':
      result = await verifyMigrationPlan(request);
      break;
    case 'first-table':
      result = [...(await additiveSql(request))][0];
      break;
    case 'observe':
      result = observeMigrationDatabase(
        connection,
        request.ownership,
        request.expected,
        request.plan,
        request.migrations
      );
      break;
    case 'prepare':
      result = await applyMigration(
        request.headPlan,
        request.headEntries,
        request.migrations,
        root,
        connection
      );
      break;
    case 'qualify':
      result = await qualifyMigration({ ...request, packageRoot: root }, connection);
      break;
    default:
      throw Error('Unsupported PostgreSQL verifier operation');
  }
  process.stdout.write(JSON.stringify(result) + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = process.argv[2] === 'shared-replay' && error.exitCode === 1 ? 1 : 2;
}
