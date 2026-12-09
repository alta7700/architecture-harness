import { routeInventory } from './route-inventory.mjs';
import { defineConfig } from 'astro/config';

export default defineConfig({
  integrations: [routeInventory()],
  site: 'https://catalog.example',
  output: 'static',
  build: { format: 'directory' }
});
