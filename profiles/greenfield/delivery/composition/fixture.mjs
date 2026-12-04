// Synthetic qualification history. No fixture decision has authority over a consumer project.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import { join, dirname, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = fileURLToPath(new URL('.', import.meta.url));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const bundle = fileURLToPath(
  new URL('../../../../examples/workshop-history/workshop.bundle', import.meta.url),
);
export async function build({ out, checker, mode, qualification }) {
  const project = join(out, 'project'),
    manifestDir = join(out, 'manifests');
  mkdirSync(manifestDir, { recursive: true });
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'Workshop fixture',
    GIT_AUTHOR_EMAIL: 'workshop@example.invalid',
    GIT_COMMITTER_NAME: 'Workshop fixture',
    GIT_COMMITTER_EMAIL: 'workshop@example.invalid',
    GIT_AUTHOR_DATE: '2026-12-05T00:00:00Z',
    GIT_COMMITTER_DATE: '2026-12-05T00:00:00Z',
    GIT_NO_REPLACE_OBJECTS: '1',
  };
  const run = (cmd, args, opts = {}) =>
    execFileSync(cmd, args, {
      cwd: project,
      env,
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
      ...opts,
    }).trimEnd();
  assert.equal(sha(readFileSync(bundle)), '037f404cf5767d5fbfcab55eef95bef9b338507257c28bf9f9901d40b08f43ec');
  execFileSync('git', ['clone', '--quiet', '--branch', 'main', bundle, project], { env });
  const git = (...args) => run('git', args);
  const write = (path, data) => {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    writeFileSync(
      join(project, path),
      typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n',
    );
  };
  const text = (path) => readFileSync(join(project, path), 'utf8'),
    json = (path) => JSON.parse(text(path));
  const commit = (message) => {
    git('add', '--all');
    git('commit', '--quiet', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const branch = (name, at) => git('switch', '--quiet', '-c', name, at);
  const amend = (path, old, next) => {
    const s = text(path);
    assert.equal(s.split(old).length, 2, path + ' pattern');
    write(path, s.replace(old, next));
  };
  branch('delivery-baseline', 'bb886a5f2958a5edd2fba6dfe1f13c0266e892d6');
  // Empty routers are explicit composition points. Neither introduces a production route until a feature adds one.
  const source = 'packages/service/src/';
  for (const [owner, operation] of [
    ['equipment', 'equipmentIntakeRoutes'],
    ['repairs', 'repairIntakeRoutes'],
  ]) {
    write(
      source + 'modules/' + owner + '/presentation/intake.ts',
      "import { OpenAPIHono } from '@hono/zod-openapi';\nexport function " +
        operation +
        '() {\n  const routes = new OpenAPIHono();\n  return routes;\n}\n',
    );
    const path = source + 'modules/' + owner + '/public.ts';
    write(path, text(path) + 'export { ' + operation + " } from './presentation/intake.ts';\n");
    const main = source + 'app/http.ts';
    amend(
      main,
      owner === 'equipment' ? 'import { equipmentRoutes }' : 'import { repairRoutes }',
      owner === 'equipment'
        ? 'import { equipmentRoutes, equipmentIntakeRoutes }'
        : 'import { repairRoutes, repairIntakeRoutes }',
    );
  }
  amend(
    source + 'app/http.ts',
    '  return app;',
    "  app.route('/', equipmentIntakeRoutes());\n  app.route('/', repairIntakeRoutes());\n  return app;",
  );
  const legacyOrigin = commit('Prepare the original main-based workshop without a delivery mode');
  write('.architecture/adoption.json', {
    origin: legacyOrigin,
    id: 'initial-legacy-workshop',
    maintainer: 'workshop-fixture-owner',
    reviewer: 'workshop-fixture-reviewer',
    deltas: [],
    exceptions: [],
    hard: [],
  });
  const legacyHealthy = commit('Adopt the legacy application before delivery opt-in');
  run(process.execPath, [join(here, '../nx/workshop.mjs'), project]);
  run('npm', ['ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund']);
  run('npm', ['run', 'contracts', '--', '--check']);
  const delivery = '.architecture/delivery.json',
    qualified = '.architecture/composition-qualification.json';
  const pin = JSON.parse(run(process.execPath, [join(here, 'verify.mjs'), '--pin']));
  if (typeof qualification === 'string') {
    write(qualified, {
      version: pin.version,
      sha256: pin.sha256,
      decision: 'qualified',
      reviewer: 'workshop-fixture-qualifier',
      evidence: qualification,
    });
  } else {
    assert.equal(qualification.version, pin.version);
    assert.equal(qualification.sha256, pin.sha256);
    assert.equal(qualification.decision, 'qualified');
    assert(qualification.reviewer?.trim() && qualification.evidence?.trim());
    write(qualified, qualification);
  }
  write(delivery, {
    schemaVersion: 1,
    taskRunner: 'nx',
    releaseMode: mode,
    compositionVerifier: { ...pin, qualification: qualified },
  });
  const tooling = '.architecture/delivery-sources.json';
  const toolSources = { 'scripts/release-build.mjs': sha(text('scripts/release-build.mjs')) };
  if (env.HARNESS_TRIAL_WORKFLOWS) {
    assert(isAbsolute(env.HARNESS_TRIAL_WORKFLOWS), 'Use the absolute directory of the generated workflows');
    for (const name of ['delivery-application.yml', 'delivery-verify.yml', 'delivery-control.yml']) {
      const path = '.github/workflows/' + name;
      const bytes = readFileSync(join(env.HARNESS_TRIAL_WORKFLOWS, name));
      mkdirSync(dirname(join(project, path)), { recursive: true });
      writeFileSync(join(project, path), bytes);
      toolSources[path] = sha(bytes);
    }
  }
  write(tooling, toolSources);
  const policy = json('.architecture/project.json');
  const nxFiles = git('ls-files', '--others', '--exclude-standard')
    .split('\n')
    .filter(
      (path) =>
        path === 'nx.json' ||
        path === 'project.json' ||
        path.endsWith('/project.json') ||
        path.startsWith('.architecture/nx') ||
        path.startsWith('tools/nx/'),
    );
  const inherited = policy.greenfield.protectedInputs;
  policy.greenfield.protectedInputs = [...new Set([...inherited, delivery, qualified, tooling, ...nxFiles])];
  write('.architecture/project.json', policy);
  const origin = commit('Prepare the workshop delivery settings and exact verification inputs');
  write('.architecture/adoption.json', {
    origin,
    id: 'workshop-delivery-' + mode,
    maintainer: 'workshop-fixture-owner',
    reviewer: 'workshop-fixture-reviewer',
    deltas: [],
    exceptions: [],
    hard: [],
  });
  const baseline = commit('Adopt the qualified verifier for the disposable workshop fixture');
  const root = join(checker, 'node_modules/architecture-harness/dist');
  const { portableReport } = await import(pathToFileURL(join(root, 'driver/lifecycle.js')));
  const { digest } = await import(pathToFileURL(join(root, 'core/public.js')));
  const cli = join(root, 'driver/cli.js');
  const legacyEnv = {
    ...env,
    HARNESS_GREENFIELD_TOOLS: join(checker, 'node_modules/architecture-harness-greenfield-tools'),
  };
  function orig(stage, approval, implementation, id) {
    const args = stage ? ['gate', stage] : ['check'];
    const bytes = run(
      process.execPath,
      [cli, ...args, '--base', approval, '--head', implementation, '--change', id, '--format', 'json'],
      { env: legacyEnv },
    );
    return JSON.parse(bytes);
  }
  run('npm', ['run', 'db:migrate'], { env: { ...env, DATABASE_URL: env.HARNESS_POSTGRES_URL } });
  const features = {};
  function feature(key, id, owner) {
    branch('delivery-' + key, baseline);
    const dir = 'openspec/changes/' + id,
      decisions = 'architecture/decisions/' + id;
    const info = key !== 'b',
      name = info ? 'queueInfo' : 'registerDevice',
      heading =
        'Requirement: ' +
        (info ? 'Read the public queue information' : 'Report duplicate device registration');
    const selector = 'contract.json#/operations/' + name;
    write('openspec/config.yaml', 'schema: spec-driven\n');
    const spec =
      '# Workshop delivery\n\n## ADDED Requirements\n\n### ' +
      heading +
      '\n\nThe service SHALL expose the HTTP guarantees in `' +
      selector +
      '`.\n\n' +
      '#### Scenario: Call the operation\n\n- **WHEN** a caller uses ' +
      name +
      '\n- **THEN** the public operation matches the approved request and response schemas.\n';
    write(
      dir + '/specs/' + id + '/spec.md',
      key === 'unsupported'
        ? spec + '\n- **AND** a supervisor receives an email for every submission.\n'
        : spec,
    );
    let operation;
    if (info)
      operation = {
        method: 'GET',
        path: '/queue-info',
        mediaType: 'application/json',
        responses: {
          200: {
            type: 'object',
            properties: { desk: { type: 'string', enum: ['workshop'] } },
            required: ['desk'],
          },
        },
      };
    else {
      const current = json('contracts/openapi.json').paths['/devices'].post;
      const schema = (value) => value.content['application/json'].schema;
      const res = Object.fromEntries(Object.entries(current.responses).map(([id, r]) => [id, schema(r)]));
      res[409] = structuredClone(res[422]);
      operation = {
        method: 'POST',
        path: '/devices',
        mediaType: 'application/json',
        body: schema(current.requestBody),
        responses: res,
      };
    }
    write(dir + '/contract.json', { operations: { [name]: operation } });
    const inventory = {
      change: id,
      acceptedApplication: baseline,
      obligations: [
        { id: 'http-guarantee', version: 1, selectors: ['specs/' + id + '/spec.md#' + heading, selector] },
      ],
    };
    write(dir + '/obligations.json', inventory);
    const design = commit('Specify the ' + id + ' public guarantee');
    write(decisions + '/design-review.json', {
      role: 'independent reviewer',
      reviewer: 'workshop-fixture-reviewer',
      verdict: 'approved',
      designCommit: design,
    });
    const review = commit('Record the synthetic design review of ' + id);
    write(decisions + '/approval.json', {
      change: id,
      authority: 'maintainer',
      actor: 'workshop-fixture-owner',
      decision: 'approved',
      designCommit: design,
      independentReview: { commit: review, path: decisions + '/design-review.json' },
      inventory: {
        commit: design,
        path: dir + '/obligations.json',
        sha256: sha(text(dir + '/obligations.json')),
      },
      obligations: [{ id: 'http-guarantee', version: 1 }],
    });
    const approval = commit('Admit the exact workshop ' + id + ' obligation');
    if (info) {
      const path = source + 'modules/' + owner + '/presentation/intake.ts';
      amend(path, 'import { OpenAPIHono }', 'import { createRoute, OpenAPIHono, z }');
      amend(
        path,
        '  return routes;',
        `  routes.openapi(createRoute({
    method: 'get', path: '/queue-info', operationId: 'queueInfo',
    responses: { 200: { description: 'Queue information', content: { 'application/json': { schema: z.object({ desk: z.literal('workshop') }) } } } }
  }), (context) => context.json({ desk: 'workshop' as const }, 200));
  return routes;`,
      );
    } else {
      const path = source + 'modules/equipment/presentation/routes.ts';
      amend(path, "422: failure('ID_IN_USE')", "409: failure('ID_IN_USE'), 422: failure('ID_IN_USE')");
      amend(
        path,
        '    if (!result.accepted) return c.json({ code: result.code }, 422);',
        `    if (!result.accepted) {
      const current = (await ops.listDevices()).find(item => item.deviceId === device.deviceId);
      if (current && current.status !== device.status) return c.json({ code: result.code }, 409);
      return c.json({ code: result.code }, 422);
    }`,
      );
    }
    run('npm', ['run', 'contracts']);
    const implementation = commit('Implement the approved ' + id + ' contract');
    const report = portableReport(orig(null, approval, implementation, id));
    assert.equal(report.verdict.exit, 0);
    write(decisions + '/evidence.json', report);
    const evidence = commit('Record the executed workshop ' + id + ' evidence');
    write(decisions + '/verdict.json', {
      role: 'independent conformance reviewer',
      reviewer: 'workshop-fixture-reviewer',
      verdict: 'conforms',
      implementation,
      evidence,
      reportSha256: digest(report),
      approval,
      warnings: Object.fromEntries(
        report.verdict.warnings.map((w) => [
          w,
          'Fixture reviewer accepted this baseline warning for the operation-only change.',
        ]),
      ),
      modelValues: [{ pointer: '/operation', value: name }],
    });
    const verdict = commit('Record the synthetic workshop ' + id + ' conformance verdict');
    write(decisions + '/acceptance.json', {
      role: 'maintainer',
      actor: 'workshop-fixture-owner',
      decision: 'accepted',
      verdict,
    });
    const acceptance = commit('Accept ' + id + ' in the disposable fixture');
    return { id, approval, implementation, verdict, acceptance, head: acceptance };
  }
  features.a = feature('a', 'expose-equipment-queue', 'equipment');
  features.b = feature('b', 'report-device-conflict', 'equipment');
  features.c = feature('c', 'expose-repair-queue', 'repairs');
  features.unsupported = feature('unsupported', 'require-mail-notice', 'equipment');
  const manifests = {};
  function candidate(name, included) {
    branch('candidate-' + name, baseline);
    for (const f of included) git('merge', '--quiet', '--no-ff', '-m', 'Integrate ' + f.id, f.head);
    const sha = git('rev-parse', 'HEAD');
    manifests[name] = { schemaVersion: 1, baseline, source: sha, mode, features: included };
  }
  candidate('a', [features.a]);
  candidate('b', [features.b]);
  candidate('ab', [features.a, features.b]);
  candidate('collision', [features.a, features.c]);
  candidate('unsupported', [features.unsupported]);
  candidate('dev-only', [
    {
      id: features.b.id,
      approval: features.b.approval,
      implementation: features.b.implementation,
      head: features.b.implementation,
    },
  ]);
  candidate('receipt-outside', [{ ...features.b, head: features.b.implementation }]);
  manifests.bootstrap = { schemaVersion: 1, baseline, source: baseline, mode, features: [] };
  manifests['empty-divergent'] = { ...manifests.bootstrap, source: manifests.a.source };
  manifests.next = { ...manifests.ab, baseline: manifests.a.source, features: [features.b] };
  manifests['next-collision'] = {
    ...manifests.collision,
    baseline: manifests.a.source,
    features: [features.c],
  };
  const policies = { next: baseline, 'next-collision': baseline, 'first-opt-in': baseline };
  manifests.next.policy = baseline;
  manifests['next-collision'].policy = baseline;
  manifests['first-opt-in'] = {
    schemaVersion: 1,
    baseline: legacyHealthy,
    policy: baseline,
    source: baseline,
    mode,
    features: [],
  };
  branch('archived-b', features.b.acceptance);
  const b = features.b,
    active = 'openspec/changes/' + b.id;
  write('architecture/model.json', {
    approval: b.approval,
    verdict: b.verdict,
    acceptance: b.acceptance,
    operation: 'registerDevice',
    reason: 'Equipment reports a conflict when an existing device is registered with a different status.',
  });
  const model = commit('Synchronize the accepted equipment registration decision');
  write(active + '/model-sync.json', {
    change: b.id,
    model: { commit: model, path: 'architecture/model.json' },
  });
  const archived = JSON.parse(run('openspec', ['archive', b.id, '--yes', '--json'])).archive;
  assert.equal(archived.specsUpdated, true);
  // Only the synthetic replay date is fixed, so its Git input is reproducible on later days.
  const day = '2026-12-05-' + b.id;
  if (archived.archivedAs !== day)
    renameSync(
      join(project, 'openspec/changes/archive', archived.archivedAs),
      join(project, 'openspec/changes/archive', day),
    );
  const archive = commit('Archive the individually accepted registration feature');
  candidate('archived-b', [{ ...b, head: archive, archive }]);
  function switchMode(name, previous) {
    branch(name, previous);
    const config = json(delivery),
      next = config.releaseMode === 'release' ? 'simple' : 'release';
    write(delivery, { ...config, releaseMode: next });
    const origin = commit('Prepare the ' + next + ' delivery setting without an application change');
    write('.architecture/adoption.json', {
      ...json('.architecture/adoption.json'),
      origin,
      id: 'fixture-' + name,
    });
    const policy = commit('Adopt ' + next + ' mode on the identical healthy application');
    policies[name] = policy;
    manifests[name] = {
      schemaVersion: 1,
      baseline: previous,
      policy,
      source: policy,
      mode: next,
      features: [],
    };
    return policy;
  }
  const forward = switchMode('mode-forward', baseline);
  branch('candidate-switched-a', forward);
  git('merge', '--quiet', '--no-ff', '-m', 'Integrate accepted work across a mode change', features.a.head);
  policies['switched-a'] = forward;
  manifests['switched-a'] = {
    ...manifests.a,
    policy: forward,
    mode: manifests['mode-forward'].mode,
    source: git('rev-parse', 'HEAD'),
  };
  const back = switchMode('mode-back', forward);
  switchMode('mode-again', back);
  function mutation(name, path, modify) {
    branch('candidate-' + name, manifests.b.source);
    write(path, modify(text(path)));
    manifests[name] = { ...manifests.b, source: commit('Exercise ' + name + ' on the assembled tree') };
  }
  mutation('foreign', source + 'modules/repairs/infrastructure/postgres.ts', (s) =>
    s.replace(
      '    async insert(ticket) {',
      '    async insert(ticket) {\n      await sql.query("INSERT INTO equipment.devices(device_id, status) VALUES ($1, \'active\') ON CONFLICT DO NOTHING", [ticket.ticketId]);',
    ),
  );
  mutation('unknown', source + 'app/assemble.ts', (s) =>
    s.replace(
      '  return { equipment, repairs };',
      `  const openTicket = async (ticketId: string, deviceId: string) => {
    const result = await repairs.openTicket(ticketId, deviceId);
    if (result.accepted) await pool.query('INSERT INTO repairs.tickets(ticket_id, device_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [ticketId, deviceId]);
    return result;
  };
  return { equipment, repairs: { ...repairs, openTicket } };`,
    ),
  );
  mutation('settings', delivery, (s) => s.replace(pin.sha256, '0'.repeat(64)));
  mutation('pruned', '.architecture/project.json', (bytes) => {
    const proposed = JSON.parse(bytes);
    delete proposed.required['OWN-01'];
    return JSON.stringify(proposed, null, 2) + '\n';
  });
  mutation('unaccounted', 'README.md', (s) => s + '\nUnaccounted candidate-only edit.\n');
  policies['first-with-code'] = manifests.a.source;
  manifests['first-with-code'] = {
    ...manifests.a,
    baseline: legacyHealthy,
    policy: manifests.a.source,
    features: [],
  };
  manifests.stale = { ...manifests.a, source: manifests.b.source };
  const checkpoints = {
    mode,
    origin,
    legacyHealthy,
    baseline,
    features,
    policies,
    baseFor: Object.fromEntries(Object.entries(manifests).map(([k, v]) => [k, v.baseline])),
    heads: Object.fromEntries(Object.entries(manifests).map(([k, v]) => [k, v.source])),
  };
  writeFileSync(join(out, 'checkpoints.json'), JSON.stringify(checkpoints, null, 2) + '\n');
  for (const [name, value] of Object.entries(manifests))
    writeFileSync(join(manifestDir, name + '.json'), JSON.stringify(value, null, 2) + '\n');
  git('switch', '--quiet', '--detach', baseline);
  return checkpoints;
}
