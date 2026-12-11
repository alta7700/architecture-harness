import { createHash } from 'node:crypto';

export function attemptKey(shared, branch) {
  const value = branch.arguments[shared.recovery.argumentIndex];
  if (shared.persistedReceipt?.keyEncoding !== 'sha256-utf8-hex') return value;
  if (typeof value !== 'string') throw Error('Expected a UTF-8 attempt argument');
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
// Keep the bytes PostgreSQL sent for the individual columns before pg turns
// timestamps into millisecond Dates and application type parsers run.
export function captureLookup(client, args) {
  const config = typeof args[0] === 'string' ? { text: args[0], values: args[1] } : { ...args[0] };
  const parsers = config.types ?? client;
  const wire = [];
  config.types = {
    getTypeParser(oid, format) {
      const index = wire.length;
      wire.push({ format, value: null });
      const decode = parsers.getTypeParser(oid, format);
      return (raw) => {
        wire[index].value = raw;
        return decode(raw);
      };
    }
  };
  return { args: [config], wire };
}
export async function terminalMatches(client, wire, result, saved, fields) {
  const comparison = {};
  for (const { column, field, type } of fields) {
    const index = result.fields.findIndex((f) => f.name === field);
    const expected = saved?.[column];
    // JSON observation of an unsafe int8 number loses precision. A reviewed
    // observer can project it as text. Unsupported evidence stays incomplete.
    if (
      !saved ||
      index < 0 ||
      !wire?.[index] ||
      wire[index].format !== 'text' ||
      expected === undefined ||
      (typeof expected === 'number' && !Number.isSafeInteger(expected))
    )
      continue;
    const pgTypes = {
      bigint: 'int8',
      integer: 'int4',
      smallint: 'int2',
      boolean: 'bool',
      bytea: 'bytea',
      uuid: 'uuid',
      'timestamp with time zone': 'timestamptz',
      'timestamp without time zone': 'timestamp',
      text: 'text'
    };
    const cast = pgTypes[type] ?? (/^character varying(?:\(\d+\))?$/.test(type) ? 'text' : undefined);
    if (!cast) continue;
    const { rows } = await client.query(
      'SELECT $1::pg_catalog.' + cast + ' IS NOT DISTINCT FROM $2::pg_catalog.' + cast + ' AS matches',
      [wire[index].value, expected]
    );
    comparison[column] = rows[0].matches;
  }
  return comparison;
}
