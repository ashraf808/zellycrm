import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname, plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2023', assetsInlineLimit: 0, sourcemap: false, reportCompressedSize: false, modulePreload: { polyfill: false } },
  // npm start serves the finished files. This server is only for working on the screens: it hands every call on to the API.
  server: { port: 5173, strictPort: true, proxy: Object.fromEntries(['/v1', '/sign-in', '/sign-out', '/signed-out'].map((p) => [p, { target: process.env.CRM_ADDRESS ?? 'http://localhost:4180', changeOrigin: false }])) },
});
