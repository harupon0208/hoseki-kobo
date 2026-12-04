import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/hoseki-kobo/',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
    // CPU 同士で何十ゲームも回すテストがあるので、遅い CI でも切れないよう長めに
    testTimeout: 30_000,
  },
});
