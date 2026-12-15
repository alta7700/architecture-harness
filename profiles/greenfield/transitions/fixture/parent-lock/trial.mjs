import { readFileSync } from 'node:fs';

const api = 'apps/api/src/';
const assembly = 'app/bootstrap/desks.ts';
const registry = 'modules/registry/repository.ts';
const operators = 'modules/operators/repository.ts';
const files = [assembly, registry, operators, 'modules/registry/public.ts', 'modules/operators/public.ts'];
const sources = Object.fromEntries(
  files.map((file) => [api + file, readFileSync(new URL(file, import.meta.url), 'utf8')])
);
const desks = 'public.desks',
  revisions = 'public.desk_revisions',
  staff = 'public.desk_operators';
const lock = 'SELECT desk_id FROM public.desks WHERE desk_id = $1 FOR UPDATE';
const authorize = 'SELECT enabled FROM public.desk_operators WHERE operator_key = $1 FOR SHARE';
const lookup = 'SELECT request_key FROM public.desk_revisions WHERE request_key = $1';
const empty = { [revisions]: [] };
const recorded = (key) => ({ status: 'RECORDED', key });
const stale = { status: 'STALE' },
  denied = { status: 'DENIED' };

// Locate a literal within this declaration, since both repositories issue the same locking SELECT.
function site(file, factory, sql) {
  const lines = sources[api + file].split('\n');
  const start = lines.findIndex((line) => line.startsWith('export function ' + factory + '('));
  const stop = lines.findIndex((line, i) => i > start && line.startsWith('export function '));
  const matches = lines.flatMap((line, i) =>
    start >= 0 && i > start && (stop === -1 || i < stop) && line.includes(sql) ? [i] : []
  );
  if (matches.length !== 1) throw Error('Expected one SQL site in ' + factory + ': ' + sql);
  const line = matches[0];
  const call = lines[line].includes('sql.query(') ? line : line - 1;
  if (!lines[call].includes('sql.query(')) throw Error('Unresolved query call in ' + factory);
  return api + file + ':' + (call + 1);
}

function trialCommand(operation, kind, binder, repository, entry, adapter) {
  const writer = {
    owner: 'Registry',
    operation: 'lock',
    entry: api + 'modules/registry/public.ts#' + binder,
    repository: api + registry + '#' + repository,
    writes: [revisions]
  };
  const reader = {
    owner: 'Operators',
    operation: 'authorize',
    access: 'read',
    entry: api + 'modules/operators/public.ts#bindOperator',
    repository: api + operators + '#operatorRepository',
    reads: [staff]
  };
  const command = {
    owner: 'Registry',
    operation,
    store: 'library',
    isolation: 'read committed',
    entry: api + assembly + '#' + entry,
    useCase: api + 'modules/registry/public.ts#createRegistry',
    adapter: api + assembly + '#' + adapter,
    transactions: api + 'infrastructure/postgres/transactions.ts#createTransactions',
    preconditions: [staff],
    participants: [writer, reader]
  };
  const revision = (request_key, desk_id) => ({ request_key, desk_id, version: 1, kind });
  const state = (...rows) => ({ [revisions]: rows });
  const westA = revision('req-a', 'west'),
    westB = revision('req-b', 'west'),
    east = revision('req-c', 'east');
  const success = (id, row) => ({
    id,
    kind: 'success',
    arguments: [row.request_key, row.desk_id, 0],
    result: recorded(row.request_key),
    state: state(row),
    participants: ['Registry', 'Operators']
  });
  const recipe = {
    reset:
      "TRUNCATE public.desk_revisions, public.desks, public.desk_operators; INSERT INTO public.desks VALUES ('west','West desk'),('east','East desk'); INSERT INTO public.desk_operators VALUES ('sam',TRUE)",
    shared: {
      empty,
      unknownResult: { status: 'UNKNOWN' },
      late: {
        lock: ['west'],
        authorize: ['sam'],
        recorded: ['late'],
        latest: ['west'],
        append: ['late', 'west', 1]
      },
      recovery: { table: revisions, argumentIndex: 0, parameterIndex: 0, rowField: 'request_key' },
      recoveryRead: lookup,
      observations: {
        [revisions]:
          'SELECT request_key, desk_id, version, kind FROM public.desk_revisions ORDER BY request_key'
      },
      branches: [
        success('west-a', westA),
        success('west-b', westB),
        success('east-c', east),
        {
          id: 'stale-version',
          kind: 'refusal',
          arguments: ['req-d', 'west', 2],
          result: stale,
          state: empty,
          participants: ['Operators']
        }
      ],
      conflicts: {
        [staff]: {
          at: authorize,
          sql: 'UPDATE public.desk_operators SET enabled = FALSE WHERE operator_key = $1',
          owner: 'Operators',
          operation: 'authorize',
          site: site(operators, 'operatorRepository', authorize),
          branch: 'west-a',
          values: ['sam'],
          commandFirst: { result: recorded('req-a'), state: state(westA) },
          contenderFirst: { result: denied, state: empty }
        }
      },
      compatibleReaders: { first: 'west-a', second: 'east-c', state: state(westA, east) },
      parentLock: {
        table: desks,
        keyColumn: 'desk_id',
        parameterIndex: 0,
        site: site(registry, repository, lock),
        sql: lock,
        operation: 'lock',
        value: 'west',
        first: 'west-a',
        second: 'west-b',
        orders: {
          AB: { first: recorded('req-a'), second: stale, state: state(westA) },
          BA: { first: recorded('req-b'), second: stale, state: state(westB) }
        }
      }
    }
  };
  return { command, recipe };
}

