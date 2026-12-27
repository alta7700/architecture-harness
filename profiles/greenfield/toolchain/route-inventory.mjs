import ts from 'typescript';
import { conditionalMiddleware, middleware } from './hono-middleware.mjs';
import { programFor, virtual } from './typescript-project.mjs';

const verbs = new Set(['get', 'head', 'post', 'patch', 'delete', 'put', 'options', 'trace']);
const key = (method, prefix, path) =>
  method.toUpperCase() + ' ' + ('/' + [prefix, path].join('/').split('/').filter(Boolean).join('/'));
const location = (n) =>
  n.getSourceFile().fileName.slice(virtual.length) +
  ':' +
  (n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line + 1);

export function routeInventory(files, binding) {
  const program = programFor(files),
    checker = program.getTypeChecker();
  const routes = [],
    gaps = [],
    active = new Set(),
    reached = new Set();
  const gap = (n, reason) => gaps.push({ location: n ? location(n) : binding.entry, reason });
  function symbol(n) {
    const s = checker.getSymbolAtLocation(n);
    return s && s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
  }
  function declaration(n) {
    return symbol(n)?.valueDeclaration;
  }
  function initializer(n) {
    if (ts.isIdentifier(n)) {
      const d = declaration(n);
      if (d && ts.isVariableDeclaration(d) && d.parent.flags & ts.NodeFlags.Const) return d.initializer;
    }
  }
  function follow(n, prefix) {
    if (!n) return;
    if (ts.isIdentifier(n)) {
      const d = initializer(n);
      if (!d) return gap(n, 'Unresolved router value');
      return follow(d, prefix);
    }
    if (!ts.isCallExpression(n)) return gap(n, 'Unsupported router construction');
    const fn = declaration(n.expression);
    if (!fn?.body || !ts.isBlock(fn.body)) return gap(n, 'Unresolved router factory');
    inspectFunction(fn, prefix);
  }
  function registration(call, method, prefix) {
    const arg = call.arguments[0];
    if (!arg) return gap(call, 'Missing route arguments');
    if (method === 'use') {
      if (!middleware(checker, call)) gap(call,'Unresolved Hono middleware');
      return;
    }
    if (method === 'route') {
      if (!ts.isStringLiteralLike(arg)) return gap(call, 'Unresolved mounted router prefix');
      if (!call.arguments[1]) return gap(call, 'Missing mounted router');
      return follow(call.arguments[1], key('get', prefix, arg.text).slice(4));
    }
    if (method === 'openapi') {
      const value = initializer(arg) ?? arg;
      const config = ts.isCallExpression(value) && value.arguments[0];
      if (!config || !ts.isObjectLiteralExpression(config)) return gap(call, 'Unresolved route definition');
      const props = {};
      for (const p of config.properties) {
        if (!ts.isPropertyAssignment(p) || ts.isComputedPropertyName(p.name))
          return gap(call, 'Unresolved route options');
        if (ts.isStringLiteralLike(p.initializer)) props[p.name.text] = p.initializer.text;
      }
      if (!verbs.has(props.method) || typeof props.path !== 'string')
        return gap(call, 'Unresolved HTTP method or path');
      routes.push({
        key: key(props.method, prefix, props.path),
        operationId: props.operationId,
        location: location(call)
      });
    } else if (verbs.has(method)) {
      if (!ts.isStringLiteralLike(arg)) return gap(call, 'Unresolved HTTP route');
      const name = key(method, prefix, arg.text);
      if (!binding.assets.includes(name)) routes.push({ key: name, location: location(call) });
    } else if (method !== 'onError') gap(call, 'Unsupported router operation ' + method);
  }
  function inspectFunction(fn, prefix) {
    if (active.has(fn)) return gap(fn, 'Recursive router composition');
    active.add(fn);
    reached.add(location(fn));
    try {
      const returns = fn.body.statements.filter(ts.isReturnStatement);
      if (returns.length !== 1 || !returns[0].expression) return gap(fn, 'Unresolved router return');
      const result = returns[0].expression;
      if (!ts.isIdentifier(result)) return follow(result, prefix);
      const router = symbol(result),
        init = initializer(result);
      if (!router || !init) return gap(result, 'Unresolved returned router');
      if (ts.isCallExpression(init)) follow(init, prefix);
      else if (!ts.isNewExpression(init) || !binding.routerClasses.includes(init.expression.getText()))
        gap(init, 'Unclassified router constructor');
      for (const statement of fn.body.statements) {
        if (ts.isReturnStatement(statement)) continue;
        if (ts.isIfStatement(statement) && conditionalMiddleware(checker, statement, router)) continue;
        if (ts.isVariableStatement(statement)) {
          for (const decl of statement.declarationList.declarations) {
            const expr = decl.initializer;
            if (!expr || expr === init) continue;
            if (
              ts.isCallExpression(expr) &&
              ts.isPropertyAccessExpression(expr.expression) &&
              symbol(expr.expression.expression) === router
            ) {
              if (expr.expression.name.text === 'use') gap(expr, 'Unsupported router alias from middleware');
              else registration(expr, expr.expression.name.text, prefix);
            } else {
              function referencesRouter(node) {
                if (ts.isIdentifier(node) && symbol(node) === router) return true;
                return ts.forEachChild(node, referencesRouter);
              }
              if (referencesRouter(expr)) gap(expr, 'Unsupported use of a router in an initializer');
            }
          }
          continue;
        }
        if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) {
          gap(statement, 'Conditional or unsupported router registration');
          continue;
        }
        const call = statement.expression,
          callee = call.expression;
        if (!ts.isPropertyAccessExpression(callee) || symbol(callee.expression) !== router) {
          gap(call, 'Unclassified registration helper');
          continue;
        }
        registration(call, callee.name.text, prefix);
      }
    } finally {
      active.delete(fn);
    }
  }
  const [file, name] = binding.entry.split('#');
  const source = program.getSourceFile(virtual + file);
  const module = source && checker.getSymbolAtLocation(source);
  const fn = module && checker.getExportsOfModule(module).find((s) => s.name === name)?.valueDeclaration;
  if (!fn?.body) gap(undefined, 'Missing bound HTTP entry');
  else inspectFunction(fn, '');
  if (new Set(routes.map((r) => r.key)).size !== routes.length) gap(fn, 'Duplicate registered operation');
  return { routes, gaps, reached: [...reached].sort() };
}
