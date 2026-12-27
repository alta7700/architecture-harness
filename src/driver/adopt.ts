import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AdoptionComparisonError, adoptTransition } from './transition-adoption.js';
import { hashBytes } from './transition.js';
import { git } from './git.js';

export async function adoptCommand(args: string[]) {
  try {
    const { values } = parseArgs({
      args,
      options: {
        base: { type: 'string' },
        archive: { type: 'string' },
        decision: { type: 'string' },
        'pre-archive': { type: 'string' },
        change: { type: 'string' },
        ref: { type: 'string' },
        authorization: { type: 'string' },
        receipts: { type: 'string' },
        format: { type: 'string' }
      }
    });
    const { base, archive, decision, change, ref, authorization, receipts } = values;
    if (
      values.format !== 'json' ||
      !base ||
      !archive ||
      !decision ||
      !change ||
      !ref ||
      !authorization ||
      !receipts ||
      !values['pre-archive']
    )
      throw Error(
        'Expected adopt with base, pre-archive, archive, decision, change, ref, authorization, receipts and --format json'
      );
    // Read the pin from the protected job and verify the external decision before interpreting its contents.
    const expected = process.env.HARNESS_TARGET_AUTHORIZATION_SHA256;
    if (!expected || !/^[0-9a-f]{64}$/.test(expected))
      throw Error('Missing target-side authorization digest');
    const gitDir = realpathSync(git('rev-parse', '--absolute-git-dir').toString().trim());
    const bare = git('rev-parse', '--is-bare-repository').toString().trim() === 'true';
    const roots = [gitDir];
    if (!bare) roots.push(realpathSync(git('rev-parse', '--show-toplevel').toString().trim()));
    const external = (file: string) => {
      const actual = realpathSync(resolve(file));
      if (
        !lstatSync(actual).isFile() ||
        roots.some((root) => {
          const path = relative(root, actual);
          return path === '' || (path !== '..' && !path.startsWith('../') && !isAbsolute(path));
        })
      )
        throw Error('Expected trusted external authorization and evidence files');
      return readFileSync(actual);
    };
    const approved = external(authorization);
    if (hashBytes(approved) !== expected) throw Error('Target-side authorization digest mismatch');
    const output = (name: string) => JSON.parse(external(join(receipts, name + '.json')).toString());
    const result = await adoptTransition({
      base,
      archive,
      decision,
      change,
      ref,
      preArchive: values['pre-archive'],
      authorization: JSON.parse(approved.toString()),
      verify: () => ({
        beforeArchive: output('before-archive'),
        afterArchive: output('after-archive'),
        baseline: output('baseline'),
        replay: output('replay'),
        application: output('application'),
        joined: output('joined')
      })
    });
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
    process.exitCode = error instanceof AdoptionComparisonError ? error.exitCode : 2;
  }
}
