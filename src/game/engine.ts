// ゲームのルール本体。UI に依存しない純粋な関数だけを置く。
// 「状態と操作を渡すと、新しい状態と、起きたこと（events）が返る」。入力の state は変えない。
// 不正な操作は例外を投げる。

import { CARDS, ORDERS } from './cards';
import { MAX_RESERVED, MAX_TOKENS, WIN_POINTS } from './state';
import { GEMS, GEM_NAMES, LEVELS, TOKENS } from './types';
import type {
  Action,
  ActionResult,
  CardDef,
  CardSource,
  GemCounts,
  GameEvent,
  GameState,
  Level,
  Player,
  Rng,
  Token,
  TokenCounts,
} from './types';

const MAX_LOG = 200;

interface Ctx {
  s: GameState;
  ev: GameEvent[];
  rng: Rng;
}

export class RuleError extends Error {}

function fail(message: string): never {
  throw new RuleError(message);
}

function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function log(ctx: Ctx, text: string): void {
  ctx.s.log.push({ turn: ctx.s.turn, text });
  if (ctx.s.log.length > MAX_LOG) ctx.s.log.splice(0, ctx.s.log.length - MAX_LOG);
}

// ---------------------------------------------------------------- 計算

/** 買ったカードによる割引 */
export function bonuses(p: Player): GemCounts {
  const b: GemCounts = { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0, topaz: 0 };
  for (const id of p.cards) b[CARDS[id].bonus]++;
  return b;
}

export function points(p: Player): number {
  let n = 0;
  for (const id of p.cards) n += CARDS[id].points;
  for (const id of p.orders) n += ORDERS[id].points;
  return n;
}

export function tokenTotal(t: TokenCounts): number {
  return TOKENS.reduce((n, k) => n + t[k], 0);
}

/**
 * そのカードを買うのに払う宝石。割引を引き、足りない分はオパール。
 * 買えないときは null。
 */
export function payment(p: Player, card: CardDef): Partial<TokenCounts> | null {
  const b = bonuses(p);
  const pay: Partial<TokenCounts> = {};
  let short = 0;
  for (const g of GEMS) {
    const need = Math.max(0, card.cost[g] - b[g]);
    const use = Math.min(need, p.tokens[g]);
    if (use > 0) pay[g] = use;
    short += need - use;
  }
  if (short > p.tokens.opal) return null;
  if (short > 0) pay.opal = short;
  return pay;
}

/** オパールまで使っても、あと何個足りないか（買えるなら 0） */
export function shortfall(p: Player, card: CardDef): number {
  const b = bonuses(p);
  let short = 0;
  for (const g of GEMS) short += Math.max(0, card.cost[g] - b[g] - p.tokens[g]);
  return Math.max(0, short - p.tokens.opal);
}

export function canAfford(p: Player, card: CardDef): boolean {
  return payment(p, card) !== null;
}

/** 割引の条件を満たしている特別注文（まだ残っているものの中から） */
export function eligibleOrders(state: GameState, p: Player): string[] {
  const b = bonuses(p);
  return state.orders.filter((id) => {
    const need = ORDERS[id].need;
    return GEMS.every((g) => b[g] >= (need[g] ?? 0));
  });
}

/** ちがう色をとるときに、とらなければいけない個数（場にある色が3色未満なら、その数） */
export function differentCount(state: GameState): number {
  return Math.min(
    3,
    GEMS.filter((g) => state.bank[g] > 0).length,
  );
}

/** カードの場所にあるカード（なければ null）。山はいちばん上 */
export function cardAt(state: GameState, from: CardSource): string | null {
  if (from.kind === 'market') return state.market[from.level - 1]?.[from.slot] ?? null;
  if (from.kind === 'deck') {
    const deck = state.decks[from.level - 1];
    return deck && deck.length > 0 ? deck[deck.length - 1] : null;
  }
  return state.players[state.current].reserved[from.index]?.cardId ?? null;
}

/** 手番の人が「パス以外に何かできるか」 */
export function hasMove(state: GameState): boolean {
  const p = state.players[state.current];
  if (GEMS.some((g) => state.bank[g] > 0)) return true;
  if (p.reserved.length < MAX_RESERVED) {
    if (state.market.some((row) => row.some((c) => c !== null))) return true;
    if (state.decks.some((d) => d.length > 0)) return true;
  }
  for (const row of state.market) for (const c of row) if (c && canAfford(p, CARDS[c])) return true;
  return p.reserved.some((r) => canAfford(p, CARDS[r.cardId]));
}

