// アニメーションの台本。applyAction が返した events を「再生する1コマ（Step）」にまとめ、
// 各コマまで再生したときに画面に出す状態（view）を計算する。React には依存しない。
// 状態そのものはすぐ確定させて保存し、画面だけが台本どおりに遅れて追いつく。

import { CARDS, ORDERS } from '../game/cards';
import { GEM_NAMES, TOKENS } from '../game/types';
import type { GameEvent, GameState, TokenCounts } from '../game/types';

export type Speed = 'normal' | 'fast' | 'none';

export type StepKind = 'take' | 'buy' | 'reserve' | 'refill' | 'discard' | 'order' | 'final' | 'pass' | 'turn' | 'end';

export interface Step {
  kind: StepKind;
  /** 再生にかける時間（ミリ秒） */
  ms: number;
  events: GameEvent[];
}

/** 「ふつう」の長さ。ゆっくりめから（サイコロタウンで「早すぎる」と言われた） */
export const BASE_MS: Record<StepKind, number> = {
  take: 1300,
  buy: 1500,
  reserve: 1400,
  refill: 900,
  discard: 1200,
  order: 2200,
  final: 2200,
  pass: 1000,
  turn: 900,
  end: 2400,
};
export const SPEED_FACTOR: Record<Speed, number> = { normal: 1, fast: 0.35, none: 0 };

export function buildSteps(events: GameEvent[], speed: Speed): Step[] {
  if (speed === 'none') return [];
  const steps: Step[] = [];
  const push = (kind: StepKind, e: GameEvent) => steps.push({ kind, ms: BASE_MS[kind], events: [e] });
  for (const e of events) {
    const last = steps[steps.length - 1];
    switch (e.type) {
      case 'TOKENS_TAKEN':
        push('take', e);
        break;
      case 'TOKENS_PAID':
        push('buy', e);
        break;
      case 'CARD_BOUGHT':
        // 払ったコマと同じコマにする
        if (last && last.kind === 'buy' && !last.events.some((x) => x.type !== 'TOKENS_PAID')) last.events.push(e);
        else push('buy', e);
        break;
      case 'CARD_RESERVED':
        push('reserve', e);
        break;
      case 'MARKET_REFILLED':
        push('refill', e);
        break;
      case 'TOKENS_DISCARDED':
        push('discard', e);
        break;
      case 'ORDER_RECEIVED':
        push('order', e);
        break;
      case 'FINAL_ROUND':
        push('final', e);
        break;
      case 'PASSED':
        push('pass', e);
        break;
      case 'TURN_STARTED':
        push('turn', e);
        break;
      case 'GAME_OVER':
        push('end', e);
        break;
      // MUST_DISCARD / MUST_CHOOSE_ORDER は選ぶ画面を出すだけ（コマにしない）
    }
  }
  for (const s of steps) s.ms = Math.round(s.ms * SPEED_FACTOR[speed]);
  return steps;
}

// ---------------------------------------------------------------- 画面に出す状態

type Replayed = Pick<GameState, 'players' | 'bank' | 'market' | 'decks' | 'orders' | 'current'>;

function add(t: TokenCounts, d: Partial<TokenCounts>, sign: 1 | -1): void {
  for (const k of TOKENS) t[k] += sign * (d[k] ?? 0);
}

function applyEvent(v: Replayed, e: GameEvent): void {
  switch (e.type) {
    case 'TOKENS_TAKEN':
      add(v.bank, e.tokens, -1);
      add(v.players[e.player].tokens, e.tokens, 1);
      break;
    case 'TOKENS_PAID':
    case 'TOKENS_DISCARDED':
      add(v.players[e.player].tokens, e.tokens, -1);
      add(v.bank, e.tokens, 1);
      break;
    case 'CARD_RESERVED': {
      const p = v.players[e.player];
      if (e.from.kind === 'market') v.market[e.from.level - 1][e.from.slot] = null;
      if (e.from.kind === 'deck') v.decks[e.from.level - 1].pop();
      p.reserved.push({ cardId: e.cardId, hidden: e.hidden });
      if (e.opal) {
        v.bank.opal--;
        p.tokens.opal++;
      }
      break;
    }
    case 'CARD_BOUGHT': {
      const p = v.players[e.player];
      if (e.from.kind === 'market') v.market[e.from.level - 1][e.from.slot] = null;
      if (e.from.kind === 'reserved') p.reserved = p.reserved.filter((r) => r.cardId !== e.cardId);
      p.cards.push(e.cardId);
      break;
    }
    case 'MARKET_REFILLED':
      v.market[e.level - 1][e.slot] = e.cardId;
      if (e.cardId) v.decks[e.level - 1].pop();
      break;
    case 'ORDER_RECEIVED':
      v.orders = v.orders.filter((id) => id !== e.orderId);
      v.players[e.player].orders.push(e.orderId);
      break;
    case 'TURN_STARTED':
      v.current = e.player;
      break;
  }
}

