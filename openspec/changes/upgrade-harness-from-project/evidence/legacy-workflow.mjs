import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Run from the Harness checkout using Node 24. Only the historical application-policy adapter is exercised.
const kit = '8b2ca4977248c678f86e39fa0ea3fda110b203e0';
const file = 'profiles/greenfield/delivery/nx/run.mjs';
const source = execFileSync('git', ['show', kit + ':' + file]);
const temp = mkdtempSync(join(tmpdir(), 'harness-legacy-gate-'));
const project = join(temp, 'project');
const runner = join(temp, 'run.mjs');
const output = join(temp, 'report.json');
const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: project, encoding: 'utf8' }).trim();
const commit = (text) => {
  git('add', '.');
  git('commit', '-qm', text);
  return git('rev-parse', 'HEAD');
};
try {
  mkdirSync(join(project, '.architecture'), { recursive: true });
  mkdirSync(join(project, '.github/workflows'), { recursive: true });
  git('init', '-q', '-b', 'dev');
  writeFileSync(runner, source);
  writeFileSync(join(project, '.architecture/nx-tasks.json'), JSON.stringify({
    schemaVersion: 1, project: 'fixture', nxVersion: '24.1.1', targets: ['build'],
    requiredFiles: {}, protectedInputs: [], documentation: ['docs/**'], affectedPaths: ['src/**']
  }));
  const workflow = '.github/workflows/architecture.yml';
  writeFileSync(join(project, workflow), 'name: Architecture\n');
  const base = commit('Synthetic base');
  function observe(head, expectedExit, paths) {
    const result = spawnSync(process.execPath, [runner, '--project', project, '--base', base,
      '--head', head, '--policy', base, '--report', output], { env: { PATH: process.env.PATH, HOME: temp } });
    const report = JSON.parse(readFileSync(output, 'utf8'));
    assert.equal(result.status, expectedExit);
    assert.equal(report.verdict.exit, expectedExit);
    assert.deepEqual(report.policyMismatches, paths);
    assert.equal(report.tasks.some((task) => task.exit !== null), false);
    return { exit: result.status, policyMismatches: report.policyMismatches, diagnostic: report.verdict.diagnostic ?? null };
  }
  const baseline = observe(base, 0, []);
  writeFileSync(join(project, workflow), 'name: Architecture\n# Reviewed workflow-only revision\n');
  const modified = observe(commit('Change workflow only'), 2, [workflow]);
  git('switch', '--detach', base);
  const additional = '.github/workflows/upgrade.yml';
  writeFileSync(join(project, additional), 'name: Upgrade\n');
  const added = observe(commit('Add workflow only'), 2, [additional]);
  console.log(JSON.stringify({ kit, file, baseline, modified, added }, null, 2));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
