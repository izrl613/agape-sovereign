import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: 'src/renderer',
  base: '/',
  build: {
    outDir: 'dist/renderer',
    emptyDir: true,
    sourcemap: true,
    manifest: false,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  resolve: {
    alias: {
      '@': './src',
    },
  },
});