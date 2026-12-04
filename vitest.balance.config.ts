import { defineConfig } from 'vitest/config';

// カードの強さの集計（npm run balance）。ふだんのテストとは分ける
export default defineConfig({
  test: { include: ['scripts/balance.test.ts'], testTimeout: 600_000 },
});
