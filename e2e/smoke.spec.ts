import { expect, test } from '@playwright/test';

test('ページが開き、開始画面が出る', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page).toHaveTitle('宝石工房');
  await expect(page.getByRole('heading', { name: '宝石工房' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'はじめる' })).toBeEnabled();
  await expect(page.locator('.start-gems svg.gem')).toHaveCount(6);
  expect(errors).toEqual([]);
});
