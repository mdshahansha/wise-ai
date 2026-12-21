import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'FlatMate',
        short_name: 'FlatMate',
        description: 'Shared Living, Simplified.',
        theme_color: '#C8102E',
        background_color: '#FBF6EA',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      workbox: {
        // App shell only. Financial API responses are never cached by the service worker.
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        globIgnores: ['push-sw.js'],
        navigateFallbackDenylist: [/^\/api\//, /^\/ws/],
        runtimeCaching: [],
        // Device alerts: the push and tap handlers.
        importScripts: ['/push-sw.js'],
      },
    }),
  ],
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  test: { environment: 'jsdom' },
});
