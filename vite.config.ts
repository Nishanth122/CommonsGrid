import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.svg', 'icons/icon-512.svg', 'ping.json'],
      manifest: {
        name: 'CommonsGrid — Library of Things & Emergency Grid',
        short_name: 'CommonsGrid',
        description:
          'Neighborhood Library of Things in Normal Mode and Offline-First Reverse-Amazon Emergency Grid in Crisis Mode.',
        theme_color: '#0f172a',
        background_color: '#09090b',
        display: 'standalone',
        orientation: 'any',
        scope: '/',
        start_url: '/',
        categories: ['utilities', 'lifestyle', 'social'],
        icons: [
          {
            src: '/icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
          {
            src: '/icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          leaflet: ['leaflet'],
          capacitor: [
            '@capacitor/core',
            '@capacitor/camera',
            '@capacitor/geolocation',
            '@capacitor/local-notifications',
            '@capacitor-community/bluetooth-le',
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
