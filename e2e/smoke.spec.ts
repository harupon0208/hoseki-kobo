import { expect, test } from '@playwright/test';

test('ページが開き、カードの枚数が出る', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page).toHaveTitle('宝石工房');
  await expect(page.getByRole('heading', { name: '宝石工房' })).toBeVisible();
  await expect(page.getByTestId('counts')).toHaveText('ジュエリーカード 90枚・特別注文 10枚');
  expect(errors).toEqual([]);
});
