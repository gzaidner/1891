import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const root = resolve(import.meta.dirname, 'web');
export default defineConfig({
  root: 'web',
  base: './',
  plugins: [react()],
  // a new value on every build: the pages in web/public/pages load as page.html?v=<build>, so no browser keeps an old copy
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  build: {
    outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000,
    // three pages: the דוחות כ"א app (index.html), the שבצק and the משמרות
    rollupOptions: { input: { main: resolve(root, 'index.html'), shavtzak: resolve(root, 'shavtzak.html'), shifts: resolve(root, 'shifts.html'), admin: resolve(root, 'admin.html'), my: resolve(root, 'my.html'), m1: resolve(root, 'm1.html') } },
  },
});
