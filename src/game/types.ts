// ゲームで使う型。ルールの本体は engine.ts。

/** 5色の宝石（場からとれるもの） */
export type Gem = 'ruby' | 'sapphire' | 'emerald' | 'amethyst' | 'topaz';
/** 手持ちにできるもの（5色＋何にでもなるオパール） */
export type Token = Gem | 'opal';

export const GEMS: readonly Gem[] = ['ruby', 'sapphire', 'emerald', 'amethyst', 'topaz'];
export const TOKENS: readonly Token[] = [...GEMS, 'opal'];

export const GEM_NAMES: Record<Token, string> = {
  ruby: 'ルビー',
  sapphire: 'サファイア',
  emerald: 'エメラルド',
  amethyst: 'アメジスト',
  topaz: 'トパーズ',
  opal: 'オパール',
};

export type GemCounts = Record<Gem, number>;
export type TokenCounts = Record<Token, number>;

export type Level = 1 | 2 | 3;
export const LEVELS: readonly Level[] = [1, 2, 3];

export interface CardDef {
  id: string;
  level: Level;
  /** 買うとずっと割引になる宝石 */
  bonus: Gem;
  points: number;
  /** 必要な宝石（割引の前） */
  cost: GemCounts;
  /** 作品の名前（例：木苺のピアス） */
  name: string;
  /** ジュエリーの種類（例：ピアス） */
  kind: string;
}

export interface OrderDef {
  id: string;
  name: string;
  /** 必要な割引（買ったカード）の数 */
  need: Partial<GemCounts>;
  points: number;
}

export interface Reserved {
  cardId: string;
  /** 山から見ずに予約したもの（相手には裏向き） */
  hidden: boolean;
}

export interface Player {
  id: number;
  name: string;
  isHuman: boolean;
  /** オンラインでの席の持ち主（ホストは 'host'） */
  owner?: string;
  tokens: TokenCounts;
  /** 買ったカード（古い順） */
  cards: string[];
  reserved: Reserved[];
  /** 受けた特別注文 */
  orders: string[];
}

/**
 * action：手番の行動を待っている
 * discard：宝石が10個を超えたので戻すのを待っている
 * chooseOrder：特別注文を2枚以上満たしたので選ぶのを待っている
 * gameOver：終わり
 */
export type Phase = 'action' | 'discard' | 'chooseOrder' | 'gameOver';

export interface LogEntry {
  turn: number;
  text: string;
}

export interface GameState {
  players: Player[];
  current: number;
  /** 最初の手番の人（最終ラウンドの終わりを決める） */
  firstPlayer: number;
  phase: Phase;
  /** 場の宝石 */
  bank: TokenCounts;
  /** 山札。decks[0] が Lv1。末尾がいちばん上 */
  decks: string[][];
  /** 表のカード。market[0] が Lv1 の4枚。空きは null */
  market: (string | null)[][];
  /** まだ受けられる特別注文 */
  orders: string[];
  /** chooseOrder のときに選べる特別注文 */
  pendingOrders: string[];
  /** 誰かが15点に届いた */
  finalRound: boolean;
  /** 続けてパスした人数（全員パスが続いたら終わり） */
  passStreak: number;
  /** 何手番目か（1から） */
  turn: number;
  /** 勝った人（gameOver のとき） */
  winners: number[];
  log: LogEntry[];
}

/** カードの場所 */
export type CardSource =
  | { kind: 'market'; level: Level; slot: number }
  | { kind: 'deck'; level: Level }
  | { kind: 'reserved'; index: number };

export type Action =
  | { type: 'TAKE_DIFFERENT'; playerId: number; gems: Gem[] }
  | { type: 'TAKE_SAME'; playerId: number; gem: Gem }
  | { type: 'RESERVE'; playerId: number; from: Extract<CardSource, { kind: 'market' | 'deck' }> }
  | { type: 'BUY'; playerId: number; from: Extract<CardSource, { kind: 'market' | 'reserved' }> }
  | { type: 'PASS'; playerId: number }
  | { type: 'DISCARD'; playerId: number; tokens: Partial<TokenCounts> }
  | { type: 'CHOOSE_ORDER'; playerId: number; orderId: string };

export type ActionType = Action['type'];

/** 何が起きたか（画面の演出の台本） */
export type GameEvent =
  | { type: 'TURN_STARTED'; player: number }
  | { type: 'TOKENS_TAKEN'; player: number; tokens: Partial<TokenCounts> }
  | { type: 'TOKENS_PAID'; player: number; tokens: Partial<TokenCounts>; cardId: string }
  | { type: 'TOKENS_DISCARDED'; player: number; tokens: Partial<TokenCounts> }
  | { type: 'CARD_RESERVED'; player: number; cardId: string; from: CardSource; hidden: boolean; opal: boolean }
  | { type: 'CARD_BOUGHT'; player: number; cardId: string; from: CardSource }
  | { type: 'MARKET_REFILLED'; level: Level; slot: number; cardId: string | null }
  | { type: 'PASSED'; player: number }
  | { type: 'MUST_DISCARD'; player: number; count: number }
  | { type: 'MUST_CHOOSE_ORDER'; player: number; orderIds: string[] }
  | { type: 'ORDER_RECEIVED'; player: number; orderId: string }
  | { type: 'FINAL_ROUND'; player: number }
  | { type: 'GAME_OVER'; winners: number[] };

export interface ActionResult {
  state: GameState;
  events: GameEvent[];
}

export type Rng = () => number;

export interface SeatConfig {
  name: string;
  isHuman: boolean;
  owner?: string;
}

export interface GameConfig {
  seats: SeatConfig[];
}
