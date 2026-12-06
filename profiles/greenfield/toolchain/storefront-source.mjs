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
      const children = node.children ?? [];
      if (children.length) {
        const expression = children.map((child) => (child.type === 'text' ? child.value : 'null')).join('');
        add('(' + expression + ');', children[0].position?.start.line, 'template');
      }
    }
    for (const attr of node.attributes ?? []) {
      if (['expression', 'shorthand', 'spread'].includes(attr.kind))
        add('(' + (attr.value || attr.name) + ');', attr.position?.start.line, 'template');
    }
    if (node.type === 'component') {
      add(
        node.name + '();',
        node.position?.start.line,
        node.attributes.some((a) => a.name.startsWith('client:')) ? 'island' : 'template'
      );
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
  apiPath = '/v1/',
  apiOrigin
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
    return [base, base + '.ts', base + '.tsx', base + '.astro', base + '.js', base + '/index.ts'].find(
      (p) => all.has(p) || (p.startsWith(sdk + '/') && all.has(p))
    );
  };
  const links = [];
  const roles = new Map([
    [buildAdapter, 'build'],
    [browserAdapter, 'browser']
  ]);
  for (const [file, text] of Object.entries(files)) {
    if (!file.startsWith(root + '/') || file.startsWith(sdk + '/')) continue;
    if (!/\.(?:astro|[cm]?[jt]sx?)$/.test(file)) {
      if (!assets.includes(file))
        gaps.push({ location: file, reason: 'Unsupported authored storefront input' });
      continue;
    }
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
      const options = { noResolve: true, noLib: true, types: [] };
      const host = ts.createCompilerHost(options);
      host.getSourceFile = (name) => (name === sf.fileName ? sf : undefined);
      const checker = ts.createProgram([sf.fileName], options, host).getTypeChecker();
      const symbol = (n) => checker.getSymbolAtLocation(n);
      const at = (n) => file + ':' + (part.line + sf.getLineAndCharacterOfPosition(n.getStart(sf)).line);
      for (const diag of sf.parseDiagnostics)
        gaps.push({ location: file, reason: ts.flattenDiagnosticMessageText(diag.messageText, ' ') });
      const names = new Map(),
        calls = [],
        exports = new Map(),
        declarations = new Map();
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
        if (to && !erased) links.push({ from: file, to, realm: part.realm, location: at(n) });
        return to;
      }
      function clientOrigin(call) {
        const options = call.arguments[0];
        if (
          !options ||
          !ts.isObjectLiteralExpression(options) ||
          options.properties.some(
            (p) =>
              !(ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) ||
              !ts.isIdentifier(p.name) ||
              !['client', 'path', 'query', 'body', 'headers', 'throwOnError', 'signal'].includes(p.name.text)
          )
        )
          return;
        const field = options.properties.find((p) => p.name?.getText(sf) === 'client');
        const variable =
          field &&
          (ts.isShorthandPropertyAssignment(field)
            ? checker.getShorthandAssignmentValueSymbol(field)
            : ts.isPropertyAssignment(field) &&
              ts.isIdentifier(field.initializer) &&
              symbol(field.initializer));
        if (!variable || !variable.valueDeclaration) return;
        // A direct factory result may only escape through the client option of a bound SDK call.
        let escaped = false;
        function checkUse(node) {
          if (ts.isIdentifier(node) && symbol(node) === variable && node !== variable.valueDeclaration.name) {
            const field = node.parent;
            if (
              !(
                ts.isShorthandPropertyAssignment(field) ||
                (ts.isPropertyAssignment(field) && field.name.getText(sf) === 'client')
              )
            )
              escaped = true;
          }
          ts.forEachChild(node, checkUse);
        }
        checkUse(sf);
        if (escaped) return;
        const init = variable.valueDeclaration.initializer;
        if (!init || !ts.isCallExpression(init)) return;
        const maker = names.get(symbol(init.expression));
        if (maker?.name !== 'createClient' || !maker.to?.startsWith(sdk + '/')) return;
        const config = init.arguments[0];
        if (
          !config ||
          !ts.isObjectLiteralExpression(config) ||
          !config.properties.every(ts.isPropertyAssignment)
        )
          return;
        const values = config.properties.filter((p) => p.name.getText(sf) === 'baseUrl');
        if (values.length !== 1) return;
        const value = values[0].initializer;
        if (
          ts.isPropertyAccessExpression(value) &&
          value.name.text === 'origin' &&
          ts.isPropertyAccessExpression(value.expression) &&
          value.expression.name.text === 'location' &&
          ts.isIdentifier(value.expression.expression) &&
          value.expression.expression.text === 'window' &&
          !symbol(value.expression.expression)
        )
          return 'same-origin';
      }
      function visit(n, owner = ':entry') {
        if (ts.isFunctionDeclaration(n) && n.name) {
          owner = symbol(n.name);
          declarations.set(n.name.text, owner);
          if (n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
            exports.set(
              n.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) ? 'default' : n.name.text,
              owner
            );
        }
        if (
          ts.isVariableDeclaration(n) &&
          ts.isIdentifier(n.name) &&
          n.initializer &&
          (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))
        ) {
          owner = symbol(n.name);
          declarations.set(n.name.text, owner);
          if (n.parent.parent.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
            exports.set(n.name.text, owner);
        }
        if (
          (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) &&
          n.moduleSpecifier &&
          ts.isStringLiteral(n.moduleSpecifier)
        ) {
          const to = reference(n, n.moduleSpecifier.text, n.importClause?.isTypeOnly || n.isTypeOnly);
          const bindings = n.importClause?.namedBindings ?? n.exportClause;
          for (const item of bindings?.elements ?? []) {
            const ref = { to, name: (item.propertyName ?? item.name).text };
            if (!item.isTypeOnly && !n.importClause?.isTypeOnly) names.set(symbol(item.name), ref);
            if (ts.isExportDeclaration(n)) exports.set(item.name.text, ref);
          }
          if (to && n.importClause?.name) names.set(symbol(n.importClause.name), { to, name: 'default' });
          if (ts.isImportDeclaration(n) && bindings && ts.isNamespaceImport(bindings))
            names.set(symbol(bindings.name), { to, namespace: true });
          if (ts.isExportDeclaration(n) && !bindings && to)
            gaps.push({ location: at(n), reason: 'Unsupported wildcard re-export in authored caller' });
        }
        // Account for indirect network APIs even when a genuine SDK call also exists.
        const fetchRef =
          ts.isIdentifier(n) &&
          n.text === 'fetch' &&
          (!symbol(n) || (ts.isPropertyAccessExpression(n.parent) && n.parent.name === n));
        if (fetchRef && apiOrigin) {
          const ref = ts.isPropertyAccessExpression(n.parent) ? n.parent : n;
          const call = ref.parent;
          if (!ts.isCallExpression(call) || call.expression !== ref)
            gaps.push({ location: at(n), reason: 'Unresolved indirect fetch destination' });
          else {
            const url = call.arguments[0];
            if (url && ts.isStringLiteralLike(url)) {
              let parsed;
              try {
                parsed = new URL(url.text, apiOrigin || 'https://storefront.invalid');
              } catch {}
              if (!parsed || (!url.text.startsWith('/') && !/^https?:\/\//.test(url.text)))
                gaps.push({ location: at(n), reason: 'Unresolved request destination' });
              else if (parsed.pathname.startsWith(apiPath) && (!apiOrigin || parsed.origin === apiOrigin))
                blocking.push({ location: at(n), reason: 'Handwritten request to owned API' });
            } else gaps.push({ location: at(n), reason: 'Unresolved request destination' });
          }
        }
        if (
          ts.isIdentifier(n) &&
          ['XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon'].includes(n.text)
        )
          gaps.push({ location: at(n), reason: 'Unresolved network API destination' });
        if (ts.isCallExpression(n)) {
          const expr = n.expression;
          const name = ts.isIdentifier(expr) ? expr.text : '';
          if (expr.kind === ts.SyntaxKind.ImportKeyword || name === 'require')
            gaps.push({ location: at(n), reason: 'Unresolved dynamic caller dispatch' });
          if (ts.isElementAccessExpression(expr))
            gaps.push({ location: at(n), reason: 'Unsupported computed operation dispatch' });
          if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
            const namespace = names.get(symbol(expr.expression));
            if (namespace?.namespace)
              calls.push({
                owner,
                name: expr.name.text,
                ref: { to: namespace.to, name: expr.name.text },
                origin: clientOrigin(n),
                at: at(n)
              });
          }
          calls.push({
            owner,
            name,
            target: ts.isIdentifier(expr) ? symbol(expr) : undefined,
            origin: clientOrigin(n),
            at: at(n)
          });
        }
        ts.forEachChild(n, (c) => visit(c, owner));
      }
      visit(sf);
      records.push({ realm: part.realm, names, calls, exports, declarations });
    }
    units.set(file, records);
  }
  const witnesses = [];
  const browserReached = new Set();
  function checkRealm(file, location) {
    if (browserReached.has(file)) return;
    browserReached.add(file);
    if (roles.get(file) === 'build')
      blocking.push({ location, reason: 'Browser reaches build-only adapter ' + file });
    for (const link of links.filter((e) => e.from === file && e.realm !== 'build'))
      checkRealm(link.to, link.location);
  }
  for (const link of links.filter((e) => e.realm === 'browser')) checkRealm(link.to, link.location);
  if (browserAdapter) checkRealm(browserAdapter, browserAdapter);
  for (const [entry, expected] of Object.entries(callers)) {
    const observed = new Set(),
      visited = new Set();
    const visits = new Map();
    function follow(file, name, realm, provenance) {
      if (file === sdk + '/sdk.gen.ts') {
        observed.add(name);
        return;
      }
      for (const unit of units.get(file) ?? []) {
        const target = name === ':entry' ? ':entry' : unit.exports.get(name);
        if (!target) continue;
        if (target.to) {
          followRef(file, target, realm, provenance);
          continue;
        }
        trace(file, unit, target, unit.realm === 'browser' || unit.realm === 'island' ? 'browser' : realm);
      }
    }
    function followRef(file, ref, realm, provenance) {
      const key = [file, ref.to, ref.name, realm, provenance?.file, provenance?.origin].join('#');
      if (visited.has(key)) return;
      visited.add(key);
      if (ref.to === sdk + '/sdk.gen.ts')
        witnesses.push({
          page: entry,
          file: provenance?.file ?? file,
          realm,
          operation: ref.name,
          origin: provenance?.origin
        });
      follow(ref.to, ref.name, realm, provenance);
    }
    function trace(file, unit, target, realm) {
      if (!visits.has(unit)) visits.set(unit, new Set());
      if (visits.get(unit).has(target)) return;
      visits.get(unit).add(target);
      for (const call of unit.calls.filter((c) => c.owner === target)) {
        let ref = call.ref ?? (call.target && unit.names.get(call.target));
        if (!call.target && call.name && ['template', 'island'].includes(unit.realm)) {
          const front = units.get(file).find((u) => u.realm === 'build');
          ref = [...(front?.names ?? [])].find(([s]) => s?.name === call.name)?.[1];
          if (front?.declarations.has(call.name))
            trace(file, front, front.declarations.get(call.name), realm);
        }
        if (ref?.to) {
          if (realm === 'browser') checkRealm(ref.to, call.at);
          followRef(file, ref, realm, { file, origin: call.origin });
        } else if (call.target && unit.calls.some((c) => c.owner === call.target))
          trace(file, unit, call.target, realm);
      }
    }
    for (const start of [':entry', 'getStaticPaths', 'GET']) follow(entry, start, 'build');
    for (const op of expected)
      if (!observed.has(op))
        gaps.push({ location: entry, reason: 'Missing actual generated caller for ' + op });
    imports.set(entry, [...observed].sort());
  }
  return { edges, links, witnesses, gaps, blocking, covered, code, operations: Object.fromEntries(imports) };
}