const acl = [
  ['probe', desks, 'SELECT', ['desk_id']],
  ['probe', desks, 'UPDATE', ['desk_id']],
  ['probe', staff, 'SELECT', ['operator_key', 'enabled']],
  ['probe', staff, 'UPDATE', ['enabled']],
  ['probe', revisions, 'SELECT', ['desk_id', 'request_key', 'version']],
  ['probe', revisions, 'INSERT', ['request_key', 'desk_id', 'version', 'kind']],
  ['probe_reader', revisions, 'SELECT', ['request_key', 'desk_id', 'version', 'kind']],
  ['probe_reader', desks, 'SELECT', ['desk_id', 'caption']]
];
const sql = `CREATE TABLE public.desks (desk_id text PRIMARY KEY, caption text NOT NULL);
CREATE TABLE public.desk_operators (operator_key text PRIMARY KEY, enabled boolean NOT NULL);
CREATE TABLE public.desk_revisions (request_key text PRIMARY KEY, desk_id text NOT NULL REFERENCES public.desks (desk_id), version integer NOT NULL, kind text NOT NULL, UNIQUE (desk_id, version));`;
export const parentLockTrial = {
  ...trialCommand(
    'inspect',
    'inspection',
    'bindInspection',
    'inspectionRepository',
    'bindDeskInspections',
    'inspectionUnitOfWork'
  ),
  additionalCommands: [
    trialCommand('review', 'review', 'bindReview', 'reviewRepository', 'bindDeskReviews', 'reviewUnitOfWork')
  ],
  change: 'record-desk-revisions',
  adoption: 'desk-rehearsal',
  assembly: 'DeskAssembly',
  migrationNames: ['002-desk-register', '003-desk-revisions'],
  secondMigration: 'CREATE TABLE public.desk_revisions',
  obligation: {
    capability: 'desk-registry',
    id: 'serialize-desk-revisions',
    title: 'Record an inspection or review at the current revision',
    purpose: 'Keep one revision per accepted request while the original desk remains unchanged.',
    requirement:
      'Registry SHALL serialize two different requests for the same desk and return the committed receipt for a repeated request.',
    scenario: 'Two operators inspect the same revision',
    when: 'both submit the same expected revision',
    then: 'one revision is recorded, the second operator sees STALE, and the original desk remains unchanged.'
  },
  sources,
  sql,
  owners: { [desks]: ['Registry'], [revisions]: ['Registry'], [staff]: ['Operators'] },
  grants: acl
    .map(
      ([role, table, privilege, cols]) =>
        'GRANT ' + privilege + ' (' + cols.join(', ') + ') ON ' + table + ' TO ' + role + ';'
    )
    .join('\n'),
  expectedPrivileges: acl.flatMap(([role, table, privilege, cols]) =>
    cols.map((col) => ({ role, object: 'column:' + table + '.' + col, privilege }))
  )
};
