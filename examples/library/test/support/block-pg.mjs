import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'pg' || specifier.startsWith('pg/')) throw Error('PostgreSQL driver loading blocked');
    return next(specifier, context);
  }
});
