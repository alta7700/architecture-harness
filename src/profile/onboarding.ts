import { join, matchesGlob } from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { inside, safePath } from '../core/public.js';

// The profile reads source and manifests from the same commit, through the driver.
export interface ProjectFiles {
  paths: string[];
  read(path: string): string;
}

type Role = 'backend' | 'react' | 'astro';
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

type Directory = { files: string[]; directories: string[] };
// The pinned TypeScript compiler uses this matcher inside sys.readDirectory. Supply
// its directory entries from Git so globs cannot consult an untracked or host file.
const compiler = ts as typeof ts & {
  matchFiles(
    path: string,
    extensions: readonly string[],
    exclude: readonly string[] | undefined,
    include: readonly string[],
    caseSensitive: boolean,
    cwd: string,
    depth: number | undefined,
    entries: (directory: string) => Directory,
    realpath: (path: string) => string
  ): string[];
};

function configHost(project: ProjectFiles): ts.ParseConfigHost {
  const directories = new Map<string, Directory>();
  function entries(path: string) {
    let entry = directories.get(path);
    if (!entry) {
      entry = { files: [], directories: [] };
      directories.set(path, entry);
    }
    return entry;
  }
  for (const file of project.paths) {
    const parts = file.split('/');
    const name = parts.pop()!;
    let parent = '/';
    for (const item of parts) {
      const child = parent === '/' ? parent + item : parent + '/' + item;
      if (!directories.has(child)) entries(parent).directories.push(item);
      entries(child);
      parent = child;
    }
    entries(parent).files.push(name);
  }
  const names = new Set(project.paths.map((p) => '/' + p));
  return {
    useCaseSensitiveFileNames: true,
    fileExists: (p) => names.has(p),
    readFile: (p) => (names.has(p) ? project.read(p.slice(1)) : undefined),
    readDirectory: (path, extensions, exclude, include, depth) =>
      compiler.matchFiles(path, extensions, exclude, include, true, '/', depth, entries, (p) => p)
  };
}

function entryWitnesses(file: string, text: string, gaps: string[]): Witness[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const options = { noResolve: true, noLib: true, types: [] };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = (name) => (name === file ? source : undefined);
  const program = ts.createProgram([file], options, host);
  if (program.getSyntacticDiagnostics(source).length) {
    gaps.push('Invalid TypeScript source: ' + file);
    return [];
  }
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
  const checker = program.getTypeChecker();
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
  const host = configHost(files);
  const lock = files.paths.includes('npm-shrinkwrap.json') ? 'npm-shrinkwrap.json' : 'package-lock.json';
  const packages = files.paths.includes(lock) ? JSON.parse(files.read(lock)).packages : undefined;
  const workspaces = paths.map((path) => {
    const manifest = path + '/package.json';
    const pkg = JSON.parse(files.read(manifest));
    const config = path + '/tsconfig.json';
    const sourceRoot = path + '/src';
    const witnesses: Witness[] = [];
    const astro = pkg.dependencies?.astro ?? pkg.devDependencies?.astro;
    const astroConfig = path + '/astro.config.mjs';
    const pages = files.paths.filter((p) => inside(p, sourceRoot + '/pages'));
    const lockedAstro = packages?.[path + '/node_modules/astro'] ?? packages?.['node_modules/astro'];
    if (astro || pages.length || files.paths.includes(astroConfig)) {
      if (
        !files.paths.includes(astroConfig) ||
        !pages.length ||
        !lockedAstro?.integrity ||
        lockedAstro.version !== astro
      )
        gaps.push('Resolve Astro config, included pages and pinned package for ' + path);
      else
        witnesses.push({
          role: 'astro',
          file: astroConfig,
          line: 1,
          imported: 'astro@' + lockedAstro.version
        });
    }
    let storefront: { gaps: string[]; adapters: Record<string, string[]> } | undefined;
    if (witnesses.some((w) => w.role === 'astro')) {
      const tools = process.env.HARNESS_GREENFIELD_TOOLS;
      if (!tools) gaps.push('Select installed greenfield tools to inspect Astro sources');
      else {
        const { discoverSite } = createRequire(import.meta.url)(join(tools, 'storefront-discovery.mjs'));
        storefront = discoverSite(path, files.paths, (p: string) => files.read(p), pkg);
        gaps.push(...storefront!.gaps);
      }
    }
    let sources: string[] = [];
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
      const astroPreset =
        astro &&
        ['astro/tsconfigs/base', 'astro/tsconfigs/strict', 'astro/tsconfigs/strictest'].includes(
          parsed.config.extends
        );
      if ((parsed.config.extends && !astroPreset) || parsed.config.references) {
        gaps.push('Resolve inherited or referenced compiler inputs for ' + config);
      } else {
        const selected = ts.parseJsonConfigFileContent(
          astroPreset ? { ...parsed.config, extends: undefined } : parsed.config,
          host,
          '/' + path,
          undefined,
          undefined,
          undefined,
          [{ extension: '.astro', isMixedContent: true, scriptKind: ts.ScriptKind.Deferred }]
        );
        if (
          [...pages, ...Object.values(storefront?.adapters ?? {}).flat()].some(
            (p) => !selected.fileNames.includes('/' + p)
          )
        )
          gaps.push('Astro page excluded from project configuration: ' + config);
        for (const diagnostic of selected.errors) {
          gaps.push(config + ': ' + ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '));
        }
        if (!selected.errors.length) {
          for (const name of selected.fileNames) {
            if (!host.fileExists(name)) gaps.push('Missing committed compiler input: ' + name.slice(1));
          }
          sources = selected.fileNames
            .map((p) => p.slice(1))
            .filter(
              (p) =>
                inside(p, sourceRoot) &&
                /\.[cm]?tsx?$/.test(p) &&
                !/\.d\.[cm]?ts$/.test(p) &&
                host.fileExists('/' + p)
            );
          witnesses.push(...sources.flatMap((p) => entryWitnesses(p, files.read(p), gaps)));
        }
      }
    } else gaps.push('Select a TypeScript configuration for ' + path);
    return {
      path,
      name: pkg.name,
      manifest,
      config: configPresent ? config : null,
      resolver,
      sourceRoot: sources.length || pages.length ? sourceRoot : null,
      ...(pages.length ? { pages, storefront } : {}),
      witnesses
    };
  });
  function candidates(role: Role, optional = false) {
    const found = workspaces.flatMap((w) => w.witnesses.filter((row) => row.role === role));
    if (found.length !== 1 && !(optional && found.length === 0))
      gaps.push('Resolve ' + role + ' entry from ' + found.length + ' candidate call sites');
    return found;
  }
  const astro = candidates('astro', true);
  const backend = candidates('backend');
  const react = candidates('react', astro.length > 0);
  if (workspaces.some((w) => new Set(w.witnesses.map((entry) => entry.role)).size > 1))
    gaps.push('Confirm distinct backend and client workspaces');
  if (!files.paths.includes(lock)) gaps.push('Select a committed package lock');
  return { workspaces, candidates: { backend, react, ...(astro.length ? { astro } : {}) }, lock, gaps };
}
