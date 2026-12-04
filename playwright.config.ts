import { defineConfig, devices } from '@playwright/test';

// 画面を実際に操作するテスト（e2e/）。ブラウザは PC に入っている Microsoft Edge を使う（ダウンロード不要）。
// 実行: npm run e2e
const PORT = 5175;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/hoseki-kobo/`,
    channel: 'msedge',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Edge'], viewport: { width: 1280, height: 900 } } },
    {
      name: 'mobile',
      use: { channel: 'msedge', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    },
  ],
  webServer: [
    {
      command: `npx vite --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}/hoseki-kobo/`,
      reuseExistingServer: true,
    },
    // 中継サーバー（relay/）を自分のPCで動かす。オンライン対戦のテスト（online-relay.spec.ts）で使う
    {
      command: 'npm --prefix relay run dev',
      url: 'http://127.0.0.1:8788/health',
      reuseExistingServer: true,
      timeout: 90_000,
    },
  ],
});
