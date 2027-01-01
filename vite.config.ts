import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify((process.env.GITHUB_SHA ?? 'local').slice(0, 7)) },
  plugins: [react(), tailwind(), VitePWA({
    registerType: 'prompt',
    includeAssets: ['icon.svg', 'icon-180.png'],
    workbox: { skipWaiting: true, clientsClaim: true, globPatterns: ['**/*.{js,css,html,woff2,svg,png,mp3,json}'], globIgnores: ['**/node_modules/**'], maximumFileSizeToCacheInBytes: 6e6, navigateFallbackDenylist: [/^\/api\//] },
    manifest: {
      name: 'Pianora', short_name: 'Pianora', description: 'Học piano từ nốt đầu tiên', lang: 'vi', display: 'standalone', start_url: './', scope: './',
      background_color: '#F6F2E9', theme_color: '#1D201F',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    },
  })],
  server: { proxy: { '/api': 'http://localhost:8787' } },
  build: { chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.{ts,tsx}'], environment: 'node' },
})
