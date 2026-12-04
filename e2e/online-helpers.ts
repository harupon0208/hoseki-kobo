import { type Page, expect } from '@playwright/test';
import { tab } from './helpers';

/** 自分の番なら、場に残っている宝石からちがう色を3つ（足りなければある分）とる */
export async function takeThree(p: Page) {
  await tab(p, '市場');
  const slots = p.locator('.slot:not(.gone):not([data-gem="opal"])');
  const n = Math.min(3, await slots.count());
  for (let i = 0; i < n; i++) await slots.nth(i).click();
  await p.getByRole('button', { name: 'とる', exact: true }).click();
}

export const myTurn = (p: Page) => p.getByTestId('status').filter({ hasText: 'あなたの番' });

/** 手番の人が宝石を3つとる → もう一人の番になる。どちらの番か分からないときに使う */
export async function playOneTurn(a: Page, b: Page) {
  // 2つの画面は別々のページなので、どちらかが「あなたの番」になるまで繰り返し確かめる
  await expect
    .poll(async () => (await myTurn(a).isVisible()) || (await myTurn(b).isVisible()), { timeout: 20_000 })
    .toBe(true);
  const aFirst = await myTurn(a).isVisible();
  const [first, second] = aFirst ? [a, b] : [b, a];
  const before = await first.getByTestId('turn').textContent();
  await takeThree(first);
  await expect(myTurn(second)).toBeVisible({ timeout: 20_000 });
  await expect(first.getByTestId('turn')).not.toHaveText(before!);
}

/** 自分の欄の宝石の合計 */
export async function myTokens(p: Page) {
  await tab(p, '自分');
  const t = Number(await p.getByTestId('my-token-total').textContent());
  await tab(p, '市場');
  return t;
}
