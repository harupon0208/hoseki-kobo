import { type BrowserContext, type Page, expect, test } from '@playwright/test';
import { SETTINGS_KEY } from '../src/ui/settings';
import { tab } from './helpers';
import { myTokens, myTurn, playOneTurn, takeThree } from './online-helpers';

// オンライン対戦：同じブラウザの2つのタブを「ホスト」と「友達」にして、BroadcastChannel でつなぐ（?net=local）。
// ホストの乱数を 0 に固定する → 部屋コードは 0000、最初の手番は席0（ホスト）。

async function openTab(context: BrowserContext, opts: { fixedRandom?: number } = {}) {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ({ settingsKey, fixedRandom }) => {
      if (!sessionStorage.getItem('e2e-init')) {
        sessionStorage.setItem('e2e-init', '1');
        localStorage.setItem(settingsKey, JSON.stringify({ speed: 'fast', sparkle: false }));
        localStorage.removeItem('hoseki-kobo:name');
      }
      if (fixedRandom !== undefined) Math.random = () => fixedRandom;
    },
    { settingsKey: SETTINGS_KEY, fixedRandom: opts.fixedRandom },
  );
  await page.goto('./?net=local&cpuDelay=0');
  return { page, errors };
}

async function createRoom(host: Page, name = 'ホスト') {
  await host.getByRole('button', { name: '部屋を作る' }).click();
  await expect(host.getByTestId('room-code')).toHaveText('0000');
  await host.getByLabel('あなたの名前').fill(name);
}

async function joinRoom(guest: Page, name: string, code = '0000') {
  await guest.getByRole('button', { name: '部屋に入る' }).click();
  await guest.getByLabel('部屋コード').fill(code);
  await guest.getByLabel('あなたの名前').fill(name);
  await guest.getByRole('button', { name: '参加する' }).click();
}

async function startTwo(context: BrowserContext) {
  const host = await openTab(context, { fixedRandom: 0 });
  const guest = await openTab(context);
  await createRoom(host.page);
  await joinRoom(guest.page, 'アキ');
  await expect(host.page.getByTestId('members')).toContainText('アキ');
  await expect(guest.page.getByTestId('guest-waiting')).toBeVisible();
  await host.page.getByRole('radio', { name: '2人' }).click();
  await host.page.getByRole('button', { name: 'スタート' }).click();
  await expect(host.page.getByTestId('table')).toBeVisible();
  await expect(guest.page.getByTestId('table')).toBeVisible();
  return { host, guest };
}

test.describe('オンライン対戦', () => {
  test('部屋を作って友達が入り、それぞれの画面で交互に遊べる', async ({ context }) => {
    const { host, guest } = await startTwo(context);
    const h = host.page;
    const g = guest.page;

    // ホストの番：ホストの画面だけ操作できる
    await expect(myTurn(h)).toBeVisible();
    await expect(g.getByTestId('status')).toHaveText(/ホストの番/);
    await expect(g.getByRole('button', { name: 'とる', exact: true })).toHaveCount(0);
    // それぞれ自分の席が「自分」に出る
    await tab(g, '自分');
    await expect(g.locator('.pane-me .player-name')).toContainText('アキ');
    await tab(h, '自分');
    await expect(h.locator('.pane-me .player-name')).toContainText('ホスト');

    // ホストがとる → 友達の番。友達の画面の「相手」にもホストの宝石が出る
    await takeThree(h);
    await expect(myTurn(g)).toBeVisible();
    await tab(g, '相手');
    await expect(g.getByTestId('player-0')).toContainText('宝石 3/10');

    // 友達がとる → ホストの番。両方の画面で友達の宝石は3個
    await takeThree(g);
    await expect(myTurn(h)).toBeVisible();
    expect(await myTokens(g)).toBe(3);
    await tab(h, '相手');
    await expect(h.getByTestId('player-1')).toContainText('宝石 3/10');

    // 友達が山から予約 → ホストの画面では裏向き
    await takeThree(h);
    await expect(myTurn(g)).toBeVisible();
    await tab(g, '市場');
    await g.getByRole('button', { name: /Lv2の山/ }).click();
    await g.getByRole('dialog', { name: 'Lv2の山' }).getByRole('button', { name: '予約する' }).click();
    await expect(myTurn(h)).toBeVisible();
    await tab(h, '相手');
    await expect(h.getByTestId('player-1').locator('.mini-back')).toHaveCount(1);

    expect(host.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  });

  test('空いた席は CPU。CPU の番はホストが進め、友達の番が回ってくる', async ({ context }) => {
    const host = await openTab(context, { fixedRandom: 0 });
    const guest = await openTab(context);
    await createRoom(host.page);
    await joinRoom(guest.page, 'アキ');
    await expect(host.page.getByTestId('members')).toContainText('アキ');
    await host.page.getByRole('radio', { name: '3人' }).click();
    await expect(guest.page.getByTestId('members')).toContainText('CPU');
    await host.page.getByRole('button', { name: 'スタート' }).click();
    const h = host.page;
    const g = guest.page;
    await takeThree(h);
    await expect(myTurn(g)).toBeVisible();
    await takeThree(g);
    // CPU が動いて、ホストの番に戻る
    await expect(myTurn(h)).toBeVisible({ timeout: 20_000 });
    await tab(g, 'ログ');
    await expect(g.getByTestId('log')).toContainText('ルカが');
    expect(host.errors).toEqual([]);
    expect(guest.errors).toEqual([]);
  });

  test('友達が再読み込みしても、部屋コードで入り直せば自分の席に戻れる', async ({ context }) => {
    const { host, guest } = await startTwo(context);
    const h = host.page;
    const g = guest.page;
    await takeThree(h);
    await expect(myTurn(g)).toBeVisible();
    await g.reload();
    await tab(h, '相手');
    await expect(h.getByTestId('player-1')).toContainText('通信切れ');
    await joinRoom(g, 'アキ');
    await expect(g.getByTestId('table')).toBeVisible();
    await expect(myTurn(g)).toBeVisible();
    await expect(h.getByTestId('player-1')).not.toContainText('通信切れ');
    await playOneTurn(h, g);
  });

  test('始まった部屋に別の人は入れない', async ({ context }) => {
    await startTwo(context);
    const late = await openTab(context);
    await joinRoom(late.page, 'ベン');
    await expect(late.page.getByRole('alert')).toHaveText('このゲームはもう始まっています');
  });

  test('ホストが部屋を出たら、友達に知らせてタイトルへ戻れる', async ({ context }) => {
    const { host, guest } = await startTwo(context);
    await host.page.getByRole('button', { name: '設定' }).click();
    await host.page.getByRole('button', { name: '部屋を出る' }).click();
    await expect(guest.page.getByText('ホストが部屋を閉じました')).toBeVisible();
    await guest.page.getByRole('button', { name: 'タイトルへ' }).click();
    await expect(guest.page.getByRole('button', { name: '部屋に入る' })).toBeVisible();
  });
});
