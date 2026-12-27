import ts from 'typescript';
import { constant, directImport } from './http-values.mjs';

function setting(checker, n) {
  if (!ts.isIdentifier(n)) return false;
  const d = checker.getSymbolAtLocation(n)?.valueDeclaration;
  return (
    !!d &&
    ts.isParameter(d) &&
    ts.isIdentifier(d.name) &&
    (d.initializer
      ? ts.isStringLiteralLike(d.initializer) || bool(d.initializer)
      : [ts.SyntaxKind.StringKeyword, ts.SyntaxKind.BooleanKeyword].includes(d.type?.kind))
  );
}
const bool = (n) => n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword;
function options(checker, call) {
  if (call.arguments.length !== 1 || !ts.isObjectLiteralExpression(call.arguments[0])) return false;
  const fields = new Map();
  for (const p of call.arguments[0].properties) {
    if (!ts.isPropertyAssignment(p) || ts.isComputedPropertyName(p.name) || fields.has(p.name.text))
      return false;
    fields.set(p.name.text, p.initializer);
  }
  if (directImport(checker, call.expression, 'hono/body-limit', 'bodyLimit')) {
    const max = fields.get('maxSize');
    return (
      fields.size === 1 &&
      !!max &&
      ts.isNumericLiteral(max) &&
      Number.isSafeInteger(+max.text) &&
      +max.text > 0
    );
  }
  if (!directImport(checker, call.expression, 'hono/cors', 'cors') || !fields.has('origin')) return false;
  for (const [k, v] of fields) {
    if (!['origin', 'allowMethods', 'allowHeaders'].includes(k)) return false;
    if (ts.isArrayLiteralExpression(v) && v.elements.every(ts.isStringLiteralLike)) continue;
    if (k !== 'origin') return false;
    if (ts.isStringLiteralLike(v)) continue;
    if (!(
      ts.isCallExpression(v) &&
      ts.isPropertyAccessExpression(v.expression) &&
      v.expression.name.text === 'split' &&
      setting(checker, v.expression.expression) &&
      v.arguments.length === 1 &&
      ts.isStringLiteralLike(v.arguments[0]) &&
      v.arguments[0].text === ','
    ))
      return false;
  }
  return true;
}
function callback(checker, n) {
  if (ts.isIdentifier(n)) n = constant(checker, n) ?? checker.getSymbolAtLocation(n)?.valueDeclaration;
  if (
    !n ||
    !(ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n)) ||
    n.asteriskToken ||
    !n.body ||
    !ts.isBlock(n.body) ||
    n.parameters.length !== 2 ||
    !n.parameters.every((p) => ts.isIdentifier(p.name) && !p.initializer && !p.dotDotDotToken)
  )
    return false;
  const [ctx, next] = n.parameters.map((p) => checker.getSymbolAtLocation(p.name));
  const is = (v, s) => ts.isIdentifier(v) && !!s && checker.getSymbolAtLocation(v) === s;
  const stmts = n.body.statements;
  if (stmts.length !== 2 || !ts.isExpressionStatement(stmts[1])) return false;
  const last = stmts[1].expression;
  if (
    !ts.isAwaitExpression(last) ||
    !ts.isCallExpression(last.expression) ||
    last.expression.arguments.length ||
    !is(last.expression.expression, next)
  )
    return false;
  const first = stmts[0];
  if (ts.isExpressionStatement(first)) {
    const c = first.expression;
    return (
      ts.isCallExpression(c) &&
      ts.isPropertyAccessExpression(c.expression) &&
      is(c.expression.expression, ctx) &&
      c.expression.name.text === 'header' &&
      c.arguments.length === 2 &&
      c.arguments.every(ts.isStringLiteralLike) &&
      c.arguments[0].text.toLowerCase() === 'cache-control'
    );
  }
  if (!ts.isIfStatement(first) || first.elseStatement) return false;
  const args = first.expression;
  if (
    !ts.isBinaryExpression(args) ||
    args.operatorToken.kind !== ts.SyntaxKind.BarBarToken ||
    !ts.isPrefixUnaryExpression(args.left) ||
    args.left.operator !== ts.SyntaxKind.ExclamationToken ||
    !setting(checker, args.left.operand)
  )
    return false;
  const cmp = args.right;
  if (!ts.isBinaryExpression(cmp) || cmp.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken)
    return false;
  const { left: header, right: token } = cmp;
  if (
    !ts.isCallExpression(header) ||
    !ts.isPropertyAccessExpression(header.expression) ||
    header.expression.name.text !== 'header' ||
    header.arguments.length !== 1 ||
    !ts.isStringLiteralLike(header.arguments[0]) ||
    header.arguments[0].text.toLowerCase() !== 'authorization'
  )
    return false;
  const req = header.expression.expression;
  if (
    !ts.isPropertyAccessExpression(req) ||
    req.name.text !== 'req' ||
    !is(req.expression, ctx) ||
    !ts.isBinaryExpression(token) ||
    token.operatorToken.kind !== ts.SyntaxKind.PlusToken ||
    !ts.isStringLiteralLike(token.left) ||
    !is(token.right, checker.getSymbolAtLocation(args.left.operand))
  )
    return false;
  let branch = first.thenStatement;
  if (ts.isBlock(branch) && branch.statements.length === 1) branch = branch.statements[0];
  const refusal = ts.isReturnStatement(branch) && branch.expression;
  if (
    !refusal ||
    !ts.isCallExpression(refusal) ||
    !ts.isPropertyAccessExpression(refusal.expression) ||
    !is(refusal.expression.expression, ctx) ||
    refusal.expression.name.text !== 'json' ||
    refusal.arguments.length !== 2
  )
    return false;
  const [body, status] = refusal.arguments;
  return (
    ts.isNumericLiteral(status) &&
    +status.text === 401 &&
    ts.isObjectLiteralExpression(body) &&
    body.properties.every(
      (p) =>
        ts.isPropertyAssignment(p) &&
        !ts.isComputedPropertyName(p.name) &&
        ts.isStringLiteralLike(p.initializer)
    )
  );
}
export function middleware(checker, call) {
  const [path, handler] = call.arguments;
  if (call.arguments.length !== 2 || !ts.isStringLiteralLike(path) || !path.text) return false;
  return ts.isCallExpression(handler) ? options(checker, handler) : callback(checker, handler);
}
export function conditionalMiddleware(checker, statement, router) {
  function branch(s) {
    if (ts.isBlock(s)) return s.statements.every(branch);
    if (!ts.isExpressionStatement(s) || !ts.isCallExpression(s.expression)) return false;
    const callee = s.expression.expression;
    return (
      ts.isPropertyAccessExpression(callee) &&
      callee.name.text === 'use' &&
      ts.isIdentifier(callee.expression) &&
      checker.getSymbolAtLocation(callee.expression) === router &&
      middleware(checker, s.expression)
    );
  }
  return (
    setting(checker, statement.expression) &&
    branch(statement.thenStatement) &&
    (!statement.elseStatement || branch(statement.elseStatement))
  );
}
