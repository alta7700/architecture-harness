import ts from 'typescript';

// In the virtual program distinct external aliases can resolve to the same
// unknown symbol. Always inspect the local import declaration first.
export function namedImport(checker, node, source, name) {
  if (!ts.isIdentifier(node)) return false;
  const declarations = checker.getSymbolAtLocation(node)?.declarations;
  if (declarations?.length !== 1) return false;
  const d = declarations[0];
  return (
    ts.isImportSpecifier(d) &&
    !d.isTypeOnly &&
    !d.parent.parent.isTypeOnly &&
    (d.propertyName ?? d.name).text === name &&
    d.parent.parent.parent.moduleSpecifier.text === source
  );
}

export function constant(checker, id) {
  if (!ts.isIdentifier(id)) return;
  const d = checker.getSymbolAtLocation(id)?.valueDeclaration;
  if (d && ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) && d.parent.flags & ts.NodeFlags.Const)
    return d.initializer;
}

function safeReferences(checker, id, valid) {
  const symbol = checker.getSymbolAtLocation(id);
  if (!symbol) return false;
  function invalid(n) {
    if (ts.isIdentifier(n) && n !== id && n !== symbol.valueDeclaration?.name && n.text === id.text) {
      const owner = ts.isShorthandPropertyAssignment(n.parent)
        ? checker.getShorthandAssignmentValueSymbol(n.parent)
        : checker.getSymbolAtLocation(n);
      if (owner === symbol && !valid(n)) return true;
    }
    return ts.forEachChild(n, invalid);
  }
  return !invalid(id.getSourceFile());
}

