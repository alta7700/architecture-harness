import { writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

// Each npm script runs in a child process. Record when Node loads the pinned package entry.
registerHooks({
  load(url, context, next) {
    const module = next(url, context);
    if (url === process.env.HARNESS_MIGRATION_ENTRY)
      writeFileSync(process.env.HARNESS_MIGRATION_TRACE, 'loaded');
    return module;
  }
});
