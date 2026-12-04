// 見た目の確認用の写真（npx playwright test shots）。test-results/shots/ に保存する
import { test } from '@playwright/test';
import { makeState, open, start, tab } from './helpers';

test('写真', async ({ page }, info) => {
  const dir = `test-results/shots/${info.project.name}`;
  const s = makeState(
    [
      { name: 'あなた', isHuman: true },
      { name: 'ルカ', isHuman: false },
      { name: 'ミオ', isHuman: false },
    ],
    (s) => {
      s.players[0].tokens = { ruby: 2, sapphire: 1, emerald: 0, amethyst: 1, topaz: 2, opal: 1 };
      s.players[0].cards = ['1-ruby-0', '1-topaz-2', '2-sapphire-1'];
      s.players[0].reserved = [{ cardId: '3-emerald-1', hidden: false }];
      s.players[1].tokens = { ruby: 0, sapphire: 3, emerald: 1, amethyst: 0, topaz: 1, opal: 0 };
      s.players[1].reserved = [{ cardId: '2-ruby-0', hidden: true }];
      s.bank.ruby -= 2;
      s.bank.sapphire -= 4;
      s.market[0][1] = '1-ruby-3';
    },
  );
  await open(page, { save: s, sparkle: true });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/0-start.png`, fullPage: true });
  await page.getByRole('button', { name: '続きから' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/1-market.png`, fullPage: true });
  await page.locator('.slot[data-gem="ruby"]').click();
  await page.locator('.slot[data-gem="emerald"]').click();
  await page.screenshot({ path: `${dir}/2-select.png` });
  await page.locator('[data-level="2"] .level-cards .card').first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/3-sheet.png` });
  await page.getByRole('button', { name: 'やめる' }).click();
  await tab(page, '自分');
  await page.screenshot({ path: `${dir}/4-me.png`, fullPage: true });
  await tab(page, '相手');
  await page.screenshot({ path: `${dir}/5-others.png`, fullPage: true });
  void start;
});

test('写真：宝石を戻す・結果', async ({ page }, info) => {
  const dir = `test-results/shots/${info.project.name}`;
  await open(page, {
    save: makeState(
      [
        { name: 'あなた', isHuman: true },
        { name: 'ルカ', isHuman: false },
      ],
      (s) => {
        s.players[0].tokens = { ruby: 3, sapphire: 3, emerald: 3, amethyst: 0, topaz: 0, opal: 1 };
      },
    ),
  });
  await page.getByRole('button', { name: '続きから' }).click();
  for (const g of ['ruby', 'amethyst', 'topaz']) await page.locator(`.slot[data-gem="${g}"]`).click();
  await page.getByRole('button', { name: 'とる', exact: true }).click();
  await page.getByRole('dialog', { name: '宝石を戻す' }).waitFor();
  await page.screenshot({ path: `${dir}/6-discard.png` });
  await page.goto('./?cpuDelay=0');
  await page.getByRole('radio', { name: 'CPU' }).first().click();
  await page.getByRole('button', { name: 'はじめる' }).click();
  await page.getByRole('dialog', { name: '結果' }).waitFor({ timeout: 60_000 });
  await page.screenshot({ path: `${dir}/7-result.png` });
});

test('写真：オンライン', async ({ context }, info) => {
  const dir = `test-results/shots/${info.project.name}`;
  const h = await context.newPage();
  await h.addInitScript(() => (Math.random = () => 0));
  await h.goto('./?net=local&cpuDelay=0');
  await h.screenshot({ path: `${dir}/8-start-online.png`, fullPage: true });
  await h.getByRole('button', { name: '部屋を作る' }).click();
  await h.getByTestId('room-code').waitFor();
  const g = await context.newPage();
  await g.goto('./?net=local&cpuDelay=0&room=0000');
  await g.getByLabel('あなたの名前').fill('アキ');
  await g.screenshot({ path: `${dir}/9-join.png` });
  await g.getByRole('button', { name: '参加する' }).click();
  await h.getByTestId('members').getByText('アキ').waitFor();
  await h.screenshot({ path: `${dir}/10-host-lobby.png`, fullPage: true });
  await h.getByRole('button', { name: 'スタート' }).click();
  await g.getByTestId('table').waitFor();
  await g.waitForTimeout(500);
  await g.screenshot({ path: `${dir}/11-guest-game.png` });
});
