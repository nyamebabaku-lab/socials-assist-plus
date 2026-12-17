import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Web: live app → dist/, demo → dist/demo/ (VITE_DEMO=1).
const DEMO = !!process.env.VITE_DEMO;

export default defineConfig({
  base: './',
  define: { 'import.meta.env.VITE_DEMO': JSON.stringify(DEMO ? '1' : '') },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        id: DEMO ? 'socials-assist-plus-demo' : 'socials-assist-plus',
        name: DEMO ? 'Socials Assist Plus — Demo' : 'Socials Assist Plus',
        short_name: DEMO ? 'SA+ Demo' : 'Socials+',
        description: 'Plan, schedule and publish social media posts to every platform from one place',
        theme_color: '#0f766e',
        background_color: '#f8faf9',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: DEMO ? [] : ['demo/**'],
        navigateFallbackDenylist: DEMO ? [] : [/\/demo\//],
        runtimeCaching: [{ urlPattern: /supabase\.co\//, handler: 'NetworkOnly' }],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
      },
    }),
  ],
  build: { outDir: DEMO ? 'dist/demo' : 'dist', emptyOutDir: !DEMO, chunkSizeWarningLimit: 1500 },
});
