import { writeFileSync } from 'node:fs';
export function routeInventory() {
  let routes;
  return {
    name: 'harness-public-routes',
    hooks: {
      'astro:routes:resolved'({ routes: resolved }) {
        routes = resolved.map(({ pattern, entrypoint, isPrerendered, origin }) => ({
          pattern,
          entrypoint,
          isPrerendered,
          origin
        }));
      },
      'astro:build:done'({ dir, pages }) {
        writeFileSync(
          new URL('.harness-routes.json', dir),
          JSON.stringify({
            routes,
            pages: pages.map((p) => p.pathname).sort(),
            edition: process.env.CATALOG_EDITION
          }) + '\n'
        );
      }
    }
  };
}
