import { matchesGlob } from 'node:path';
import ts from 'typescript';
import { inside, safePath } from '../core/public.js';

// The profile reads source and manifests from the same commit, through the driver.
export interface ProjectFiles {
  paths: string[];
  read(path: string): string;
}

type Role = 'backend' | 'react';
interface Witness {
  file: string;
  line: number;
  role: Role;
  imported: string;
}
const entryOperations: Record<string, { role: Role; names: string[] }> = {
  '@hono/node-server': { role: 'backend', names: ['serve'] },
  'react-dom/client': { role: 'react', names: ['createRoot', 'hydrateRoot'] }
};

function entryWitnesses(file: string, text: string): Witness[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const entries = new Map<ts.Declaration, { role: Role; imported: string }>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const provider = statement.moduleSpecifier.text;
    const operation = Object.hasOwn(entryOperations, provider) && entryOperations[provider];
    const clause = statement.importClause;
    const bindings = clause?.namedBindings;
    if (!operation || clause?.isTypeOnly || !bindings || !ts.isNamedImports(bindings)) continue;
    for (const item of bindings.elements) {
      const name = (item.propertyName ?? item.name).text;
      if (!item.isTypeOnly && operation.names.includes(name))
        entries.set(item, { role: operation.role, imported: provider + '#' + name });
    }
  }
  const witnesses: Witness[] = [];
  if (!entries.size) return witnesses;
  // Resolve local symbols so a shadowed name cannot supply entry-point evidence.
  const options = { noResolve: true, noLib: true };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = (name) => (name === file ? source : undefined);
  const checker = ts.createProgram([file], options, host).getTypeChecker();
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const declaration = checker.getSymbolAtLocation(node.expression)?.declarations?.[0];
      const entry = declaration && entries.get(declaration);
      if (entry)
        witnesses.push({
          file,
          line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
          ...entry
        });
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return witnesses;
}

export function discoverWorkspaces(files: ProjectFiles) {
  const root = JSON.parse(files.read('package.json'));
  const patterns: unknown = Array.isArray(root.workspaces) ? root.workspaces : root.workspaces?.packages;
  if (
    !Array.isArray(patterns) ||
    !patterns.length ||
    !patterns.every((p) => typeof p === 'string' && safePath(p) && /^[\w./*@-]+$/.test(p))
  )
    throw Error('Expected npm workspaces with relative literal paths or * patterns');
  const paths = files.paths
    .filter((p) => p.endsWith('/package.json'))
    .map((p) => p.slice(0, -13))
    .filter((p) => patterns.some((pattern) => matchesGlob(p, pattern)))
    .sort();
  const gaps: string[] = [];
  for (const pattern of patterns) {
    if (!paths.some((p) => matchesGlob(p, pattern)))
      gaps.push('Workspace pattern matched no committed manifest: ' + pattern);
  }
  const workspaces = paths.map((path) => {
    const manifest = path + '/package.json';
    const pkg = JSON.parse(files.read(manifest));
    const config = path + '/tsconfig.json';
    const sourceRoot = path + '/src';
    const sources = files.paths.filter(
      (p) => inside(p, sourceRoot) && /\.[cm]?tsx?$/.test(p) && !p.endsWith('.d.ts')
    );
    const witnesses = sources.flatMap((p) => entryWitnesses(p, files.read(p)));
    const configPresent = files.paths.includes(config);
    let resolver: { module?: string; moduleResolution?: string; jsx?: string; include?: string[] } | null =
      null;
    if (configPresent) {
      const parsed = ts.parseConfigFileTextToJson(config, files.read(config));
      if (parsed.error || !parsed.config || typeof parsed.config !== 'object')
        throw Error('Invalid TypeScript configuration: ' + config);
      const options = parsed.config.compilerOptions ?? {};
      resolver = {
        module: options.module,
        moduleResolution: options.moduleResolution,
        jsx: options.jsx,
        include: parsed.config.include
      };
      if (parsed.config.extends || parsed.config.references)
        gaps.push('Resolve inherited or referenced compiler inputs for ' + config);
    } else gaps.push('Select a TypeScript configuration for ' + path);
    return {
      path,
      name: pkg.name,
      manifest,
      config: configPresent ? config : null,
      resolver,
      sourceRoot: sources.length ? sourceRoot : null,
      witnesses
    };
  });
  function candidates(role: Role) {
    const found = workspaces.flatMap((w) => w.witnesses.filter((row) => row.role === role));
    if (found.length !== 1)
      gaps.push('Resolve ' + role + ' entry from ' + found.length + ' candidate call sites');
    return found;
  }
  const backend = candidates('backend'),
    react = candidates('react');
  if (
    backend.length === 1 &&
    react.length === 1 &&
    workspaces.some((w) => w.witnesses.includes(backend[0]) && w.witnesses.includes(react[0]))
  )
    gaps.push('Confirm distinct backend and client workspaces');
  const lock = files.paths.includes('npm-shrinkwrap.json') ? 'npm-shrinkwrap.json' : 'package-lock.json';
  if (!files.paths.includes(lock)) gaps.push('Select a committed package lock');
  return { workspaces, candidates: { backend, react }, lock, gaps };
}
