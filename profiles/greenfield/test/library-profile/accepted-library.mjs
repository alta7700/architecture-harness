import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { pathToFileURL } from 'node:url';
import { git, root } from '../../../../scripts/history.mjs';

// These adverse controls describe the four-operation library on which the checker was accepted.
export function acceptedLibrary() {
  const dir = mkdtempSync(join(tmpdir(), 'checker-library-baseline-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  git(dir, 'clone', '-q', '-b', 'application-acceptance', join(root, 'examples/library-history/library.bundle'), '.');
  assert.equal(git(dir, 'rev-parse', 'HEAD'), '175dc1d585470acc6736734584fd3f2db0eb201a');
  return pathToFileURL(dir + '/');
}
