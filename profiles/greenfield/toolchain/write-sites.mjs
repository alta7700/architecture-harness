import { createHash } from 'node:crypto';
import path from 'node:path';
import ts from 'typescript';
import { argumentValues, httpQuery } from './http-values.mjs';
import { sqlEffects } from './sql-effects.mjs';

import { programFor, virtual } from './typescript-project.mjs';

function constants(expression, checker, active = new Set()) {
  if (!expression || active.has(expression) || active.size > 24) return [];
  const next = new Set(active).add(expression);
  if (ts.isStringLiteralLike(expression)) return [expression.text];
  if (ts.isParenthesizedExpression(expression)) return constants(expression.expression, checker, next);
  if (ts.isIdentifier(expression)) {
    const d = checker.getSymbolAtLocation(expression)?.valueDeclaration;
    if (d && ts.isVariableDeclaration(d) && d.parent.flags & ts.NodeFlags.Const)
      return constants(d.initializer, checker, next);
  }
  if (ts.isConditionalExpression(expression)) {
    const left = constants(expression.whenTrue, checker, next),
      right = constants(expression.whenFalse, checker, next);
    if (left.length && right.length) return [...new Set([...left, ...right])];
  }
  return [];
}

function hasHandle(checker, node) {
  const t = checker.getTypeAtLocation(node);
  return Boolean(checker.getPropertyOfType(t, 'query'));
}

function carriesHandle(checker, node) {
  const {values, ambiguous} = argumentValues(checker, node);
  if (ambiguous) return true;
  const pending = Array.from(values, (value) => checker.getTypeAtLocation(value));
  const seen = new Set();
  while (pending.length) {
    const type = pending.pop();
    if (seen.has(type)) continue;
    seen.add(type);
    const query = checker.getPropertyOfType(type, 'query');
    if (query && !httpQuery(checker, query)) return true;
    if (type.isUnionOrIntersection()) pending.push(...type.types);
    if (!(type.flags & ts.TypeFlags.Object)) continue;
    for (const prop of checker.getPropertiesOfType(type)) {
      if (prop.valueDeclaration) pending.push(checker.getTypeOfSymbolAtLocation(prop, prop.valueDeclaration));
    }
    for (const index of checker.getIndexInfosOfType(type)) pending.push(index.type);
  }
  return false;
}
function bodyOf(checker, node) {
  const signature = checker.getResolvedSignature(node);
  return signature?.declaration?.body;
}

// A forwarding implementation belongs in the adopted inventory with its exact
// bytes. Unknown callers cannot inherit another owner's reviewed capability.
export async function inspectWriteSites(files, binding) {
  const program = programFor(files, { arrayElements: true }),
    checker = program.getTypeChecker();
  const sites = [],
    gaps = [],
    writes = [],
    covered = [];
  if (!Array.isArray(binding.requiredPaths) || !binding.requiredPaths.length)
    gaps.push({ location: 'binding', reason: 'Missing inventory of production database capabilities' });
  for (const required of binding.requiredPaths ?? [])
    if (!Object.hasOwn(files, required))
      gaps.push({ location: required, reason: 'Missing production database capability' });
  for (const [owner, root] of Object.entries(binding.contexts))
    if (!Object.keys(files).some((file) => file.startsWith(root + '/')))
      gaps.push({ location: root, reason: 'Missing production context ' + owner });
  for (const [file, text] of Object.entries(files)) {
    const source = program.getSourceFile(virtual + file);
    const owners = Object.entries(binding.contexts).filter(([, root]) => file.startsWith(root + '/'));
    const actor = owners.length === 1 ? owners[0][0] : null;
    const digest = createHash('sha256').update(text).digest('hex');
    const transport = Object.hasOwn(binding.transports, file) && binding.transports[file] === digest;
    const statements = [];
    function at(node) {
      return file + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
    }
    function gap(node, reason) {
      gaps.push({ actor, location: at(node), reason });
    }
    if (!source || program.getSyntacticDiagnostics(source).length) {
      gaps.push({ actor, location: file, reason: 'Unreadable production TypeScript' });
      continue;
    }
    covered.push(file);
    if (Object.hasOwn(binding.transports, file) && !transport)
      gap(source, 'Reviewed database capability transport has changed');
    function visit(node) {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const name = node.moduleSpecifier.text;
        if (!name.startsWith('.') && !binding.externals.includes(name))
          gap(node, 'Unclassified dependency: ' + name);
        if (name.startsWith('.')) {
          const local = path.posix.normalize(path.posix.join(path.posix.dirname(file), name));
          const resolved = [
            local,
            local + '.ts',
            local + '.tsx',
            local + '/index.ts',
            local + '/index.tsx'
          ].some((p) => Object.hasOwn(files, p));
          if (!resolved && !(local.endsWith('.css') && binding.assets?.includes(local)))
            gap(node, 'Unresolved local dependency: ' + name);
        }
      }
      if (ts.isBindingElement(node) && (node.propertyName ?? node.name).getText(source) === 'query')
        gap(node, 'Unclassified extracted query capability');
      if (
        ts.isElementAccessExpression(node) &&
        (hasHandle(checker, node.expression) || constants(node.argumentExpression, checker).includes('query'))
      )
        gap(node, 'Computed database access');
      if (ts.isPropertyAccessExpression(node) && node.name.text === 'query') {
        const call = node.parent;
        if (!ts.isCallExpression(call) || call.expression !== node) gap(node, 'Unclassified query reference');
        else {
          const values = constants(call.arguments[0], checker);
          if (values.length) {
            if (!hasHandle(checker, node.expression) && !transport) gap(node, 'Unresolved query receiver');
            statements.push({ location: at(node), values });
          } else if (!transport) gap(node, 'Unbounded SQL at query call');
        }
      }
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        if (
          callee.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(callee) && ['require', 'eval', 'Function'].includes(callee.text))
        )
          gap(node, 'Unclassified dynamic execution or dependency');
        if (!transport && !bodyOf(checker, node) && node.arguments.some((arg) => carriesHandle(checker, arg)))
          gap(node, 'Database handle passed to an unresolved implementation');
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    for (const statement of statements) {
      for (const sql of statement.values) {
        const parsed = await sqlEffects(sql);
        const witness = { actor, location: statement.location };
        sites.push({ ...witness, sql, effects: parsed.effects, reads: parsed.reads });
        writes.push(...parsed.effects.map((effect) => ({ ...effect, ...witness })));
        gaps.push(...parsed.gaps.map((reason) => ({ ...witness, reason })));
      }
    }
  }
  for (const file of Object.keys(binding.transports))
    if (!Object.hasOwn(files, file))
      gaps.push({ location: file, reason: 'Missing reviewed database capability transport' });
  return { covered, sites, writes, gaps };
}
