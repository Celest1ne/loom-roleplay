import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(root, 'shared'),
      '@': path.resolve(root, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome122',
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      // Editors that save through sibling temp directories can otherwise
      // crash chokidar with EBUSY on Windows.
      ignored: ['**/.*.tmpdir/**', '**/*.tmp', '**/dist/**', '**/docs/ui/**'],
    },
  },
});
