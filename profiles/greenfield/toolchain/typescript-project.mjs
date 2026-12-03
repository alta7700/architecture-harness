import ts from 'typescript';

export const virtual = '/project/';
const pgTypes =
  'declare module "pg" { export interface PoolClient { query(sql: string, values?: unknown[]): Promise<any>; release(): void } export class Pool { query(sql: string, values?: unknown[]): Promise<any>; connect(): Promise<PoolClient> } }';

export function programFor(files) {
  const sources = new Map(Object.entries(files).map(([name, text]) => [virtual + name, text]));
  sources.set('/profile/postgres.d.ts', pgTypes);
  const options = {
    noLib: true,
    types: [],
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    jsx: ts.JsxEmit.Preserve
  };
  const host = ts.createCompilerHost(options);
  host.getCurrentDirectory = () => virtual;
  host.fileExists = (name) => sources.has(name);
  host.readFile = (name) => sources.get(name);
  host.directoryExists = (dir) => [...sources.keys()].some((name) => name.startsWith(dir + '/'));
  host.getSourceFile = (name) =>
    sources.has(name)
      ? ts.createSourceFile(name, sources.get(name), ts.ScriptTarget.Latest, true)
      : undefined;
  return ts.createProgram([...sources.keys()], options, host);
}
