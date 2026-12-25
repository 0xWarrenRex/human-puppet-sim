import { defineConfig } from 'vite';
import { realpathSync } from 'node:fs';

export default defineConfig({
  root: realpathSync(process.cwd()),
  base: './',
  server: { host: true },
});
