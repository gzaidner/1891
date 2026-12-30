import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const root = resolve(import.meta.dirname, 'web');
const BUILD = Date.now().toString(36);
// version.json carries this build's id; the stand-alone pages compare it with their own and reload when newer (src/fresh.js)
const versionFile = { name: 'version-json', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ v: BUILD }) }); } };
export default defineConfig({
  root: 'web',
  base: './',
  plugins: [react(), versionFile],
  // a new value on every build: the pages in web/public/pages load as page.html?v=<build>, so no browser keeps an old copy
  define: { __BUILD__: JSON.stringify(BUILD) },
  build: {
    outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000,
    // three pages: the דוחות כ"א app (index.html), the שבצק and the משמרות
    rollupOptions: { input: { main: resolve(root, 'index.html'), shavtzak: resolve(root, 'shavtzak.html'), shifts: resolve(root, 'shifts.html'), admin: resolve(root, 'admin.html'), my: resolve(root, 'my.html'), m1: resolve(root, 'm1.html'), szm1: resolve(root, 'shavtzak-m1.html') } },
  },
});
