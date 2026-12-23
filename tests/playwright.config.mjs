import { defineConfig, devices } from '@playwright/test';
// iPhone = Apple's browser engine, the one the App Store app uses. Android and laptop = Chrome's engine.
export default defineConfig({
  testDir: '.', testMatch: '*.spec.mjs', workers: 1, timeout: 45000, retries: process.env.CI ? 1 : 0,
  expect: { timeout: 12000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:5000', screenshot: 'only-on-failure', trace: 'retain-on-failure', serviceWorkers: 'block' },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'laptop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
  ],
  webServer: { command: 'python3 -m http.server 5000 --bind 127.0.0.1 --directory ../mobile/www', url: 'http://127.0.0.1:5000/index.html', reuseExistingServer: true },
});
