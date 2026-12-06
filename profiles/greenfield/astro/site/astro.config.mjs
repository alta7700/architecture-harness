import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://catalog.example',
  output: 'static',
  build: { format: 'directory' }
});
