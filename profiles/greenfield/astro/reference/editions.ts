import { createHash } from 'node:crypto';

export interface Product {
  slug: string;
  title: string;
  author: string;
  category: string;
}
export interface CatalogEdition {
  edition: string;
  products: readonly Product[];
}

export function createEdition(products: Product[]): CatalogEdition {
  const ordered = products
    .map(({ slug, title, author, category }) => ({ slug, title, author, category }))
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  if (
    new Set(ordered.map((p) => p.slug)).size !== ordered.length ||
    ordered.some((p) => !/^[a-z0-9-]+$/.test(p.slug))
  )
    throw Error('A public edition requires unique URL-safe product slugs');
  const edition = createHash('sha256').update(JSON.stringify(ordered)).digest('hex');
  return { edition, products: Object.freeze(ordered.map((p) => Object.freeze(p))) };
}

export const editions = [
  createEdition([
    { slug: 'field-notes', title: 'Field Notes', author: 'June Park', category: 'nature' },
    { slug: 'stone-and-ink', title: 'Stone and Ink', author: 'Eden Cole', category: 'arts' }
  ]),
  createEdition([
    { slug: 'tidal-atlas', title: 'Tidal Atlas', author: 'Robin Hart', category: 'nature' },
    { slug: 'stone-and-ink', title: 'Stone and Ink', author: 'Eden Cole', category: 'arts' }
  ])
];

export function editionCatalog(available: readonly CatalogEdition[] = editions) {
  const byId = new Map(available.map((item) => [item.edition, item]));
  return {
    listProducts: (edition: string) => byId.get(edition),
    getProduct: (edition: string, slug: string) => {
      const current = byId.get(edition);
      return current && { edition, product: current.products.find((p) => p.slug === slug) };
    },
    listCategoryProducts: (edition: string, category: string) => {
      const current = byId.get(edition);
      return current && { edition, products: current.products.filter((p) => p.category === category) };
    }
  };
}
