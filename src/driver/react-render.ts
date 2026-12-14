import ts from 'typescript';

const scalar = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike |
  ts.TypeFlags.BigIntLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Never;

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

// These statements do not introduce a second component-level control-flow path.
// The bodies of event handlers, effects and callbacks are separate return scopes.
function setupStatement(statement: ts.Statement): boolean {
  if (ts.isBlock(statement)) return statement.statements.every(setupStatement);
  if (ts.isIfStatement(statement))
    return setupStatement(statement.thenStatement) && (!statement.elseStatement || setupStatement(statement.elseStatement));
  return ts.isVariableStatement(statement) || ts.isFunctionDeclaration(statement) ||
    ts.isExpressionStatement(statement) || ts.isEmptyStatement(statement) ||
    ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement);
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
    if (setupStatement(statement)) continue;
    if (!ts.isIfStatement(statement) || statement.elseStatement) return false;
    const early = directReturn(statement.thenStatement);
    if (!early) return false;
    const condition = constantCondition(checker.getTypeAtLocation(statement.expression), checker);
    if (condition === false) continue;
    const terminal = condition === true;
    if (early.expression) render(early.expression, !terminal);
    if (terminal) return true;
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
