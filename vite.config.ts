import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    emptyOutDir: true,
    rollupOptions: { input: { index: 'index.html', atlas: 'atlas.html', kit: 'kit.html' } }
  }
});
