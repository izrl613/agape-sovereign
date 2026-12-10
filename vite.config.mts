import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Optional Tailwind CSS Vite plugin – load if installed
let tailwindcss: any = null;
try {
  tailwindcss = require('@tailwindcss/vite');
} catch {
  // Plugin not installed; continue without Tailwind Vite integration
}

export default defineConfig(() => {
  let dyadPlugin: any = { name: 'dyad-noop' };
  try {
    const tagger = require('@dyad-sh/react-vite-component-tagger');
    if (typeof tagger === 'function') dyadPlugin = tagger();
    else if (typeof tagger.default === 'function') dyadPlugin = tagger.default();
  } catch {
    // optional dev plugin
  }

  return {
    plugins: [dyadPlugin, react(), ...(tailwindcss ? [tailwindcss()] : [])],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      proxy: {
        '/api/mcp': {
          target: 'http://127.0.0.1:3001',
          changeOrigin: true,
          ws: true,
        },
        // Passkey / WebAuthn Cloud Function (firebase emulators:start --only functions)
        '/api/auth': {
          target: 'http://127.0.0.1:5001',
          changeOrigin: true,
          // Gen2 emulator path: /PROJECT/REGION/authApi/...
          rewrite: (p: string) => {
            const project = process.env.GCLOUD_PROJECT || 'agape-sovereign';
            const region = process.env.FUNCTION_REGION || 'us-central1';
            return `/${project}/${region}/authApi${p}`;
          },
        },
        // App / Cloud Run API (local server.ts or App Hosting emulator)
        '/api': {
          target: process.env.VITE_API_PROXY || 'http://127.0.0.1:5000',
          changeOrigin: true,
        },
      },
    },
  };
});
