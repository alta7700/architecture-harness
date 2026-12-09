import { readFileSync } from 'node:fs';

const api = 'apps/api/src/';
const entries = [
  'app/bootstrap/enrollment.ts',
  'modules/registry/public.ts',
  'modules/registry/repository.ts',
  'modules/access/public.ts',
  'modules/access/repository.ts'
];
const sources = Object.fromEntries(
  entries.map((file) => [api + file, readFileSync(new URL(file, import.meta.url), 'utf8')])
);
const registrations = 'public.enrollments',
  passes = 'public.passes';
const empty = { [registrations]: [], [passes]: [] };
const confirmed = { status: 'confirmed' },
  closed = { status: 'closed' };
const state = { [registrations]: [{ id: 'enroll-1' }], [passes]: [{ id: 'enroll-1' }] };
const participants = [
  {
    owner: 'Registry',
    operation: 'register',
    entry: api + 'modules/registry/public.ts#bindRegistration',
    repository: api + 'modules/registry/repository.ts#registrationRepository',
    writes: [registrations]
  },
  {
    owner: 'Access',
    operation: 'issue',
    entry: api + 'modules/access/public.ts#bindPass',
    repository: api + 'modules/access/repository.ts#passRepository',
    writes: [passes]
  }
];
const command = {
  owner: 'Registry',
  operation: 'enroll',
  store: 'registry',
  isolation: 'read committed',
  entry: api + 'app/bootstrap/enrollment.ts#bindEnrollment',
  useCase: api + 'modules/registry/public.ts#createRegistry',
  adapter: api + 'app/bootstrap/enrollment.ts#bindUnitOfWork',
  transactions: api + 'infrastructure/postgres/transactions.ts#createTransactions',
  preconditions: ['public.enrollment_slots'],
  participants
};
const recipe = {
  reset:
    'TRUNCATE public.enrollments, public.passes, public.enrollment_slots; INSERT INTO public.enrollment_slots VALUES (1,TRUE)',
  shared: {
    empty,
    unknownResult: { status: 'unknown' },
    recovery: { table: registrations, argumentIndex: 0, parameterIndex: 0, rowField: 'id' },
    recoveryRead: 'SELECT id FROM public.enrollments WHERE id = $1',
    late: { register: ['late-id'], issue: ['late-id'], exists: ['late-id'], isOpen: [] },
    observations: {
      [registrations]: 'SELECT id FROM public.enrollments ORDER BY id',
      [passes]: 'SELECT id FROM public.passes ORDER BY id'
    },
    branches: [
      {
        id: 'open',
        kind: 'success',
        arguments: ['enroll-1'],
        result: confirmed,
        state,
        participants: ['Registry', 'Access']
      },
      {
        id: 'another-attempt',
        kind: 'success',
        arguments: ['enroll-2'],
        result: confirmed,
        state: { [registrations]: [{ id: 'enroll-2' }], [passes]: [{ id: 'enroll-2' }] },
        participants: ['Registry', 'Access']
      },
      {
        id: 'empty-identifier',
        kind: 'refusal',
        arguments: [''],
        result: closed,
        state: empty,
        participants: []
      }
    ],
    conflicts: {
      'public.enrollment_slots': {
        at: 'SELECT enabled FROM public.enrollment_slots WHERE id = 1 FOR UPDATE',
        sql: 'UPDATE public.enrollment_slots SET enabled = FALSE WHERE id = 1',
        commandFirst: { result: confirmed, state },
        contenderFirst: { result: closed, state: empty }
      }
    }
  }
};
export const enrollment = {
  command,
  recipe,
  sources,
  publicEntries: Object.fromEntries(participants.map((p) => [p.owner, [p.entry.split('#')[0]]])),
  owners: { [registrations]: ['Registry'], 'public.enrollment_slots': ['Registry'], [passes]: ['Access'] },
  sql: `CREATE TABLE public.enrollments (id text PRIMARY KEY);
CREATE TABLE public.enrollment_slots (id integer PRIMARY KEY, enabled boolean NOT NULL);
CREATE TABLE public.passes (id text PRIMARY KEY REFERENCES public.enrollments(id));`,
  grants: `GRANT INSERT ON public.enrollments,public.passes TO probe;
GRANT SELECT ON public.enrollments,public.enrollment_slots TO probe;
GRANT UPDATE (enabled) ON public.enrollment_slots TO probe;
GRANT SELECT ON public.enrollments,public.passes TO probe_reader;`
};

export function enrollmentPrivileges() {
  const added = [];
  const add = (role, object, privilege) => added.push({ role, object, privilege });
  for (const [role, privilege, relations] of [
    [
      'probe',
      'INSERT',
      [
        [registrations, ['id']],
        [passes, ['id']]
      ]
    ],
    [
      'probe',
      'SELECT',
      [
        [registrations, ['id']],
        ['public.enrollment_slots', ['id', 'enabled']]
      ]
    ],
    [
      'probe_reader',
      'SELECT',
      [
        [registrations, ['id']],
        [passes, ['id']]
      ]
    ]
  ]) {
    for (const [table, cols] of relations) {
      add(role, 'table:' + table, privilege);
      for (const col of cols) add(role, 'column:' + table + '.' + col, privilege);
    }
  }
  add('probe', 'column:public.enrollment_slots.enabled', 'UPDATE');
  return added;
}
