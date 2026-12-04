import { expect, test } from '@playwright/test';
import { CARDS } from '../src/game/cards';
import { makeState, open, start, status, tab } from './helpers';

const ME_CPU = [
  { name: 'あなた', isHuman: true },
  { name: 'ルカ', isHuman: false },
];

test('CPU と対戦：宝石をとると CPU が動いて、また自分の番になる', async ({ page }) => {
  const { errors } = await open(page, { save: makeState(ME_CPU) });
  await page.getByRole('button', { name: 'はじめる' }).click();
  // 新しいゲーム（最初の手番は乱数）。自分の番になるまで待つ
  await expect(status(page)).toContainText('あなたの番', { timeout: 10_000 });
  const before = Number(await page.getByTestId('my-token-total').textContent());
  await page.locator('.slot[data-gem="ruby"]').click();
  await page.locator('.slot[data-gem="sapphire"]').click();
  await expect(page.getByRole('button', { name: 'とる' })).toBeDisabled();
  await page.locator('.slot[data-gem="topaz"]').click();
  await page.getByRole('button', { name: 'とる' }).click();
  await expect(page.getByTestId('my-token-total')).toHaveText(String(before + 3));
  // CPU が動いて、また自分の番
  await expect(status(page)).toContainText('あなたの番', { timeout: 10_000 });
  await tab(page, 'ログ');
  await expect(page.getByTestId('log')).toContainText('ルカが');
  expect(errors).toEqual([]);
});

test('同じ色を2つ：もう一度タップすると×2。場に3個以下ならできない', async ({ page }) => {
  await open(page, {
    save: makeState(ME_CPU, (s) => {
      s.bank.emerald = 3;
    }),
  });
  await page.getByRole('button', { name: '続きから' }).click();
  await expect(page.locator('.take-text')).toContainText('同じ色を2回タップで2つ');
  const ruby = page.locator('.slot[data-gem="ruby"]');
  const sapphire = page.locator('.slot[data-gem="sapphire"]');
  // 別の色を選んだあとでも、選んだ色をもう一度タップすれば×2（ほかの色は外れる）
  await ruby.click();
  await sapphire.click();
  await ruby.click();
  await expect(ruby.locator('.slot-pick')).toHaveText('×2');
  await expect(sapphire).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.take-text')).toContainText('ルビー×2');
  await page.getByRole('button', { name: 'とる' }).click();
  await tab(page, '自分');
  await expect(page.locator('.pane-me .hold-ruby .hold-tokens')).toHaveText('2');
  await tab(page, '市場');
  await expect(status(page)).toContainText('あなたの番', { timeout: 10_000 });
  const em = page.locator('.slot[data-gem="emerald"]');
  await em.click();
  await em.click();
  await expect(em).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.take-text')).toContainText('場に4個以上あるときだけ');
});

test('カードを買う：払う内訳が出て、点数と割引が増える', async ({ page }) => {
  const id = '2-sapphire-5'; // Lv2・3点
  const cost = CARDS[id].cost;
  await open(page, {
    save: makeState(ME_CPU, (s) => {
      s.market[1][0] = id;
      s.players[0].tokens = { ...cost, opal: 0 } as typeof s.players[0]['tokens'];
    }),
  });
  await page.getByRole('button', { name: '続きから' }).click();
  const card = page.locator(`[data-card="${id}"]`).first();
  await expect(card).toHaveClass(/affordable/);
  await card.click();
  await expect(page.getByTestId('pay')).toContainText('払う');
  await page.getByRole('button', { name: '買う' }).click();
  await expect(page.getByTestId('points-0')).toHaveText('3点');
  await tab(page, '自分');
  await expect(page.locator('.pane-me .hold-sapphire .hold-bonus')).toHaveText('+1');
  await expect(page.getByTestId('my-token-total')).toHaveText('0');
});

test('山から予約：裏向きのまま手元に来て、オパールをもらう', async ({ page }) => {
  await open(page, { save: makeState(ME_CPU) });
  await page.getByRole('button', { name: '続きから' }).click();
  await page.getByRole('button', { name: /Lv3の山/ }).click();
  await page.getByRole('dialog', { name: 'Lv3の山' }).getByRole('button', { name: '予約する' }).click();
  await tab(page, '自分');
  await expect(page.locator('.pane-me .reserved-row button.card, .pane-me .reserved-row div.card[data-card]')).toHaveCount(1);
  await expect(page.locator('.pane-me .hold-opal .hold-tokens')).toHaveText('1');
});

