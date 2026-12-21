import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

/**
 * Browser preview of the mobile app (react-native-web). For looking at screens in Safari or Chrome
 * without a simulator; it is not the shipped app. /api is proxied to a FlatMate host so the session
 * cookie is same-origin. The host's cookie is `Secure`; over plain-http localhost Safari drops
 * Secure cookies, so the proxy removes that flag (preview only).
 */
const HOST = process.env.FLATMATE_PREVIEW_HOST ?? 'http://127.0.0.1:8796';
const shim = (f: string) => path.resolve(__dirname, 'shims', f);

/** Swap the SQLite store for the localStorage one, whatever relative path imports it. */
const localStoreShim = {
  name: 'flatmate-local-store-shim',
  enforce: 'pre' as const,
  async resolveId(this: { resolve: (s: string, i?: string, o?: object) => Promise<{ id: string } | null> }, source: string, importer?: string) {
    if (!/localStore$/.test(source) || importer?.includes('/web/shims/')) return null;
    const r = await this.resolve(source, importer, { skipSelf: true });
    return r && r.id.endsWith('/src/offline/localStore.ts') ? shim('localStore.ts') : null;
  },
};

export default defineConfig({
  root: __dirname,
  plugins: [localStoreShim, react()],
  define: { __DEV__: 'true', 'process.env.NODE_ENV': JSON.stringify('development'), global: 'globalThis' },
  resolve: {
    extensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'],
    alias: [
      { find: /^react-native$/, replacement: 'react-native-web' },
      { find: 'react-native-mmkv', replacement: shim('mmkv.ts') },
      { find: 'react-native-keychain', replacement: shim('keychain.ts') },
      { find: 'react-native-restart', replacement: shim('restart.ts') },
      { find: '@notifee/react-native', replacement: shim('notifee.ts') },
      { find: '@react-native-firebase/messaging', replacement: shim('messaging.ts') },
      { find: 'react-native-haptic-feedback', replacement: shim('haptics.ts') },
    ],
  },
  optimizeDeps: { esbuildOptions: { resolveExtensions: ['.web.js', '.js', '.ts', '.tsx'], loader: { '.js': 'jsx' } } },
  server: {
    host: '127.0.0.1',
    port: 8081,
    proxy: {
      '/api': {
        target: HOST,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyRes', (res) => {
            const c = res.headers['set-cookie'];
            if (c) res.headers['set-cookie'] = c.map((v) => v.replace(/;\s*Secure/i, ''));
          });
        },
      },
    },
  },
});