/** 勝った人（点が多い → 買ったカードが少ない）。同じなら全員 */
export function computeWinners(state: GameState): number[] {
  const key = (p: Player) => [points(p), -p.cards.length];
  let best: number[] | null = null;
  let winners: number[] = [];
  for (const p of state.players) {
    const k = key(p);
    if (!best || k[0] > best[0] || (k[0] === best[0] && k[1] > best[1])) {
      best = k;
      winners = [p.id];
    } else if (k[0] === best[0] && k[1] === best[1]) {
      winners.push(p.id);
    }
  }
  return winners;
}

function gemList(t: Partial<TokenCounts>): string {
  return TOKENS.filter((k) => (t[k] ?? 0) > 0)
    .map((k) => (t[k]! > 1 ? `${GEM_NAMES[k]}×${t[k]}` : GEM_NAMES[k]))
    .join('・');
}

function isLevel(x: unknown): x is Level {
  return x === 1 || x === 2 || x === 3;
}

function isNonNegInt(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0;
}

// ---------------------------------------------------------------- 操作

export function applyAction(state: GameState, action: Action, rng: Rng): ActionResult {
  const ctx: Ctx = { s: cloneState(state), ev: [], rng };
  const s = ctx.s;
  if (s.phase === 'gameOver') fail('ゲームは終わっています');
  if (action.playerId !== s.current) fail('手番の人ではありません');
  const p = s.players[s.current];

  switch (action.type) {
    case 'TAKE_DIFFERENT': {
      needPhase(s, 'action');
      const gems = action.gems;
      if (!Array.isArray(gems)) fail('宝石の指定が正しくありません');
      if (new Set(gems).size !== gems.length) fail('同じ色は選べません');
      for (const g of gems) {
        if (!GEMS.includes(g)) fail('その宝石はとれません');
        if (s.bank[g] <= 0) fail(`${GEM_NAMES[g]}は場に残っていません`);
      }
      const n = differentCount(s);
      if (n === 0) fail('場に宝石がありません');
      if (gems.length !== n) fail(`ちがう色を${n}つ選んでください`);
      const took: Partial<TokenCounts> = {};
      for (const g of gems) {
        s.bank[g]--;
        p.tokens[g]++;
        took[g] = 1;
      }
      s.passStreak = 0;
      ctx.ev.push({ type: 'TOKENS_TAKEN', player: p.id, tokens: took });
      log(ctx, `${p.name}が${gemList(took)}をとった`);
      endTurn(ctx);
      break;
    }
    case 'TAKE_SAME': {
      needPhase(s, 'action');
      const g = action.gem;
      if (!GEMS.includes(g)) fail('その宝石はとれません');
      if (s.bank[g] < 4) fail(`${GEM_NAMES[g]}が場に4個以上あるときだけ、2個とれます`);
      s.bank[g] -= 2;
      p.tokens[g] += 2;
      s.passStreak = 0;
      const took = { [g]: 2 } as Partial<TokenCounts>;
      ctx.ev.push({ type: 'TOKENS_TAKEN', player: p.id, tokens: took });
      log(ctx, `${p.name}が${gemList(took)}をとった`);
      endTurn(ctx);
      break;
    }
    case 'RESERVE': {
      needPhase(s, 'action');
      if (p.reserved.length >= MAX_RESERVED) fail(`予約は${MAX_RESERVED}枚までです`);
      const from = action.from;
      if (!from || (from.kind !== 'market' && from.kind !== 'deck') || !isLevel(from.level))
        fail('カードの場所が正しくありません');
      const cardId = takeCard(ctx, from);
      const hidden = from.kind === 'deck';
      p.reserved.push({ cardId, hidden });
      const opal = s.bank.opal > 0;
      if (opal) {
        s.bank.opal--;
        p.tokens.opal++;
      }
      s.passStreak = 0;
      ctx.ev.push({ type: 'CARD_RESERVED', player: p.id, cardId, from, hidden, opal });
      log(
        ctx,
        hidden
          ? `${p.name}がLv${from.level}の山からカードを予約した`
          : `${p.name}が「${CARDS[cardId].name}」を予約した`,
      );
      if (from.kind === 'market') refill(ctx, from.level, from.slot);
      endTurn(ctx);
      break;
    }
    case 'BUY': {
      needPhase(s, 'action');
      const from = action.from;
      let cardId: string;
      if (from?.kind === 'market') {
        if (!isLevel(from.level) || !isNonNegInt(from.slot)) fail('カードの場所が正しくありません');
        const c = s.market[from.level - 1][from.slot];
        if (!c) fail('そこにカードはありません');
        cardId = c;
      } else if (from?.kind === 'reserved') {
        if (!isNonNegInt(from.index) || !p.reserved[from.index]) fail('その予約カードはありません');
        cardId = p.reserved[from.index].cardId;
      } else {
        fail('カードの場所が正しくありません');
      }
      const card = CARDS[cardId];
      const pay = payment(p, card);
      if (!pay) fail('宝石が足りません');
      for (const k of TOKENS) {
        const n = pay[k] ?? 0;
        p.tokens[k] -= n;
        s.bank[k] += n;
      }
      if (from.kind === 'market') s.market[from.level - 1][from.slot] = null;
      else p.reserved.splice(from.index, 1);
      p.cards.push(cardId);
      s.passStreak = 0;
      if (Object.keys(pay).length > 0) ctx.ev.push({ type: 'TOKENS_PAID', player: p.id, tokens: pay, cardId });
      ctx.ev.push({ type: 'CARD_BOUGHT', player: p.id, cardId, from });
      log(ctx, `${p.name}が「${card.name}」を作った${card.points > 0 ? `（${card.points}点）` : ''}`);
      if (from.kind === 'market') refill(ctx, from.level, from.slot);
      endTurn(ctx);
      break;
    }
    case 'PASS': {
      needPhase(s, 'action');
      if (hasMove(s)) fail('できることがあるときはパスできません');
      s.passStreak++;
      ctx.ev.push({ type: 'PASSED', player: p.id });
      log(ctx, `${p.name}はパスした`);
      endTurn(ctx);
      break;
    }
    case 'DISCARD': {
      needPhase(s, 'discard');
      const t = action.tokens;
      if (typeof t !== 'object' || t === null) fail('戻す宝石の指定が正しくありません');
      for (const k of Object.keys(t)) if (!TOKENS.includes(k as Token)) fail('戻す宝石の指定が正しくありません');
      const excess = tokenTotal(p.tokens) - MAX_TOKENS;
      let total = 0;
      for (const k of TOKENS) {
        const n = t[k] ?? 0;
        if (!isNonNegInt(n)) fail('戻す数が正しくありません');
        if (n > p.tokens[k]) fail(`${GEM_NAMES[k]}はそんなに持っていません`);
        total += n;
      }
      if (total !== excess) fail(`${excess}個戻してください`);
      const back: Partial<TokenCounts> = {};
      for (const k of TOKENS) {
        const n = t[k] ?? 0;
        if (n === 0) continue;
        p.tokens[k] -= n;
        s.bank[k] += n;
        back[k] = n;
      }
      ctx.ev.push({ type: 'TOKENS_DISCARDED', player: p.id, tokens: back });
      log(ctx, `${p.name}が${gemList(back)}を戻した`);
      s.phase = 'action';
      orderStep(ctx);
      break;
    }
    case 'CHOOSE_ORDER': {
      needPhase(s, 'chooseOrder');
      if (!s.pendingOrders.includes(action.orderId)) fail('その特別注文は受けられません');
      receiveOrder(ctx, action.orderId);
      finishTurn(ctx);
      break;
    }
    default:
      fail('知らない操作です');
  }
  return { state: s, events: ctx.ev };
}

