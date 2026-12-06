import { defineConfig } from 'vite';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const copyApplicationAssets = () => ({
  name: 'copy-sjec-assets',
  closeBundle() {
    for (const directory of ['vendor', 'data', 'js']) {
      const source = resolve(directory);
      if (existsSync(source)) {
        mkdirSync(resolve('dist'), { recursive: true });
        cpSync(source, resolve('dist', directory), { recursive: true });
      }
    }
  }
});

export default defineConfig({
  root: '.',
  publicDir: false,
  plugins: [copyApplicationAssets()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: false
  }
});
