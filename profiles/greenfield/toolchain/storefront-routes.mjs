import ts from 'typescript';
import { fragments } from './storefront-source.mjs';

export function staticRoutes(site, files) {
  const gaps = [];
  const prefix = site.root + '/src/pages/';
  const actual = Object.keys(files)
    .filter((p) => p.startsWith(prefix))
    .sort();
  const expected = [...site.pages].sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    gaps.push({
      location: prefix,
      reason: 'Public source route inventory differs: ' + JSON.stringify(actual)
    });
  const config = ts.createSourceFile(
    site.config,
    files[site.config] ?? '',
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS
  );
  const integrations = new Set(
    config.statements.flatMap((s) => {
      if (!ts.isImportDeclaration(s)) return [];
      if (s.moduleSpecifier.text === '@astrojs/react' && s.importClause?.name)
        return [s.importClause.name.text];
      if (s.moduleSpecifier.text === './route-inventory.mjs')
        return (s.importClause?.namedBindings?.elements ?? [])
          .filter((e) => (e.propertyName ?? e.name).text === 'routeInventory')
          .map((e) => e.name.text);
      return [];
    })
  );
  const known = config.statements.every(
    (s) =>
      (ts.isImportDeclaration(s) &&
        ['astro/config', './route-inventory.mjs', '@astrojs/react'].includes(s.moduleSpecifier.text)) ||
      (ts.isExportAssignment(s) &&
        ts.isCallExpression(s.expression) &&
        s.expression.expression.getText(config) === 'defineConfig' &&
        s.expression.arguments.length === 1 &&
        ts.isObjectLiteralExpression(s.expression.arguments[0]) &&
        s.expression.arguments[0].properties.every(
          (p) =>
            ts.isPropertyAssignment(p) &&
            ((p.name.getText(config) === 'output' && p.initializer.text === 'static') ||
              (p.name.getText(config) === 'integrations' &&
                ts.isArrayLiteralExpression(p.initializer) &&
                p.initializer.elements.every(
                  (e) =>
                    ts.isCallExpression(e) &&
                    integrations.has(e.expression.getText(config)) &&
                    !e.arguments.length
                )) ||
              (p.name.getText(config) === 'site' && ts.isStringLiteral(p.initializer)) ||
              (p.name.getText(config) === 'build' &&
                ts.isObjectLiteralExpression(p.initializer) &&
                p.initializer.properties.every(
                  (v) =>
                    ts.isPropertyAssignment(v) &&
                    v.name.getText(config) === 'format' &&
                    v.initializer.text === 'directory'
                )))
        ))
  );
  if (!known || !config.statements.some(ts.isExportAssignment))
    gaps.push({ location: site.config, reason: 'Unsupported project-wide rendering configuration' });
  for (const file of actual) {
    for (const slice of fragments(file, files[file], gaps)) {
      const sf = ts.createSourceFile(file + '.ts', slice.text, ts.ScriptTarget.Latest, true);
      for (const stmt of sf.statements)
        if (
          ts.isVariableStatement(stmt) &&
          stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
        )
          for (const decl of stmt.declarationList.declarations)
            if (decl.name.getText(sf) === 'prerender' && decl.initializer?.kind !== ts.SyntaxKind.TrueKeyword)
              gaps.push({ location: file, reason: 'On-demand or unproved per-route rendering' });
      for (const stmt of sf.statements)
        if (
          ts.isExportDeclaration(stmt) &&
          stmt.exportClause?.elements?.some((e) => e.name.text === 'prerender')
        )
          gaps.push({ location: file, reason: 'Unresolved per-route rendering re-export' });
    }
  }
  return { routes: actual, gaps };
}