/** 正しい操作か（オンラインでホストが確かめるのに使う） */
export function isValidAction(state: GameState, action: Action): boolean {
  try {
    applyAction(state, action, () => 0);
    return true;
  } catch {
    return false;
  }
}

function needPhase(s: GameState, phase: GameState['phase']): void {
  if (s.phase !== phase) {
    if (s.phase === 'discard') fail('先に宝石を戻してください');
    if (s.phase === 'chooseOrder') fail('先に特別注文を選んでください');
    fail('今はその操作はできません');
  }
}

/** 場か山からカードを1枚取る */
function takeCard(ctx: Ctx, from: Extract<CardSource, { kind: 'market' | 'deck' }>): string {
  const s = ctx.s;
  if (from.kind === 'market') {
    if (!isNonNegInt(from.slot)) fail('カードの場所が正しくありません');
    const row = s.market[from.level - 1];
    const c = row[from.slot];
    if (!c) fail('そこにカードはありません');
    row[from.slot] = null;
    return c;
  }
  const c = s.decks[from.level - 1].pop();
  if (!c) fail(`Lv${from.level}の山はもうありません`);
  return c;
}

/** 空いた場所に山から1枚出す */
function refill(ctx: Ctx, level: Level, slot: number): void {
  const s = ctx.s;
  const c = s.decks[level - 1].pop() ?? null;
  s.market[level - 1][slot] = c;
  ctx.ev.push({ type: 'MARKET_REFILLED', level, slot, cardId: c });
}

// ---------------------------------------------------------------- 手番の終わり（SPEC 3.6 の処理順）

/** 行動のあと：宝石を戻す → 特別注文 → 終わりの判定 → 次の人 */
function endTurn(ctx: Ctx): void {
  const s = ctx.s;
  const p = s.players[s.current];
  const excess = tokenTotal(p.tokens) - MAX_TOKENS;
  if (excess > 0) {
    s.phase = 'discard';
    ctx.ev.push({ type: 'MUST_DISCARD', player: p.id, count: excess });
    return;
  }
  orderStep(ctx);
}

