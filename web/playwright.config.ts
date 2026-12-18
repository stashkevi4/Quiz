import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 45000,
  use: { baseURL: 'http://127.0.0.1:18087', channel: 'chrome', screenshot: 'only-on-failure' },
  webServer: {
    command: 'cd ../server && go run .',
    env: { HTTP_ADDR: '127.0.0.1:18087', DB_PATH: ':memory:' },
    url: 'http://127.0.0.1:18087',
    reuseExistingServer: false,
  },
})
