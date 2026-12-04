import { type Page, expect } from '@playwright/test';
import { SAVE_KEY, serialize } from '../src/game/save';
import { createGame } from '../src/game/state';
import type { GameState, SeatConfig } from '../src/game/types';
import { SETTINGS_KEY } from '../src/ui/settings';
import type { Speed } from '../src/ui/timeline';

export interface OpenOptions {
  speed?: Speed;
  sparkle?: boolean;
  /** CPU の間（ミリ秒）。開発サーバーだけで効く。null なら本番と同じ間 */
  cpuDelay?: number | null;
  /** Math.random を決まった並びにする */
  seed?: number;
  /** 最初から入れておく保存データ */
  save?: GameState;
}

/** ページを開く。設定・乱数・保存データはページの読み込み前に仕込む */
export async function open(page: Page, opts: OpenOptions = {}) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ({ settingsKey, saveKey, settings, seed, save }) => {
      // 再読み込みしたときに保存を上書きしないよう、最初の1回だけ仕込む
      if (!sessionStorage.getItem('e2e-init')) {
        sessionStorage.setItem('e2e-init', '1');
        localStorage.clear();
        localStorage.setItem(settingsKey, JSON.stringify(settings));
        if (save) localStorage.setItem(saveKey, save);
      }
      if (seed !== undefined) {
        let a = seed >>> 0;
        Math.random = () => {
          a = (a + 0x6d2b79f5) >>> 0;
          let t = a;
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }
    },
    {
      settingsKey: SETTINGS_KEY,
      saveKey: SAVE_KEY,
      settings: { speed: opts.speed ?? 'none', sparkle: opts.sparkle ?? false },
      seed: opts.seed,
      save: opts.save ? serialize(opts.save) : undefined,
    },
  );
  await page.goto(opts.cpuDelay === null ? './' : `./?cpuDelay=${opts.cpuDelay ?? 0}`);
  return { errors };
}

/** 開始画面で人数と席を決めてスタート */
export async function start(page: Page, seats?: SeatConfig[]) {
  if (seats) {
    await page.getByRole('radio', { name: `${seats.length}人` }).click();
    for (let i = 0; i < seats.length; i++) {
      await page.getByLabel(`席${i + 1}の名前`).fill(seats[i].name);
      await page.getByRole('radiogroup', { name: `席${i + 1}`, exact: true }).getByRole('radio', { name: seats[i].isHuman ? '人間' : 'CPU' }).click();
    }
  }
  await page.getByRole('button', { name: 'はじめる' }).click();
  await expect(page.getByTestId('table')).toBeVisible();
}

/** 保存データ用の状態をつくる（最初の手番は席0） */
export function makeState(seats: SeatConfig[], edit?: (s: GameState) => void): GameState {
  let i = 0;
  const vals = [0.3, 0.7, 0.1, 0.9, 0.5, 0.2, 0.8, 0.4, 0.6];
  const s = createGame({ seats }, () => vals[i++ % vals.length]);
  s.current = 0;
  s.firstPlayer = 0;
  s.log = [{ turn: 1, text: 'テスト用の状態' }];
  edit?.(s);
  return s;
}

/** 市場タブ・自分タブなどを開く（スマホ幅のときだけタブがある） */
export async function tab(page: Page, name: '市場' | '自分' | '相手' | 'ログ') {
  const t = page.getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name });
  if (await t.isVisible()) await t.click();
}

export const status = (page: Page) => page.getByTestId('status');
