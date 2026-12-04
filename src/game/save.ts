// 途中保存（SPEC 7章）。保存先（Storage）は引数で受け取るので、テストや localStorage が使えない環境でも動く。

import { isCardId, isOrderId } from './cards';
import { TOKENS } from './types';
import type { GameState, Phase } from './types';

export const SAVE_KEY = 'hoseki-kobo:save';
export const SAVE_VERSION = 1;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PHASES: Phase[] = ['action', 'discard', 'chooseOrder', 'gameOver'];

export function serialize(state: GameState): string {
  return JSON.stringify({ version: SAVE_VERSION, state });
}

/** 読み込めないデータ・バージョン違いは null を返す */
export function deserialize(text: string | null): GameState | null {
  if (!text) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObj(data) || data.version !== SAVE_VERSION) return null;
  return isGameState(data.state) ? data.state : null;
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function isCount(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0;
}

function isTokenCounts(x: unknown): boolean {
  return isObj(x) && TOKENS.every((k) => isCount(x[k])) && Object.keys(x).length === TOKENS.length;
}

function isCardList(x: unknown): x is string[] {
  return Array.isArray(x) && x.every(isCardId);
}

/** JSON から読んだ値が GameState の形か（保存データ・オンラインで届いた状態の確認に使う） */
export function isGameState(x: unknown): x is GameState {
  if (!isObj(x)) return false;
  const { players } = x;
  if (!Array.isArray(players) || players.length < 2 || players.length > 4) return false;
  for (const [i, p] of players.entries()) {
    if (!isObj(p) || p.id !== i || typeof p.name !== 'string' || typeof p.isHuman !== 'boolean') return false;
    if (p.owner !== undefined && typeof p.owner !== 'string') return false;
    if (!isTokenCounts(p.tokens) || !isCardList(p.cards)) return false;
    if (!Array.isArray(p.reserved) || p.reserved.length > 3) return false;
    if (!p.reserved.every((r) => isObj(r) && isCardId(r.cardId) && typeof r.hidden === 'boolean')) return false;
    if (!Array.isArray(p.orders) || !p.orders.every(isOrderId)) return false;
  }
  const n = players.length;
  const { current, firstPlayer, phase, bank, decks, market, orders, pendingOrders } = x;
  if (!isCount(current) || current >= n || !isCount(firstPlayer) || firstPlayer >= n) return false;
  if (typeof phase !== 'string' || !PHASES.includes(phase as Phase)) return false;
  if (!isTokenCounts(bank)) return false;
  if (!Array.isArray(decks) || decks.length !== 3 || !decks.every(isCardList)) return false;
  if (!Array.isArray(market) || market.length !== 3) return false;
  if (!market.every((row) => Array.isArray(row) && row.length === 4 && row.every((c) => c === null || isCardId(c))))
    return false;
  if (!Array.isArray(orders) || !orders.every(isOrderId)) return false;
  if (!Array.isArray(pendingOrders) || !pendingOrders.every(isOrderId)) return false;
  const { finalRound, passStreak, turn, winners, log } = x;
  if (typeof finalRound !== 'boolean' || !isCount(passStreak) || !isCount(turn)) return false;
  if (!Array.isArray(winners) || !winners.every((w) => isCount(w) && w < n)) return false;
  if (!Array.isArray(log) || !log.every((e) => isObj(e) && isCount(e.turn) && typeof e.text === 'string'))
    return false;
  return true;
}

/** ブラウザの localStorage。使えない環境では undefined */
export function getDefaultStorage(): StorageLike | undefined {
  try {
    const ls = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (!ls) return undefined;
    const probe = `${SAVE_KEY}:probe`;
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return undefined;
  }
}

/** 保存する。失敗しても例外は出さず false を返す */
export function saveGame(storage: StorageLike | undefined, state: GameState): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, serialize(state));
    return true;
  } catch {
    return false;
  }
}

/** 読み込む。保存がない・壊れている・バージョン違いなら null（壊れたデータは消す） */
export function loadGame(storage: StorageLike | undefined): GameState | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(SAVE_KEY);
    const state = deserialize(text);
    if (text && !state) storage.removeItem(SAVE_KEY);
    return state;
  } catch {
    return null;
  }
}

export function clearSave(storage: StorageLike | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // 何もしない
  }
}
