import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

// `import.meta.dirname` rather than `__dirname`: Vite's native config loader
// (soon the default) cannot evaluate the CommonJS global.
const projectRoot = import.meta.dirname;

/**
 * `base` must match where the app is served from.
 *   • GitHub project page  → "/Battleship/"  (set VITE_BASE_PATH in the workflow)
 *   • custom domain / root → "/"
 * Getting this wrong is the classic "blank page on GitHub Pages" bug, so it is
 * a build-time variable rather than a hardcoded string.
 */
export default defineConfig(({ mode }) => ({
  base: process.env.VITE_BASE_PATH ?? '/',

  resolve: {
    alias: {
      '@': path.resolve(projectRoot, './src'),
    },
  },

  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Battleship 2.0',
        short_name: 'Battleship',
        description:
          'Taktisches Schiffe-Versenken mit Energie, Fähigkeiten und Wetter.',
        theme_color: '#060b14',
        background_color: '#060b14',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Firestore traffic must never be served from the cache — a stale game
        // state would silently desync a live match.
        navigateFallbackDenylist: [/^\/__/, /firestore/],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
      devOptions: { enabled: false },
    }),
  ],

  build: {
    // Hidden sourcemaps in production: the bundle is public anyway, and they
    // make real user bug reports actionable without advertising themselves.
    sourcemap: mode === 'production' ? 'hidden' : true,
    rollupOptions: {
      output: {
        // Rolldown (Vite 8) takes the function form, not the object map.
        manualChunks(id: string) {
          // Firebase is heavy and only pulled in once a player goes online.
          if (id.includes('firebase')) return 'firebase';
          if (id.includes('framer-motion') || id.includes('node_modules/motion')) {
            return 'motion';
          }
          return undefined;
        },
      },
    },
  },

  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}));
