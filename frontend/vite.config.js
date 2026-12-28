import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicSiteOrigin, siteMetadata } from './siteMetadata.js';

const frontendRoot = fileURLToPath(new URL('.', import.meta.url));
const srcRoot = path.resolve(frontendRoot, 'src');

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const root = loadEnv(mode, path.resolve(frontendRoot, '..'), ['PORT', 'TESTFORGE_BIND_HOST', 'TESTFORGE_PUBLIC_SITE_URL']);
  const backendPort = env.PORT || root.PORT || '3000';
  const host = root.TESTFORGE_BIND_HOST === '127.0.0.1' ? '127.0.0.1' : 'localhost';
  const previewBackend = process.env.TESTFORGE_E2E_BACKEND_URL || `http://${host}:${backendPort}`;

  return {
    plugins: [react(), siteMetadata(publicSiteOrigin(process.env.TESTFORGE_PUBLIC_SITE_URL || root.TESTFORGE_PUBLIC_SITE_URL))],
    resolve: {
      alias: {
        '@': srcRoot,
      },
    },
    server: {
      proxy: {
        '/api': {
          target: `http://${host}:${backendPort}`,
          changeOrigin: true,
        },
      },
    },
    // `vite preview` is the production-artifact topology used by the E2E gate.
    // Keeping the proxy here makes the built SPA use the same relative /api base
    // in local production-like runs as it does behind a reverse proxy in deploys.
    preview: {
      proxy: {
        '/api': { target: previewBackend, changeOrigin: true },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: [],
      css: true,
      pool: 'threads',
      maxWorkers: 1,
    },
    build: {
      manifest: true,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-query': ['@tanstack/react-query'],
            'vendor-router': ['react-router-dom'],
            'vendor-ui': ['zustand', 'react-hook-form', '@hookform/resolvers', 'zod', 'axios'],
          },
        },
      },
      chunkSizeWarningLimit: 1000,
    },
  };
});
