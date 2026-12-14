import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { greenfieldToolchain } from './greenfield.js';
import { digest } from '../core/public.js';
import type { Input, Policy, Required, Result } from '../core/public.js';
import { navigationContract } from './navigation-contract.js';

type Tag = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
function literal(tag: Tag, key: string) {
  const prop = tag.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === key);
  if (!prop || !ts.isJsxAttribute(prop)) return undefined;
  const init = prop.initializer;
  if (!init) return true;
  if (ts.isStringLiteral(init)) return init.text;
  if (ts.isJsxExpression(init) && init.expression) {
    if (ts.isStringLiteralLike(init.expression)) return init.expression.text;
    if (init.expression.kind === ts.SyntaxKind.TrueKeyword) return true;
  }
  return null;
}
function unwrap(n: ts.Node): ts.Node {
  return ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)
    ? unwrap(n.expression)
    : n;
}

export function inspectNavigation(dir: string, policy: Policy) {
  const binding = navigationContract(policy)!;
  const c = binding.contract;
  const workspace = policy.greenfield!.workspaces.find((w) => w.role === 'react')!;
  const gaps = new Set<string>(),
    violations = new Set<string>();
  const json = (p: string) => JSON.parse(readFileSync(join(dir, p), 'utf8'));
  const dependency = 'react-router-dom';
  const manifest = json(workspace.manifest),
    lock = json('package-lock.json').packages;
  let installed = '';
  try {
    let path = c.workspace;
    while (true) {
      const key = (path ? path + '/' : '') + 'node_modules/' + dependency;
      if (lock[key]) {
        const pkg = json(key + '/package.json');
        if (pkg.name === dependency && pkg.version === lock[key].version) installed = pkg.version;
        break;
      }
      if (!path) break;
      path = dirname(path) === '.' ? '' : dirname(path);
    }
    if (
      !manifest.dependencies?.[dependency] ||
      !lock[c.workspace]?.dependencies?.[dependency] ||
      lock[c.workspace].dependencies[dependency] !== manifest.dependencies[dependency] ||
      !installed
    )
      gaps.add('workspace-dependency');
  } catch {
    gaps.add('workspace-dependency');
  }
  let containers = new Map<string, number>();
  try {
    const tools = process.env.HARNESS_GREENFIELD_TOOLS;
    if (!tools) throw Error('navigation-tools');
    const { inspectHtml } = createRequire(import.meta.url)(join(resolve(tools), 'navigation-html.mjs'));
    const html = inspectHtml(readFileSync(join(dir, c.workspace, 'index.html'), 'utf8'));
    const { scripts, htmlBase } = html;
    containers = html.containers;
    if (scripts.length !== 1 || htmlBase || !/^\.?\/?[A-Za-z0-9_./-]+$/.test(scripts[0]))
      gaps.add('html-entry');
    else if (resolve(dir, c.workspace, scripts[0].replace(/^\//, '')) !== resolve(dir, c.entry))
      violations.add('html-entry');
  } catch {
    gaps.add('html-entry');
  }
  const configFile = join(dir, workspace.config);
  const config = ts.readConfigFile(configFile, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config ?? {}, ts.sys, dirname(configFile));
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();
  const entry = program.getSourceFile(join(dir, c.entry));
  if (config.error || parsed.errors.length || !entry || !program.getSourceFile(join(dir, c.routes)))
    gaps.add('compiler-input');

  // Follow the symbol of the rendered value. A local alias or a component with
  // a familiar name does not acquire a router package's identity.
  function symbol(node: ts.Node) {
    const s = checker.getSymbolAtLocation(node);
    return s && s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
  }
  function exported(node: ts.Node, module: string, name: string) {
    const actual = symbol(node);
    if (!actual) return false;
    const source = node.getSourceFile();
    for (const stmt of source.statements) {
      if (
        !ts.isImportDeclaration(stmt) ||
        !ts.isStringLiteral(stmt.moduleSpecifier) ||
        stmt.moduleSpecifier.text !== module
      )
        continue;
      const resolved = ts.resolveModuleName(module, source.fileName, parsed.options, ts.sys).resolvedModule;
      if (
        resolved?.packageId?.name !==
          module
            .split('/')
            .slice(0, module.startsWith('@') ? 2 : 1)
            .join('/') &&
        !(module === 'react-dom/client' && resolved?.packageId?.name === '@types/react-dom') &&
        !(module === 'react' && resolved?.packageId?.name === '@types/react')
      )
        continue;
      const mod = checker.getSymbolAtLocation(stmt.moduleSpecifier);
      const target = mod && checker.getExportsOfModule(mod).find((s) => s.name === name);
      if (
        target &&
        (target.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(target) : target) === actual
      )
        return true;
    }
    return false;
  }
  const mounted: string[] = [],
    paths: string[] = [],
    links: string[] = [];
  let routeSets = 0,
    indexCount = 0,
    opaque = false;
  const seen = new Set<ts.Node>();
  function visit(n: ts.Node, router = false, routes = false) {
    n = unwrap(n);
    if (n.kind === ts.SyntaxKind.NullKeyword || ts.isStringLiteralLike(n)) return;
    if (ts.isConditionalExpression(n)) {
      // Conditional presentation is common inside a page. Conditional route
      // declarations cannot prove a single finite mounted inventory.
      const before = mounted.length + paths.length + links.length + routeSets + indexCount;
      visit(n.whenTrue, router, routes);
      visit(n.whenFalse, router, routes);
      if (mounted.length + paths.length + links.length + routeSets + indexCount !== before) opaque = true;
      return;
    }
    if (
      ts.isExpression(n) &&
      checker.getTypeAtLocation(n).flags &
        (ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike)
    )
      return;
    if (ts.isJsxExpression(n)) {
      if (n.expression) visit(n.expression, router, routes);
      return;
    }
    if (ts.isJsxText(n)) return;
    if (ts.isJsxFragment(n)) {
      n.children.forEach((ch) => visit(ch, router, routes));
      return;
    }
    if (!ts.isJsxElement(n) && !ts.isJsxSelfClosingElement(n)) {
      opaque = true;
      return;
    }
    const tag = ts.isJsxElement(n) ? n.openingElement : n;
    const children = ts.isJsxElement(n) ? n.children : [];
    const key = tag.tagName;
    const routerTag = (name: string) => exported(key, dependency, name);
    if (routerTag('BrowserRouter')) {
      const basename = literal(tag, 'basename');
      if (basename === null) opaque = true;
      mounted.push(typeof basename === 'string' ? basename : basename === undefined ? '/' : '');
      if (tag.attributes.properties.some(ts.isJsxSpreadAttribute)) opaque = true;
      children.forEach((ch) => visit(ch, true, false));
      return;
    }
    if (routerTag('Routes')) {
      routeSets++;
      if (!router || relative(dir, n.getSourceFile().fileName) !== c.routes)
        violations.add('mounted-inventory');
      children.forEach((ch) => visit(ch, router, true));
      return;
    }
    if (routerTag('Route')) {
      if (
        !routes ||
        children.some((ch) => !ts.isJsxText(ch)) ||
        tag.attributes.properties.some(ts.isJsxSpreadAttribute)
      )
        opaque = true;
      const element = tag.attributes.properties.find(
        (p) => ts.isJsxAttribute(p) && p.name.getText() === 'element'
      );
      if (
        !element ||
        !ts.isJsxAttribute(element) ||
        !element.initializer ||
        !ts.isJsxExpression(element.initializer) ||
        !element.initializer.expression
      ) {
        opaque = true;
        return;
      }
      const node = unwrap(element.initializer.expression);
      if (literal(tag, 'index') === true) {
        indexCount++;
        if (!ts.isJsxSelfClosingElement(node) || !exported(node.tagName, dependency, 'Navigate'))
          opaque = true;
        else if (
          literal(node, 'to') === null ||
          literal(node, 'replace') === null ||
          node.attributes.properties.some(ts.isJsxSpreadAttribute)
        )
          opaque = true;
        else if (
          literal(node, 'to') !== c.pages.find((p) => p.id === c.index)!.path ||
          literal(node, 'replace') !== true
        )
          violations.add('index-redirect');
      } else {
        const path = literal(tag, 'path');
        if (path === '*') return;
        if (
          typeof path !== 'string' ||
          /[:*?]/.test(path) ||
          (!ts.isJsxSelfClosingElement(node) && !ts.isJsxElement(node))
        )
          opaque = true;
        else {
          const elementTag = ts.isJsxSelfClosingElement(node) ? node.tagName : node.openingElement.tagName;
          const d = symbol(elementTag)?.valueDeclaration;
          if (
            !/^[a-z]/.test(elementTag.getText()) &&
            (!d || (ts.isVariableDeclaration(d) && d.initializer && ts.isCallExpression(d.initializer)))
          )
            opaque = true;
          paths.push('/' + path.replace(/^\//, ''));
          visit(node, router, false);
        }
      }
      return;
    }
    if (routerTag('NavLink') || routerTag('Link')) {
      const to = literal(tag, 'to');
      if (!router || typeof to !== 'string' || tag.attributes.properties.some(ts.isJsxSpreadAttribute))
        opaque = true;
      else {
        const path = '/' + to.replace(/^\//, '');
        links.push(path);
        const label =
          literal(tag, 'aria-label') ??
          (children.every(ts.isJsxText)
            ? children
                .map((n) => n.getText().trim())
                .join(' ')
                .trim()
            : undefined);
        if (!label || typeof label !== 'string') opaque = true;
        else if (!c.pages.some((page) => page.path === path && page.link === label))
          violations.add('link-inventory');
      }
      return;
    }
    if (
      (ts.isIdentifier(key) && /^[a-z]/.test(key.text)) ||
      exported(key, 'react', 'StrictMode') ||
      exported(key, 'react', 'Fragment')
    ) {
      children.forEach((ch) => visit(ch, router, routes));
      return;
    }
    const decl = symbol(key)?.valueDeclaration;
    const fn =
      decl &&
      (ts.isFunctionDeclaration(decl)
        ? decl
        : ts.isVariableDeclaration(decl) &&
            decl.initializer &&
            (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))
          ? decl.initializer
          : undefined);
    if (
      !fn?.body ||
      seen.has(fn) ||
      !relative(dir, fn.getSourceFile().fileName).startsWith(workspace.root + '/')
    ) {
      opaque = true;
      return;
    }
    const body = fn.body;
    const returns: ts.Expression[] = [];
    if (!ts.isBlock(body)) returns.push(body);
    else {
      const find = (node: ts.Node) => {
        if (ts.isFunctionLike(node)) return;
        if (ts.isReturnStatement(node) && node.expression) returns.push(node.expression);
        else ts.forEachChild(node, find);
      };
      ts.forEachChild(body, find);
    }
    if (returns.length !== 1) {
      opaque = true;
      return;
    }
    seen.add(fn);
    visit(returns[0], router, routes);
    seen.delete(fn);
  }
  let roots = 0;
  if (entry)
    for (const st of entry.statements) {
      if (!ts.isExpressionStatement(st) || !ts.isCallExpression(st.expression)) continue;
      const call = st.expression;
      if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'render') continue;
      let receiver: ts.Expression = call.expression.expression;
      if (ts.isIdentifier(receiver)) {
        const d = symbol(receiver)?.valueDeclaration;
        if (!d || !ts.isVariableDeclaration(d) || !d.initializer || !(d.parent.flags & ts.NodeFlags.Const))
          continue;
        receiver = d.initializer;
      }
      if (!ts.isCallExpression(receiver) || !exported(receiver.expression, 'react-dom/client', 'createRoot'))
        continue;
      const container = receiver.arguments[0] && unwrap(receiver.arguments[0]);
      if (
        !container ||
        !ts.isCallExpression(container) ||
        !ts.isPropertyAccessExpression(container.expression) ||
        container.expression.name.text !== 'getElementById' ||
        container.expression.expression.getText() !== 'document' ||
        !symbol(container.expression.expression)?.declarations?.some((d) =>
          program.isSourceFileDefaultLibrary(d.getSourceFile())
        ) ||
        container.arguments.length !== 1 ||
        !ts.isStringLiteral(container.arguments[0]) ||
        containers.get(container.arguments[0].text) !== 1
      ) {
        gaps.add('mount-container');
        continue;
      }
      roots++;
      if (call.arguments.length === 1) visit(call.arguments[0]);
      else opaque = true;
    }
  if (roots !== 1 || opaque || !mounted.length || !routeSets) gaps.add('unresolved-mounted-router');
  if (mounted.length > 1 || routeSets > 1 || mounted.some((path) => path && path !== c.mount))
    violations.add('mounted-inventory');
  const expected = c.pages.map((p) => p.path).sort();
  if (
    paths.some((p) => !expected.includes(p)) ||
    paths.length !== new Set(paths).size ||
    (!opaque && routeSets && (digest(paths.sort()) !== digest(expected) || indexCount !== 1))
  )
    violations.add('page-inventory');
  if (
    links.some((p) => !expected.includes(p)) ||
    (!opaque && routeSets && expected.some((p) => !links.includes(p)))
  )
    violations.add('link-inventory');
  return {
    version: 1,
    workspace: c.workspace,
    contractSha256: binding.contractSha256,
    dependencyVersion: installed,
    mounted: mounted.length,
    routeSets,
    pages: c.pages.filter((p) => paths.includes(p.path)).map((p) => p.id),
    violations: [...violations].sort(),
    gaps: [...gaps].sort()
  };
}

export function projectNavigation(dir: string, policy: Policy, input: Input, rows: Required[]) {
  // Compiler resolution uses the actual workspace install and its reviewed npm lock.
  if (
    !process.env.HARNESS_GREENFIELD_TOOLS ||
    digest(greenfieldToolchain(process.env.HARNESS_GREENFIELD_TOOLS)) !== digest(policy.greenfield!.toolchain)
  )
    throw Error('navigation-toolchain-pin');
  const ci = spawnSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], {
    cwd: dir,
    stdio: 'ignore',
    timeout: 120_000
  });
  if (ci.status !== 0) throw Error('navigation-dependency-install');
  const raw = inspectNavigation(dir, policy);
  const row = rows.find((r) => r.check === 'react-admin-navigation')!;
  const result: Result = {
    schemaVersion: 1,
    check: row.check,
    scope: row.scope,
    observedInputSha256: digest(input),
    adapter: 'react-admin-navigation@1',
    tool: 'TypeScript ' + ts.version,
    command: ['inspect-mounted-router'],
    rawExit: raw.gaps.length ? 2 : raw.violations.length ? 1 : 0,
    reporter: 'json',
    evidenceRef: '#/evidence/navigation',
    covered: row.expected,
    unresolved: raw.gaps,
    findings: raw.violations.map((reason) => ({
      id: 'EVD-01:navigation:' + reason,
      rule: row.rule,
      severity: 'error',
      location: raw.workspace,
      reason
    }))
  };
  return { raw, result };
}
