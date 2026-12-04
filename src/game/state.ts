// ゲームの最初の状態を作る（SPEC 3.1・3.2）。

import { CARD_LIST, ORDER_LIST } from './cards';
import { shuffle } from './rng';
import { LEVELS } from './types';
import type { GameConfig, GameState, Player, Rng, TokenCounts } from './types';

export const WIN_POINTS = 15;
export const MAX_TOKENS = 10;
export const MAX_RESERVED = 3;
export const MARKET_SIZE = 4;
export const OPAL_COUNT = 5;

/** 人数ごとの、5色それぞれの数 */
export function gemsPerColor(players: number): number {
  return players === 2 ? 4 : players === 3 ? 5 : 7;
}

export function emptyTokens(): TokenCounts {
  return { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0, topaz: 0, opal: 0 };
}

export function createGame(config: GameConfig, rng: Rng): GameState {
  const n = config.seats.length;
  if (n < 2 || n > 4) throw new Error('人数は2〜4人です');

  const players: Player[] = config.seats.map((seat, i) => ({
    id: i,
    name: seat.name,
    isHuman: seat.isHuman,
    ...(seat.owner !== undefined ? { owner: seat.owner } : {}),
    tokens: emptyTokens(),
    cards: [],
    reserved: [],
    orders: [],
  }));

  const decks = LEVELS.map((level) =>
    shuffle(
      CARD_LIST.filter((c) => c.level === level).map((c) => c.id),
      rng,
    ),
  );
  const market = decks.map((deck) => {
    const row: (string | null)[] = [];
    for (let i = 0; i < MARKET_SIZE; i++) row.push(deck.pop() ?? null);
    return row;
  });

  const per = gemsPerColor(n);
  const bank: TokenCounts = {
    ruby: per,
    sapphire: per,
    emerald: per,
    amethyst: per,
    topaz: per,
    opal: OPAL_COUNT,
  };

  const orders = shuffle(
    ORDER_LIST.map((o) => o.id),
    rng,
  ).slice(0, n + 1);

  const firstPlayer = Math.min(n - 1, Math.floor(rng() * n));

  return {
    players,
    current: firstPlayer,
    firstPlayer,
    phase: 'action',
    bank,
    decks,
    market,
    orders,
    pendingOrders: [],
    finalRound: false,
    passStreak: 0,
    turn: 1,
    winners: [],
    log: [{ turn: 1, text: `ゲーム開始。最初は${players[firstPlayer].name}の番` }],
  };
}
