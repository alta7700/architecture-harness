import { readCatalog } from '../client/build';
import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ site }) => {
  const { products } = await readCatalog();
  const links = ['/', ...products.map(p => '/products/' + encodeURIComponent(p.slug) + '/')];
  return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    links.map(path => '<url><loc>' + new URL(path, site).href + '</loc></url>').join('') + '</urlset>', { headers: { 'Content-Type': 'application/xml' } });
};
