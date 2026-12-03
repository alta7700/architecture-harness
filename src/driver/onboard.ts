import { discoverWorkspaces } from '../profile/public.js';
import { Snapshot } from './git.js';

export function onboard(args: string[]) {
  try {
    if (args.length !== 4 || args[0] !== '--revision' || args[2] !== '--format' || args[3] !== 'json')
      throw Error('Expected onboard --revision SHA --format json');
    const source = new Snapshot(args[1]);
    const discovery = discoverWorkspaces({
      paths: [...source.entries.keys()],
      read: (p) => source.read(p).toString()
    });
    const report = {
      revision: source.commit,
      tree: source.tree,
      kind: 'workspace-candidates',
      ...discovery,
      lockBlob: source.entries.get(discovery.lock)?.oid ?? null
    };
    process.stdout.write(JSON.stringify(report) + '\n');
    process.exitCode = discovery.gaps.length ? 2 : 0;
  } catch (error) {
    const diagnostic = error instanceof Error ? error.message : String(error);
    process.stdout.write(JSON.stringify({ kind: 'workspace-candidates', gaps: [diagnostic] }) + '\n');
    process.exitCode = 2;
  }
}
