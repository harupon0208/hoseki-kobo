// テスト用の補助関数（本番コードからは使わない）
import { applyAction } from './engine';
import { mulberry32 } from './rng';
import { createGame } from './state';
import type { Action, ActionResult, Gem, GameState, Level, TokenCounts } from './types';

/** 全員人間の n 人ゲーム（最初の手番は P0 に固定） */
export function newGame(n: number, seed = 1): GameState {
  const s = createGame(
    { seats: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, isHuman: true })) },
    mulberry32(seed),
  );
  s.current = 0;
  s.firstPlayer = 0;
  return s;
}

export function act(s: GameState, action: Action): ActionResult {
  return applyAction(s, action, () => 0);
}

/** カードID（例：cardId(1, 'ruby', 3) は Lv1・ルビーの割引・4番目の形） */
export function cardId(level: Level, bonus: Gem, j: number): string {
  return `${level}-${bonus}-${j}`;
}

/** 割引の色ごとに、Lv1 のカードを持たせる */
export function giveBonuses(s: GameState, pid: number, counts: Partial<Record<Gem, number>>): void {
  for (const [g, n] of Object.entries(counts) as [Gem, number][]) {
    for (let j = 0; j < n; j++) s.players[pid].cards.push(cardId(1, g, j % 7));
  }
}

/** 手持ちの宝石を決める（場の数は変えない） */
export function setTokens(s: GameState, pid: number, t: Partial<TokenCounts>): void {
  s.players[pid].tokens = { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0, topaz: 0, opal: 0, ...t };
}

/** 場・手持ち・払ったものをすべて合わせた宝石の数 */
export function allTokens(s: GameState): TokenCounts {
  const t = { ...s.bank };
  for (const p of s.players) for (const k of Object.keys(t) as (keyof TokenCounts)[]) t[k] += p.tokens[k];
  return t;
}
