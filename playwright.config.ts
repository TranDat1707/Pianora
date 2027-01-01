import { defineConfig, devices } from '@playwright/test'
const launchOptions = { ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream'] }
export default defineConfig({
  testDir: 'e2e', fullyParallel: true, workers: 4, timeout: 60000, reporter: 'list', retries: 0,
  use: { baseURL: 'http://localhost:4173/', locale: 'vi-VN', launchOptions },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], launchOptions } }, { name: 'phone', use: { ...devices['Pixel 7'], launchOptions }, grep: /@phone/ }],
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: true },
})