function orderStep(ctx: Ctx): void {
  const s = ctx.s;
  const p = s.players[s.current];
  const ok = eligibleOrders(s, p);
  if (ok.length === 1) receiveOrder(ctx, ok[0]);
  if (ok.length > 1) {
    s.phase = 'chooseOrder';
    s.pendingOrders = ok;
    ctx.ev.push({ type: 'MUST_CHOOSE_ORDER', player: p.id, orderIds: ok });
    return;
  }
  finishTurn(ctx);
}

function receiveOrder(ctx: Ctx, orderId: string): void {
  const s = ctx.s;
  const p = s.players[s.current];
  s.orders = s.orders.filter((id) => id !== orderId);
  s.pendingOrders = [];
  p.orders.push(orderId);
  ctx.ev.push({ type: 'ORDER_RECEIVED', player: p.id, orderId });
  log(ctx, `${p.name}が特別注文「${ORDERS[orderId].name}」を受けた（3点）`);
}

function finishTurn(ctx: Ctx): void {
  const s = ctx.s;
  const p = s.players[s.current];
  s.phase = 'action';
  if (!s.finalRound && points(p) >= WIN_POINTS) {
    s.finalRound = true;
    ctx.ev.push({ type: 'FINAL_ROUND', player: p.id });
    log(ctx, `${p.name}が${WIN_POINTS}点に届いた！ この回で終わり`);
  }
  const n = s.players.length;
  const next = (s.current + 1) % n;
  if ((s.finalRound && next === s.firstPlayer) || s.passStreak >= n) {
    s.phase = 'gameOver';
    s.winners = computeWinners(s);
    ctx.ev.push({ type: 'GAME_OVER', winners: s.winners });
    log(ctx, `ゲーム終了。勝ったのは${s.winners.map((i) => s.players[i].name).join('と')}`);
    return;
  }
  s.current = next;
  s.turn++;
  ctx.ev.push({ type: 'TURN_STARTED', player: next });
}

// ---------------------------------------------------------------- できる操作の一覧（CPU・テスト用）

function combos<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  const out: T[][] = [];
  items.forEach((x, i) => {
    for (const rest of combos(items.slice(i + 1), k - 1)) out.push([x, ...rest]);
  });
  return out;
}

/** 合計 total 個になる戻し方（持っている数まで） */
function discardChoices(tokens: TokenCounts, total: number): Partial<TokenCounts>[] {
  const out: Partial<TokenCounts>[] = [];
  const walk = (i: number, left: number, acc: Partial<TokenCounts>) => {
    if (left === 0) {
      out.push({ ...acc });
      return;
    }
    if (i >= TOKENS.length) return;
    const k = TOKENS[i];
    for (let n = Math.min(left, tokens[k]); n >= 0; n--) {
      if (n > 0) acc[k] = n;
      else delete acc[k];
      walk(i + 1, left - n, acc);
    }
    delete acc[k];
  };
  walk(0, total, {});
  return out;
}

/** 手番の人が今できる操作をすべて */
export function legalActions(state: GameState): Action[] {
  const s = state;
  if (s.phase === 'gameOver') return [];
  const playerId = s.current;
  const p = s.players[playerId];
  if (s.phase === 'discard') {
    return discardChoices(p.tokens, tokenTotal(p.tokens) - MAX_TOKENS).map((tokens) => ({
      type: 'DISCARD',
      playerId,
      tokens,
    }));
  }
  if (s.phase === 'chooseOrder') {
    return s.pendingOrders.map((orderId) => ({ type: 'CHOOSE_ORDER', playerId, orderId }));
  }
  const out: Action[] = [];
  const avail = GEMS.filter((g) => s.bank[g] > 0);
  const n = differentCount(s);
  if (n > 0) for (const gems of combos(avail, n)) out.push({ type: 'TAKE_DIFFERENT', playerId, gems });
  for (const g of GEMS) if (s.bank[g] >= 4) out.push({ type: 'TAKE_SAME', playerId, gem: g });
  LEVELS.forEach((level) => {
    s.market[level - 1].forEach((c, slot) => {
      if (!c) return;
      if (canAfford(p, CARDS[c])) out.push({ type: 'BUY', playerId, from: { kind: 'market', level, slot } });
      if (p.reserved.length < MAX_RESERVED)
        out.push({ type: 'RESERVE', playerId, from: { kind: 'market', level, slot } });
    });
    if (p.reserved.length < MAX_RESERVED && s.decks[level - 1].length > 0)
      out.push({ type: 'RESERVE', playerId, from: { kind: 'deck', level } });
  });
  p.reserved.forEach((r, index) => {
    if (canAfford(p, CARDS[r.cardId])) out.push({ type: 'BUY', playerId, from: { kind: 'reserved', index } });
  });
  if (out.length === 0) out.push({ type: 'PASS', playerId });
  return out;
}
