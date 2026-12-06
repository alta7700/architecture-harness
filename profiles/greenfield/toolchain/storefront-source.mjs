import { parse } from '@astrojs/compiler/sync';
import ts from 'typescript';
import { dirname, posix } from 'node:path';

export function fragments(file, text, gaps) {
  if (!file.endsWith('.astro')) return [{ text, line: 1, realm: 'module' }];
  const parsed = parse(text, { position: true });
  const result = [];
  for (const d of parsed.diagnostics) if (d.severity === 1) gaps.push({ location: file, reason: d.text });
  function walk(node) {
    const add = (value, line, realm) => {
      if (!line) gaps.push({ location: file, reason: 'Missing compiler source position' });
      else result.push({ text: value, line, realm });
    };
    if (node.type === 'frontmatter') add(node.value, node.position?.start.line, 'build');
    if (node.type === 'element' && node.name === 'script') {
      if (node.attributes?.length) gaps.push({ location: file, reason: 'Unsupported attributed script' });
      for (const child of node.children) add(child.value, child.position?.start.line, 'browser');
      return;
    }
    if (node.type === 'expression') {
      for (const child of node.children ?? []) {
        if (child.type === 'text' && /\b(?:import|fetch|require|XMLHttpRequest)\b/.test(child.value))
          gaps.push({
            location: file + ':' + child.position?.start.line,
            reason: 'Unresolved inline template request or import'
          });
      }
    }
    for (const attr of node.attributes ?? []) {
      if (attr.kind !== 'quoted' && /\b(?:import|fetch|require|XMLHttpRequest)\b/.test(attr.value ?? ''))
        gaps.push({ location: file, reason: 'Unresolved request or import in template attribute' });
    }
    for (const child of node.children ?? []) walk(child);
  }
  walk(parsed.ast);
  return result;
}

