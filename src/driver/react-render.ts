import ts from 'typescript';

const scalar = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike |
  ts.TypeFlags.BigIntLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void;

export function scalarRender(type: ts.Type): boolean {
  return type.isUnion() ? type.types.every(scalarRender) : Boolean(type.flags & scalar);
}

function constantCondition(type: ts.Type, checker: ts.TypeChecker): boolean | undefined {
  if (type.flags & ts.TypeFlags.BooleanLiteral) return checker.typeToString(type) === 'true';
  if (type.isStringLiteral() || type.isNumberLiteral()) return Boolean(type.value);
  if (type.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) return false;
  return undefined;
}

function directReturn(statement: ts.Statement): ts.ReturnStatement | undefined {
  if (ts.isReturnStatement(statement)) return statement;
  if (ts.isBlock(statement) && statement.statements.length === 1 && ts.isReturnStatement(statement.statements[0]))
    return statement.statements[0];
}

// Setup may use loops, switches, try/finally or nested blocks. Only control
// flow in the current render scope can prevent its final return from running.
function mayInterruptSetup(node: ts.Node, checker: ts.TypeChecker): boolean {
  if (ts.isFunctionLike(node)) return false;
  if (ts.isReturnStatement(node) || ts.isThrowStatement(node)) return true;
  if (ts.isForStatement(node) || ts.isDoStatement(node) || ts.isWhileStatement(node)) {
    const condition = ts.isForStatement(node) ? node.condition : node.expression;
    if (!condition || constantCondition(checker.getTypeAtLocation(condition), checker) === true)
      return true;
  }
  if ((ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      (checker.getTypeAtLocation(node).flags & ts.TypeFlags.Never))
    return true;
  return ts.forEachChild(node, child => mayInterruptSetup(child, checker) || undefined) === true;
}

export function visitReturns(
  body: ts.ConciseBody,
  checker: ts.TypeChecker,
  render: (expression: ts.Expression, conditional: boolean) => void
): boolean {
  if (!ts.isBlock(body)) {
    render(body, false);
    return true;
  }
  for (const statement of body.statements) {
    if (ts.isReturnStatement(statement)) {
      if (statement.expression) render(statement.expression, false);
      return true;
    }
    if (ts.isIfStatement(statement) && !statement.elseStatement) {
      const early = directReturn(statement.thenStatement);
      if (early) {
        const condition = constantCondition(checker.getTypeAtLocation(statement.expression), checker);
        if (condition === false) continue;
        if (early.expression) render(early.expression, condition !== true);
        if (condition === true) return true;
        continue;
      }
    }
    if (mayInterruptSetup(statement, checker)) return false;
  }
  return true;
}

export function arrayMapCallback(call: ts.CallExpression, checker: ts.TypeChecker, program: ts.Program) {
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'map') return;
  const signature = checker.getResolvedSignature(call)?.getDeclaration();
  if (!signature || !program.isSourceFileDefaultLibrary(signature.getSourceFile())) return;
  const owner = signature.parent;
  if (!ts.isInterfaceDeclaration(owner) || !['Array', 'ReadonlyArray'].includes(owner.name.text)) return;
  const callback = call.arguments[0];
  if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) return callback;
}
