import { isBuiltin } from 'node:module';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import type { Module } from './native.js';

interface Reference {
  name: string;
  node: ts.Node;
  spec: ts.Node;
  symbols?: ts.Node[];
  namespace?: boolean;
  qualifier?: ts.Identifier;
  typeQuery?: boolean;
}
export interface Edge {
  from: string;
  to: string;
  location: string;
  specifier: string;
  kind: 'runtime' | 'erased';
  symbols: 'types' | 'value' | 'unknown';
}
function references(sf: ts.SourceFile, unresolved: string[]) {
  const refs: Reference[] = [];
  const literal = (n: ts.Node | undefined) => (n && ts.isStringLiteralLike(n) ? n.text : undefined);
  const visit = (node: ts.Node) => {
    let spec: ts.Node | undefined,
      symbols: ts.Node[] | undefined,
      namespace = false,
      typeQuery = false,
      qualifier: ts.Identifier | undefined;
    if (ts.isImportDeclaration(node)) {
      spec = node.moduleSpecifier;
      symbols = [];
      const clause = node.importClause,
        named = clause?.namedBindings;
      if (clause?.name) symbols.push(clause.name);
      if (named && ts.isNamedImports(named))
        symbols.push(...named.elements.map((e) => e.propertyName ?? e.name));
      else if (named) qualifier = named.name;
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      spec = node.moduleSpecifier;
      if (node.exportClause && ts.isNamedExports(node.exportClause))
        symbols = node.exportClause.elements.map((e) => e.propertyName ?? e.name);
      else namespace = true;
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      spec = node.moduleReference.expression;
      namespace = true;
    } else if (ts.isImportTypeNode(node)) {
      if (ts.isLiteralTypeNode(node.argument)) spec = node.argument.literal;
      if (node.qualifier && ts.isIdentifier(node.qualifier)) symbols = [node.qualifier];
      else namespace = true;
      typeQuery = node.isTypeOf;
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      spec = node.arguments[0];
      namespace = true;
      if (!spec) unresolved.push('Missing dependency target: ' + sf.fileName);
    }
    if (spec) {
      const name = literal(spec);
      if (name === undefined) unresolved.push('Computed or unsupported dependency target');
      else refs.push({ name, node, spec, symbols, namespace, qualifier, typeQuery });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return refs;
}
function classify(
  ref: Reference,
  checker: ts.TypeChecker,
  problems: string[],
  location: string
): Edge['symbols'] {
  const names = [...(ref.symbols ?? [])];
  let value = !!ref.typeQuery || !!ref.namespace,
    unknown = false;
  if (ref.qualifier) {
    const binding = checker.getSymbolAtLocation(ref.qualifier);
    const visit = (node: ts.Node) => {
      if (ts.isIdentifier(node) && node !== ref.qualifier && checker.getSymbolAtLocation(node) === binding) {
        const parent = node.parent;
        if (ts.isQualifiedName(parent) && parent.left === node) names.push(parent.right);
        else if (ts.isPropertyAccessExpression(parent) && parent.expression === node) names.push(parent.name);
        else unknown = true;
      }
      ts.forEachChild(node, visit);
    };
    visit(ref.node.getSourceFile());
  }
  for (const n of names) {
    let sym = checker.getSymbolAtLocation(n);
    if (sym && sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
    if (!sym?.declarations?.length) unknown = true;
    else if (sym.flags & ts.SymbolFlags.Value) value = true;
    else if (!(sym.flags & ts.SymbolFlags.Type)) unknown = true;
  }
  if (unknown) problems.push('Unresolved public symbol at ' + location);
  return value ? 'value' : unknown ? 'unknown' : 'types';
}
export function inspectSources(
  dir: string,
  files: string[],
  modules: Module[],
  config: Record<string, any>,
  external: Set<string>,
  resolverDir = dir,
  assets: readonly string[] = []
) {
  const unresolved: string[] = [],
    edges: Edge[] = [];
  const opts = ts.convertCompilerOptionsFromJson(config.compilerOptions ?? {}, resolverDir);
  if (opts.errors.length) throw Error('Unsupported TypeScript compiler options');
  const options = {
    ...opts.options,
    ...(!opts.options.baseUrl && opts.options.paths ? { baseUrl: dir } : {}),
    noEmit: false,
    noEmitOnError: false,
    emitDeclarationOnly: false,
    declaration: false,
    incremental: false,
    composite: false
  };
  const host = ts.createCompilerHost(options);
  // Expose snapshot files and the pinned compiler libraries only. Parent directories may contain unrelated projects.
  const libs = ts.getDefaultLibFilePath(options).replace(/\/[^/]+$/, '/');
  const allowed = (p: string) =>
    resolve(p).startsWith(dir + '/') || resolve(p).startsWith(libs) || resolve(p) === dir;
  const exists = host.fileExists,
    read = host.readFile,
    dirs = host.directoryExists!;
  host.fileExists = (p) => allowed(p) && exists(p);
  host.readFile = (p) => (allowed(p) ? read(p) : undefined);
  host.directoryExists = (p) => allowed(p) && dirs(p);
  const program = ts.createProgram(
      files.map((f) => join(dir, f)),
      options,
      host
    ),
    checker = program.getTypeChecker();
  for (const file of files) {
    const sf = program.getSourceFile(join(dir, file));
    if (!sf) {
      unresolved.push('Missing compiler source: ' + file);
      continue;
    }
    const problems: string[] = [];
    for (const d of program.getSyntacticDiagnostics(sf))
      problems.push('TS' + d.code + ' ' + ts.flattenDiagnosticMessageText(d.messageText, ' '));
    if (sf.referencedFiles.length || sf.typeReferenceDirectives.length)
      problems.push('Unsupported reference directive');
    const refs = references(sf, problems);
    const emitted = new Set<string>();
    const positions = new Set<number>();
    const emit = program.emit(
      sf,
      (path, txt) => {
        if (!/\.[cm]?jsx?$/.test(path)) return;
        const parsed = ts.createSourceFile(file + '.js', txt, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
        for (const ref of references(parsed, [])) emitted.add(ref.name);
      },
      undefined,
      false,
      {
        after: [
          () => (transformed) => {
            for (const r of references(transformed, [])) {
              const original = ts.getOriginalNode(r.node);
              for (const declaration of refs)
                if (original === declaration.node || (r.spec.pos >= 0 && r.spec.pos === declaration.spec.pos))
                  positions.add(declaration.node.pos);
            }
            return transformed;
          }
        ]
      }
    );
    if (emit.emitSkipped) problems.push('Compiler skipped JavaScript emission');
    const native = modules.find((m) => m.source === file);
    if (!native) problems.push('Missing dependency-cruiser module');
    const covered = new Set<string>();
    for (const ref of refs) {
      const pos = sf.getLineAndCharacterOfPosition(ref.node.getStart(sf));
      const location = file + ':' + (pos.line + 1);
      const localAsset = relative(dir, resolve(dir, file, '..', ref.name));
      if (ref.name.startsWith('.') && localAsset.endsWith('.css') && assets.includes(localAsset)) {
        covered.add(localAsset);
        continue;
      }
      const resolution = ts.resolveModuleName(ref.name, sf.fileName, options, host).resolvedModule;
      const pkg = ref.name
        .split('/')
        .slice(0, ref.name.startsWith('@') ? 2 : 1)
        .join('/');
      const localAlias = Object.keys(options.paths ?? {}).some((pattern) => {
        if (!pattern.includes('*')) return pattern === ref.name;
        const [prefix, suffix] = pattern.split('*');
        return ref.name.startsWith(prefix) && ref.name.endsWith(suffix);
      });
      if (!resolution && !localAlias && (isBuiltin(ref.name) || external.has(pkg))) continue;
      if (!resolution) {
        problems.push('Unresolved import ' + ref.name + ' at ' + location);
        continue;
      }
      const to = relative(dir, resolution.resolvedFileName);
      if (!files.includes(to)) {
        problems.push('Reachable local target outside inventory: ' + to);
        continue;
      }
      const dep = native?.dependencies.find((d) => d.resolved === to && !d.couldNotResolve);
      if (!dep) problems.push('Missing native edge to ' + to);
      covered.add(to);
      const rewritten = ref.name.replace(/\.([cm]?)tsx?$/, '.$1js');
      const loaded = emitted.has(ref.name) || emitted.has(rewritten);
      const same = refs.filter((r) => r.name === ref.name);
      if (loaded && same.length > 1 && !same.some((r) => positions.has(r.node.pos)))
        problems.push('Ambiguous emitted dependency at ' + location);
      const runtime = loaded && (same.length === 1 || positions.has(ref.node.pos));
      const kind = runtime ? 'runtime' : 'erased';
      edges.push({
        from: file,
        to,
        specifier: ref.name,
        location,
        kind,
        symbols: classify(ref, checker, problems, location)
      });
    }
    for (const dep of native?.dependencies ?? []) {
      if (
        dep.coreModule ||
        covered.has(dep.resolved) ||
        external.has(
          dep.module
            .split('/')
            .slice(0, dep.module.startsWith('@') ? 2 : 1)
            .join('/')
        )
      )
        continue;
      problems.push('Unmatched native dependency: ' + dep.module);
    }
    problems.forEach((s) => unresolved.push(file + ': ' + s));
  }
  return { edges, unresolved };
}
