import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const root = resolve(import.meta.dirname, 'web');
export default defineConfig({
  root: 'web',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000,
    // three pages: the דוחות כ"א app (index.html), the שבצק and the משמרות
    rollupOptions: { input: { main: resolve(root, 'index.html'), shavtzak: resolve(root, 'shavtzak.html'), shifts: resolve(root, 'shifts.html'), admin: resolve(root, 'admin.html') } },
  },
});