export function directImport(checker, id, source, name) {
  return (
    namedImport(checker, id, source, name) &&
    safeReferences(
      checker,
      id,
      (n) => ts.isImportSpecifier(n.parent) || (ts.isCallExpression(n.parent) && n.parent.expression === n)
    )
  );
}
const literal = (n) =>
  ts.isStringLiteralLike(n) ||
  ts.isNumericLiteral(n) ||
  [ts.SyntaxKind.NullKeyword, ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(n.kind);
function fromSearch(checker, n) {
  if (
    !ts.isPropertyAccessExpression(n.expression) ||
    n.expression.name.text !== 'get' ||
    n.arguments.length !== 1 ||
    !ts.isStringLiteralLike(n.arguments[0])
  )
    return false;
  const params = n.expression.expression;
  if (!ts.isIdentifier(params)) return false;
  const e = checker.getSymbolAtLocation(params)?.valueDeclaration;
  if (
    !e ||
    !ts.isBindingElement(e) ||
    e.initializer ||
    e.dotDotDotToken ||
    !ts.isArrayBindingPattern(e.parent) ||
    e.parent.elements[0] !== e
  )
    return false;
  const decl = e.parent.parent;
  if (!ts.isVariableDeclaration(decl) || !(decl.parent.flags & ts.NodeFlags.Const)) return false;
  const init = decl.initializer;
  return (
    !!init &&
    ts.isCallExpression(init) &&
    !init.arguments.length &&
    directImport(checker, init.expression, 'react-router-dom', 'useSearchParams') &&
    safeReferences(checker, params, (r) => {
      const p = r.parent;
      return (
        (ts.isPropertyAccessExpression(p) &&
          p.name.text === 'get' &&
          ts.isCallExpression(p.parent) &&
          p.parent.expression === p) ||
        (ts.isNewExpression(p) &&
          ts.isIdentifier(p.expression) &&
          p.expression.text === 'URLSearchParams' &&
          !checker.getSymbolAtLocation(p.expression) &&
          p.arguments?.length === 1) ||
        (ts.isArrayLiteralExpression(p) &&
          ts.isCallExpression(p.parent) &&
          directImport(checker, p.parent.expression, 'react', 'useEffect') &&
          p.parent.arguments[1] === p)
      );
    })
  );
}

function scalar(checker, n, depth = 0) {
  if (depth > 20) return false;
  if (literal(n)) return true;
  if (ts.isIdentifier(n)) {
    if (n.text === 'undefined' && !checker.getSymbolAtLocation(n)?.declarations?.length) return true;
    const init = constant(checker, n);
    return !!init && scalar(checker, init, depth + 1);
  }
  if (
    ts.isBinaryExpression(n) &&
    [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(n.operatorToken.kind)
  )
    return scalar(checker, n.left, depth + 1) && scalar(checker, n.right, depth + 1);
  if (!ts.isCallExpression(n)) return false;
  if (
    ts.isIdentifier(n.expression) &&
    n.expression.text === 'Number' &&
    !checker.getSymbolAtLocation(n.expression)
  )
    return n.arguments.length === 1 && scalar(checker, n.arguments[0], depth + 1);
  return fromSearch(checker, n);
}
function schemaObject(checker, node) {
  const field = node.parent,
    request = field.parent.parent,
    config = request.parent,
    call = config.parent;
  if (
    !ts.isPropertyAssignment(request) ||
    request.name.getText() !== 'request' ||
    !ts.isObjectLiteralExpression(config) ||
    !ts.isCallExpression(call) ||
    call.arguments[0] !== config ||
    !directImport(checker, call.expression, '@hono/zod-openapi', 'createRoute')
  )
    return false;
  const method = node.expression;
  if (
    !ts.isPropertyAccessExpression(method) ||
    method.name.text !== 'object' ||
    !namedImport(checker, method.expression, '@hono/zod-openapi', 'z') ||
    node.arguments.length !== 1 ||
    !ts.isObjectLiteralExpression(node.arguments[0])
  )
    return false;
  const z = method.expression;
  if (
    !safeReferences(checker, z, (r) => {
      if (ts.isImportSpecifier(r.parent) || ts.isQualifiedName(r.parent)) return true;
      let v = r;
      while (ts.isPropertyAccessExpression(v.parent) && v.parent.expression === v) v = v.parent;
      return v !== r && ts.isCallExpression(v.parent) && v.parent.expression === v;
    })
  )
    return false;
  const allowed = new Set(['string', 'number', 'boolean', 'iso.date', 'coerce.number', 'coerce.string']);
  return node.arguments[0].properties.every((p) => {
    if (!ts.isPropertyAssignment(p) || ts.isComputedPropertyName(p.name)) return false;
    let v = p.initializer;
    while (
      ts.isCallExpression(v) &&
      ts.isPropertyAccessExpression(v.expression) &&
      v.arguments.length === 0
    ) {
      const { expression: base, name } = v.expression;
      if (ts.isIdentifier(base)) return base.text === z.text && allowed.has(name.text);
      if (ts.isPropertyAccessExpression(base) && ts.isIdentifier(base.expression))
        return base.expression.text === z.text && allowed.has(base.name.text + '.' + name.text);
      if (!['int', 'positive', 'optional'].includes(name.text)) return false;
      v = base;
    }
    return false;
  });
}

// Discharge only the suspicion introduced by this specific property.
// An annotation can erase the call signature of the value in its initializer.
export function httpQuery(checker, prop) {
  const d = prop.valueDeclaration;
  if (!d || !ts.isPropertyAssignment(d) || ts.isComputedPropertyName(d.name)) return false;
  // Do not infer immutability from const. An escape of the containing object
  // (including reflective mutation) invalidates its original initializer.
  let current = d.parent;
  while (
    ts.isObjectLiteralExpression(current) ||
    ts.isArrayLiteralExpression(current) ||
    ts.isPropertyAssignment(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isParenthesizedExpression(current)
  )
    current = current.parent;
  if (ts.isVariableDeclaration(current)) {
    if (!ts.isIdentifier(current.name) || !(current.parent.flags & ts.NodeFlags.Const)) return false;
    let uses = 0;
    if (
      !safeReferences(
        checker,
        current.name,
        (r) => ++uses === 1 && ts.isCallExpression(r.parent) && r.parent.arguments.includes(r)
      )
    )
      return false;
  }
  let v = d.initializer;
  if (ts.isCallExpression(v)) return schemaObject(checker, v);
  if (scalar(checker, v)) return true;
  if (ts.isIdentifier(v)) {
    if (!safeReferences(checker, v, () => false)) return false;
    v = constant(checker, v);
  }
  return (
    !!v &&
    ts.isObjectLiteralExpression(v) &&
    v.properties.every((p) => {
      if (ts.isShorthandPropertyAssignment(p)) {
        const decl = checker.getShorthandAssignmentValueSymbol(p)?.valueDeclaration;
        return (
          !!decl &&
          ts.isVariableDeclaration(decl) &&
          !!decl.initializer &&
          !!(decl.parent.flags & ts.NodeFlags.Const) &&
          scalar(checker, decl.initializer)
        );
      }
      return (
        ts.isPropertyAssignment(p) &&
        !ts.isComputedPropertyName(p.name) &&
        !['query', '__proto__'].includes(p.name.text) &&
        scalar(checker, p.initializer)
      );
    })
  );
}
// A const binding is stable, but an object it names can still change
// through a second use. Only reuse literal copies and request schemas.
function stableSibling(checker, declaration, use) {
  if (scalar(checker, declaration.initializer)) return true;
  return safeReferences(checker, declaration.name, (ref) => {
    if (ref === use) return true;
    const p = ref.parent;
    if (ts.isSpreadAssignment(p)) return true;
    if (!ts.isPropertyAssignment(p) || p.initializer !== ref || p.name.getText() !== 'request')
      return false;
    const call = p.parent.parent;
    return (
      ts.isCallExpression(call) &&
      call.arguments[0] === p.parent &&
      directImport(checker, call.expression, '@hono/zod-openapi', 'createRoute')
    );
  });
}

// Virtual TS types can drop array elements, narrowed values and spreads.
// Follow data expressions without treating a callback's body as its payload.
export function argumentValues(checker, root) {
  const values = new Set();
  const references = [],
    receivers = new Set();
  let uncertain = false,
    hasQuery = false;
  function collect(n) {
    if (!n || values.has(n)) return;
    values.add(n);
    if (ts.isIdentifier(n)) {
      const symbol = ts.isShorthandPropertyAssignment(n.parent)
        ? checker.getShorthandAssignmentValueSymbol(n.parent)
        : checker.getSymbolAtLocation(n);
      const d = symbol?.valueDeclaration;
      if (d && ts.isVariableDeclaration(d)) {
        const value = d.initializer;
        if (!value || !(d.parent.flags & ts.NodeFlags.Const)) uncertain = true;
        if (value) references.push(() => stableSibling(checker, d, n));
        collect(value);
      } else if (!(n.text === 'undefined' && !symbol?.declarations?.length)) uncertain = true;
      return;
    }
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
      const field = checker.getSymbolAtLocation(
        ts.isPropertyAccessExpression(n) ? n.name : n.argumentExpression
      )?.valueDeclaration;
      if (field && ts.isPropertyAssignment(field)) collect(field.initializer);
      else if (field && ts.isShorthandPropertyAssignment(field)) collect(field.name);
      else if (!ts.isElementAccessExpression(n)) uncertain = true;
      if (ts.isElementAccessExpression(n)) collect(n.expression);
      else receivers.add(n.expression);
    }
    if (ts.isArrayLiteralExpression(n)) n.elements.forEach(collect);
    if (ts.isObjectLiteralExpression(n))
      for (const p of n.properties) {
        if (p.name?.text === 'query') hasQuery = true;
        if (ts.isPropertyAssignment(p)) collect(p.initializer);
        else if (ts.isShorthandPropertyAssignment(p)) collect(p.name);
        else if (ts.isSpreadAssignment(p)) collect(p);
      }
    if (ts.isSpreadAssignment(n) || ts.isSpreadElement(n)) {
      const v = n.expression;
      const init = ts.isIdentifier(v) ? constant(checker, v) : v;
      if (!init || !(ts.isObjectLiteralExpression(init) || ts.isArrayLiteralExpression(init)))
        uncertain = true;
      collect(v);
    }
    if (
      ts.isParenthesizedExpression(n) ||
      ts.isAsExpression(n) ||
      ts.isTypeAssertionExpression(n) ||
      ts.isSatisfiesExpression(n) ||
      ts.isNonNullExpression(n)
    )
      collect(n.expression);
    if (
      ts.isBinaryExpression(n) &&
      [
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.QuestionQuestionToken,
        ts.SyntaxKind.AmpersandAmpersandToken,
        ts.SyntaxKind.CommaToken
      ].includes(n.operatorToken.kind)
    ) {
      collect(n.left);
      collect(n.right);
    }
    if (ts.isConditionalExpression(n)) {
      collect(n.whenTrue);
      collect(n.whenFalse);
    }
  }
  collect(root);
  // Only the HTTP exemption needs stable provenance across sibling fields.
  // Reading a property alone does not pass its entire receiver to the callee.
  if (hasQuery) receivers.forEach(collect);
  return { values, ambiguous: hasQuery && (uncertain || !references.every((check) => check())) };
}