/**
 * steps[0..index] まで（index のコマは「再生中」として結果を先に反映）進めたときの画面の状態。
 * index が steps.length 以上なら to をそのまま返す。
 * フェーズ・ログ・選択待ちは、再生が終わるまで from のまま（先に結果を見せない）。
 */
export function viewAt(from: GameState, to: GameState, steps: Step[], index: number): GameState {
  if (index >= steps.length) return to;
  const v: GameState = JSON.parse(JSON.stringify(from));
  // 再生中は「選ぶ画面」を出さない
  v.phase = from.phase === 'gameOver' ? 'gameOver' : 'action';
  for (let i = 0; i <= index; i++) for (const e of steps[i].events) applyEvent(v, e);
  return v;
}

/** すべてのイベントを再生した結果（テスト用：to と一致するはず） */
export function replayAll(from: GameState, events: GameEvent[]): Replayed {
  const v: Replayed = JSON.parse(
    JSON.stringify({
      players: from.players,
      bank: from.bank,
      market: from.market,
      decks: from.decks,
      orders: from.orders,
      current: from.current,
    }),
  );
  for (const e of events) applyEvent(v, e);
  return v;
}

// ---------------------------------------------------------------- 一言キャプション

function gemList(t: Partial<TokenCounts>): string {
  return TOKENS.filter((k) => (t[k] ?? 0) > 0)
    .map((k) => (t[k]! > 1 ? `${GEM_NAMES[k]}×${t[k]}` : GEM_NAMES[k]))
    .join('・');
}

/** 再生中のコマの一言（例：「ハルがルビー・トパーズをとった」） */
export function caption(step: Step, state: GameState): string {
  const name = (i: number) => state.players[i]?.name ?? '';
  const e = step.events.find((x) => x.type !== 'TOKENS_PAID') ?? step.events[0];
  switch (e.type) {
    case 'TOKENS_TAKEN':
      return `${name(e.player)}が${gemList(e.tokens)}をとった`;
    case 'TOKENS_PAID':
    case 'CARD_BOUGHT':
      return `${name(e.player)}が「${CARDS[e.cardId].name}」を作った`;
    case 'CARD_RESERVED':
      return e.hidden
        ? `${name(e.player)}がLv${CARDS[e.cardId].level}の山から予約した`
        : `${name(e.player)}が「${CARDS[e.cardId].name}」を予約した`;
    case 'MARKET_REFILLED':
      return e.cardId ? `新しいカードが並んだ` : `Lv${e.level}の山がなくなった`;
    case 'TOKENS_DISCARDED':
      return `${name(e.player)}が${gemList(e.tokens)}を戻した`;
    case 'ORDER_RECEIVED':
      return `${name(e.player)}が特別注文「${ORDERS[e.orderId].name}」を受けた！ +3点`;
    case 'FINAL_ROUND':
      return `${name(e.player)}が15点に届いた！ この回で終わり`;
    case 'PASSED':
      return `${name(e.player)}はパスした`;
    case 'TURN_STARTED':
      return `${name(e.player)}の番`;
    case 'GAME_OVER':
      return 'ゲーム終了';
    default:
      return '';
  }
}

/** そのコマで動いたカード（光らせる） */
export function stepCards(step: Step): string[] {
  const out: string[] = [];
  for (const e of step.events) {
    if (e.type === 'CARD_BOUGHT' || e.type === 'CARD_RESERVED') out.push(e.cardId);
    if (e.type === 'MARKET_REFILLED' && e.cardId) out.push(e.cardId);
  }
  return out;
}

/** そのコマで動いた人（欄を光らせる） */
export function stepPlayer(step: Step): number | null {
  for (const e of step.events) if ('player' in e) return e.player;
  return null;
}
