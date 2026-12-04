// CPU の考え方（SPEC 5章）。素直な作り：
// 買えるカードがあれば良いものを買う → 次に狙うカードに足りない宝石をとる → とれなければ予約 → それもなければパスなど。
// 強さ・クセの調整はユーザーが後で決める。

import { CARDS, ORDERS } from './cards';
import { bonuses, canAfford, differentCount, legalActions, tokenTotal } from './engine';
import { MAX_RESERVED, MAX_TOKENS } from './state';
import { GEMS, LEVELS, TOKENS } from './types';
import type { Action, CardDef, Gem, GemCounts, GameState, Player, Token, TokenCounts } from './types';

/** そのカードの割引の色が、まだ受けられる特別注文に役立つか */
function orderHelp(state: GameState, p: Player, card: CardDef): number {
  const b = bonuses(p);
  return state.orders.some((id) => (ORDERS[id].need[card.bonus] ?? 0) > b[card.bonus]) ? 1 : 0;
}

/** 割引と手持ちを使ったあと、色ごとにあと何個足りないか */
function deficits(p: Player, card: CardDef): GemCounts {
  const b = bonuses(p);
  const d = { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0, topaz: 0 };
  for (const g of GEMS) d[g] = Math.max(0, card.cost[g] - b[g] - p.tokens[g]);
  return d;
}

function missing(p: Player, card: CardDef): number {
  const d = deficits(p, card);
  return Math.max(0, GEMS.reduce((n, g) => n + d[g], 0) - p.tokens.opal);
}

interface Target {
  card: CardDef;
  /** 場のカードなら予約できる場所 */
  market?: { level: 1 | 2 | 3; slot: number };
}

function pickTarget(state: GameState, p: Player): Target | null {
  const cands: Target[] = [];
  LEVELS.forEach((level) =>
    state.market[level - 1].forEach((c, slot) => {
      if (c) cands.push({ card: CARDS[c], market: { level, slot } });
    }),
  );
  for (const r of p.reserved) cands.push({ card: CARDS[r.cardId] });
  let best: Target | null = null;
  let bestScore = -Infinity;
  for (const t of cands) {
    const d = deficits(p, t.card);
    // 場にない色が足りないカードは狙いにくい
    let m = missing(p, t.card);
    for (const g of GEMS) if (d[g] > 0 && state.bank[g] === 0) m += d[g];
    const score = (t.card.points + 0.6 + 0.8 * orderHelp(state, p, t.card)) / (m + 1);
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function chooseDiscard(state: GameState, p: Player): Action {
  const target = pickTarget(state, p);
  const keep: Partial<Record<Token, number>> = {};
  if (target) {
    const b = bonuses(p);
    for (const g of GEMS) keep[g] = Math.max(0, target.card.cost[g] - b[g]);
  }
  const t: TokenCounts = { ...p.tokens };
  const back: Partial<TokenCounts> = {};
  let left = tokenTotal(p.tokens) - MAX_TOKENS;
  while (left > 0) {
    let pick: Token | null = null;
    let pickScore = -Infinity;
    for (const k of TOKENS) {
      if (t[k] <= 0) continue;
      // オパールはなるべく残す
      const score = k === 'opal' ? -100 : t[k] - (keep[k] ?? 0);
      if (score > pickScore) {
        pickScore = score;
        pick = k;
      }
    }
    if (!pick) break;
    t[pick]--;
    back[pick] = (back[pick] ?? 0) + 1;
    left--;
  }
  return { type: 'DISCARD', playerId: p.id, tokens: back };
}

export function chooseCpuAction(state: GameState): Action {
  const s = state;
  const p = s.players[s.current];
  const playerId = p.id;
  if (s.phase === 'discard') return chooseDiscard(s, p);
  if (s.phase === 'chooseOrder') return { type: 'CHOOSE_ORDER', playerId, orderId: s.pendingOrders[0] };

  const legal = legalActions(s);

  // 1. 買えるカードがあれば、いちばん良いものを買う
  let bestBuy: Action | null = null;
  let bestBuyScore = -Infinity;
  for (const a of legal) {
    if (a.type !== 'BUY') continue;
    const id = a.from.kind === 'market' ? s.market[a.from.level - 1][a.from.slot]! : p.reserved[a.from.index].cardId;
    const card = CARDS[id];
    const cost = GEMS.reduce((n, g) => n + card.cost[g], 0);
    const score = card.points * 2 + 1 + orderHelp(s, p, card) - cost * 0.05;
    if (score > bestBuyScore) {
      bestBuyScore = score;
      bestBuy = a;
    }
  }
  if (bestBuy) return bestBuy;

  const target = pickTarget(s, p);

  // 2. 狙うカードに足りない宝石をとる
  if (target && !canAfford(p, target.card)) {
    const d = deficits(p, target.card);
    const needed = GEMS.filter((g) => d[g] > 0 && s.bank[g] > 0).sort((a, b) => d[b] - d[a]);
    if (needed.length === 1 && d[needed[0]] >= 2 && s.bank[needed[0]] >= 4) {
      return { type: 'TAKE_SAME', playerId, gem: needed[0] };
    }
    const n = differentCount(s);
    if (needed.length > 0 && n > 0) {
      const gems: Gem[] = needed.slice(0, n);
      const rest = GEMS.filter((g) => !gems.includes(g) && s.bank[g] > 0).sort((a, b) => s.bank[b] - s.bank[a]);
      while (gems.length < n && rest.length > 0) gems.push(rest.shift()!);
      return { type: 'TAKE_DIFFERENT', playerId, gems };
    }
  }

  // 3. とれる宝石がなければ、狙うカードを予約する
  if (target?.market && p.reserved.length < MAX_RESERVED) {
    return { type: 'RESERVE', playerId, from: { kind: 'market', ...target.market } };
  }

  // 4. それもなければ、とれる宝石をとる → 山から予約 → パス
  const take = legal.find((a) => a.type === 'TAKE_DIFFERENT' || a.type === 'TAKE_SAME');
  if (take) return take;
  const reserve = legal.find((a) => a.type === 'RESERVE');
  if (reserve) return reserve;
  return legal[0] ?? { type: 'PASS', playerId };
}