test('宝石が10個を超えたら、選んで戻す', async ({ page }) => {
  await open(page, {
    save: makeState(ME_CPU, (s) => {
      s.players[0].tokens = { ruby: 3, sapphire: 3, emerald: 3, amethyst: 0, topaz: 0, opal: 0 };
    }),
  });
  await page.getByRole('button', { name: '続きから' }).click();
  for (const g of ['ruby', 'amethyst', 'topaz']) await page.locator(`.slot[data-gem="${g}"]`).click();
  await page.getByRole('button', { name: 'とる' }).click();
  const panel = page.getByRole('dialog', { name: '宝石を戻す' });
  await expect(panel).toContainText('あと2個');
  const done = panel.getByRole('button', { name: '戻す', exact: true });
  await expect(done).toBeDisabled();
  await panel.getByRole('button', { name: 'ルビーを戻す数を増やす' }).click();
  await panel.getByRole('button', { name: 'サファイアを戻す数を増やす' }).click();
  await expect(panel.getByRole('button', { name: 'エメラルドを戻す数を増やす' })).toBeDisabled();
  await done.click();
  await expect(panel).toBeHidden();
  await tab(page, '自分');
  await expect(page.getByTestId('my-token-total')).toHaveText('10');
  await expect(page.locator('.pane-me .hold-ruby .hold-tokens')).toHaveText('3');
});

test('特別注文を2つ満たしたら選ぶ', async ({ page }) => {
  await open(page, {
    save: makeState(ME_CPU, (s) => {
      s.orders = ['o1', 'o2', 'o6'];
      const give = (g: string, n: number) => {
        for (let j = 0; j < n; j++) s.players[0].cards.push(`1-${g}-${j}`);
      };
      give('ruby', 4);
      give('amethyst', 4);
      give('sapphire', 4);
    }),
  });
  await page.getByRole('button', { name: '続きから' }).click();
  for (const g of ['ruby', 'emerald', 'topaz']) await page.locator(`.slot[data-gem="${g}"]`).click();
  await page.getByRole('button', { name: 'とる' }).click();
  const panel = page.getByRole('dialog', { name: '特別注文を選ぶ' });
  await expect(panel.getByRole('button')).toHaveCount(2);
  await panel.getByRole('button', { name: /若き王子の婚約/ }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByTestId('points-0')).toHaveText(/3点/);
});

test('途中で閉じても、続きから遊べる', async ({ page }) => {
  await open(page, { save: makeState(ME_CPU) });
  await page.getByRole('button', { name: '続きから' }).click();
  for (const g of ['ruby', 'emerald', 'topaz']) await page.locator(`.slot[data-gem="${g}"]`).click();
  await page.getByRole('button', { name: 'とる' }).click();
  await expect(status(page)).toContainText('あなたの番', { timeout: 10_000 });
  await page.reload();
  await page.getByRole('button', { name: '続きから' }).click();
  await tab(page, '自分');
  await expect(page.getByTestId('my-token-total')).toHaveText('3');
});

test('CPU だけの対戦が最後まで進み、結果が出る。もう一度遊べる', async ({ page }) => {
  test.setTimeout(120_000);
  const { errors } = await open(page);
  await start(page, [
    { name: 'ルカ', isHuman: false },
    { name: 'ミオ', isHuman: false },
    { name: 'ソラ', isHuman: false },
  ]);
  const result = page.getByRole('dialog', { name: '結果' });
  await expect(result).toBeVisible({ timeout: 100_000 });
  await expect(result).toContainText('の勝ち');
  await expect(result.locator('.ranking li')).toHaveCount(3);
  await result.getByRole('button', { name: '同じ顔ぶれでもう一度' }).click();
  await expect(result).toBeHidden();
  expect(errors).toEqual([]);
});

test('同じ端末で2人：手番の人の画面に切り替わる', async ({ page }) => {
  await open(page, {
    save: makeState([
      { name: 'ハル', isHuman: true },
      { name: 'ナツ', isHuman: true },
    ]),
  });
  await page.getByRole('button', { name: '続きから' }).click();
  await expect(page.getByTestId('turn')).toContainText('ハルの番');
  for (const g of ['ruby', 'emerald', 'topaz']) await page.locator(`.slot[data-gem="${g}"]`).click();
  await page.getByRole('button', { name: 'とる' }).click();
  await expect(page.getByTestId('turn')).toContainText('ナツの番');
  await expect(status(page)).toContainText('あなたの番');
  await tab(page, '自分');
  await expect(page.locator('.pane-me .player-name')).toContainText('ナツ');
  await expect(page.getByTestId('my-token-total')).toHaveText('0');
});

test('アニメーション「ふつう」：再生中は一言が出て、タップで飛ばせる', async ({ page }) => {
  await open(page, { save: makeState(ME_CPU), speed: 'normal', cpuDelay: 200 });
  await page.getByRole('button', { name: '続きから' }).click();
  for (const g of ['ruby', 'emerald', 'topaz']) await page.locator(`.slot[data-gem="${g}"]`).click();
  await page.getByRole('button', { name: 'とる' }).click();
  const cap = page.locator('.statusbar.playing');
  await cap.waitFor();
  await expect(cap).toContainText('あなたがルビー・エメラルド・トパーズをとった');
  await cap.click();
  await expect(status(page)).toContainText(/ルカ/);
});