export function inspectStorefront({
  files,
  root,
  sdk,
  assets,
  dependencies,
  callers = {},
  buildAdapter,
  browserAdapter,
  apiPath = '/v1/'
}) {
  const edges = [],
    gaps = [],
    blocking = [],
    covered = [],
    code = {},
    imports = new Map(),
    units = new Map();
  const all = new Set(Object.keys(files));
  const resolveLocal = (file, name) => {
    const base = posix.normalize(posix.join(dirname(file), name));
    return [base, base + '.ts', base + '.tsx', base + '.js', base + '/index.ts'].find(
      (p) => all.has(p) || (p.startsWith(sdk + '/') && all.has(p))
    );
  };
  const roles = new Map([
    [buildAdapter, 'build'],
    [browserAdapter, 'browser']
  ]);
  for (const [file, text] of Object.entries(files)) {
    if (!file.startsWith(root + '/') || file.startsWith(sdk + '/') || !/\.(?:astro|[cm]?[jt]sx?)$/.test(file))
      continue;
    covered.push(file);
    const slices = fragments(file, text, gaps);
    code[file] = slices;
    const records = [];
    for (const part of slices) {
      const sf = ts.createSourceFile(
        file.replace(/\.astro$/, '.ts'),
        part.text,
        ts.ScriptTarget.Latest,
        true
      );
      const at = (n) => file + ':' + (part.line + sf.getLineAndCharacterOfPosition(n.getStart(sf)).line);
      for (const diag of sf.parseDiagnostics)
        gaps.push({ location: file, reason: ts.flattenDiagnosticMessageText(diag.messageText, ' ') });
      const names = new Map(),
        calls = [],
        exports = new Map();
      function reference(n, name, erased) {
        const to = resolveLocal(file, name);
        if (!name.startsWith('.')) {
          const pkg = name
            .split('/')
            .slice(0, name.startsWith('@') ? 2 : 1)
            .join('/');
          if (['pg', 'postgres', 'node:sqlite', 'better-sqlite3'].includes(pkg))
            blocking.push({ location: at(n), reason: 'Storefront imports persistence ' + pkg });
          else if (!dependencies.includes(pkg) && !(name === 'node:crypto' && part.realm !== 'browser'))
            gaps.push({ location: at(n), reason: 'Unbound storefront dependency ' + name });
        } else if (!to) gaps.push({ location: at(n), reason: 'Unresolved storefront import ' + name });
        else if (!assets.includes(to) && !to.startsWith(sdk + '/'))
          edges.push({
            from: file,
            to,
            specifier: name,
            location: at(n),
            kind: erased ? 'erased' : 'runtime',
            symbols: erased ? 'types' : 'value'
          });
        return to;
      }
      function visit(n, owner = ':entry') {
        if (ts.isFunctionDeclaration(n) && n.name) {
          owner = n.name.text;
          if (n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) exports.set(owner, owner);
        }
        if (
          ts.isVariableDeclaration(n) &&
          ts.isIdentifier(n.name) &&
          n.initializer &&
          (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
        )
          owner = n.name.text;
        if (
          (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) &&
          n.moduleSpecifier &&
          ts.isStringLiteral(n.moduleSpecifier)
        ) {
          const to = reference(n, n.moduleSpecifier.text, n.importClause?.isTypeOnly || n.isTypeOnly);
          const bindings = n.importClause?.namedBindings ?? n.exportClause;
          for (const item of bindings?.elements ?? []) {
            const ref = { to, name: (item.propertyName ?? item.name).text };
            names.set(item.name.text, ref);
            if (ts.isExportDeclaration(n)) exports.set(item.name.text, ref);
          }
          if (to && n.importClause?.name) names.set(n.importClause.name.text, { to, name: 'default' });
          if (ts.isExportDeclaration(n) && !bindings && to)
            gaps.push({ location: at(n), reason: 'Unsupported wildcard re-export in authored caller' });
        }
        if (ts.isCallExpression(n)) {
          const expr = n.expression;
          const name = ts.isIdentifier(expr)
            ? expr.text
            : ts.isPropertyAccessExpression(expr)
              ? expr.name.text
              : '';
          if (name === 'fetch' || (name === 'open' && expr.getText(sf).includes('xhr'))) {
            const url = n.arguments[0];
            if (url && ts.isStringLiteralLike(url)) {
              if (url.text.startsWith(apiPath))
                blocking.push({ location: at(n), reason: 'Handwritten request to owned API' });
              else if (!url.text.startsWith('/') && !/^https?:\/\//.test(url.text))
                gaps.push({ location: at(n), reason: 'Unresolved request destination' });
            } else gaps.push({ location: at(n), reason: 'Unresolved request destination' });
          }
          if (expr.kind === ts.SyntaxKind.ImportKeyword || name === 'require')
            gaps.push({ location: at(n), reason: 'Unresolved dynamic caller dispatch' });
          if (ts.isElementAccessExpression(expr))
            gaps.push({ location: at(n), reason: 'Unsupported computed operation dispatch' });
          calls.push({ owner, name, at: at(n) });
        }
        ts.forEachChild(n, (c) => visit(c, owner));
      }
      visit(sf);
      records.push({ realm: part.realm, names, calls, exports });
    }
    units.set(file, records);
  }
  for (const [entry, expected] of Object.entries(callers)) {
    const observed = new Set(),
      visited = new Set();
    function follow(file, name, realm) {
      const key = [file, name, realm].join('#');
      if (visited.has(key)) return;
      visited.add(key);
      if (roles.get(file) === 'build' && realm === 'browser')
        blocking.push({ location: file, reason: 'Browser reaches build-only adapter' });
      if (file === sdk + '/sdk.gen.ts') {
        observed.add(name);
        return;
      }
      for (const unit of units.get(file) ?? []) {
        const forwarded = unit.exports.get(name);
        if (forwarded?.to) follow(forwarded.to, forwarded.name, realm);
        for (const call of unit.calls.filter((c) => c.owner === name)) {
          const ref = unit.names.get(call.name);
          if (ref?.to) follow(ref.to, ref.name, unit.realm === 'browser' ? 'browser' : realm);
          else if (unit.calls.some((c) => c.owner === call.name)) follow(file, call.name, realm);
        }
      }
    }
    for (const start of [':entry', 'getStaticPaths', 'GET']) follow(entry, start, 'build');
    for (const op of expected)
      if (!observed.has(op))
        gaps.push({ location: entry, reason: 'Missing actual generated caller for ' + op });
    imports.set(entry, [...observed].sort());
  }
  return { edges, gaps, blocking, covered, code, operations: Object.fromEntries(imports) };
}
