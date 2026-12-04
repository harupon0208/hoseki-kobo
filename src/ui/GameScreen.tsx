// ゲーム画面（SPEC 6.2・6.3）。スマホは下のタブで切り替え、768px 以上は全部を並べる。
import { useEffect, useMemo, useState } from 'react';
import { CARDS } from '../game/cards';
import {
  canAfford,
  computeWinners,
  differentCount,
  isValidAction,
  payment,
  points,
  shortfall,
  tokenTotal as total,
} from '../game/engine';
import { MAX_RESERVED, MAX_TOKENS, WIN_POINTS } from '../game/state';
import { GEMS, GEM_NAMES, TOKENS } from '../game/types';
import type { Action, GameState, Gem as GemKind, Level, Token, TokenCounts } from '../game/types';
import type { NetInfo } from '../net/stats';
import { Gem } from './gems/Gem';
import { NetBadge, NetSheet } from './NetBadge';
import { CardBack, CardView, Holdings, OrderTile, PlayerHead, Sheet, gemsText } from './parts';
import type { Settings } from './settings';
import type { Speed } from './timeline';

type Tab = 'market' | 'me' | 'others' | 'log';
const TABS: { id: Tab; label: string }[] = [
  { id: 'market', label: '市場' },
  { id: 'me', label: '自分' },
  { id: 'others', label: '相手' },
  { id: 'log', label: 'ログ' },
];

type Pick =
  | { kind: 'market'; level: Level; slot: number }
  | { kind: 'deck'; level: Level }
  | { kind: 'reserved'; index: number };

export interface GameScreenProps {
  view: GameState;
  /** 画面を見ている人の席（全員 CPU なら null） */
  me: number | null;
  /** 今、操作できるか（自分の番で、再生中でない） */
  canAct: boolean;
  /** 再生中の一言 */
  caption: string | null;
  /** 光らせるカード・人 */
  flashCards: string[];
  flashPlayer: number | null;
  /** CPU が考え中 */
  thinking: boolean;
  /** オンラインの友達：操作を送って返事を待っている */
  waiting?: boolean;
  onAction: (a: Action) => void;
  onSkip: () => void;
  settings: Settings;
  onSettings: (s: Settings) => void;
  /** タイトルへ（オンラインでは部屋を出る） */
  onTitle: () => void;
  /** 同じ顔ぶれでもう一度（オンラインではなし） */
  onRematch?: () => void;
  online?: 'host' | 'guest' | null;
  /** 通信が切れている人の席 */
  offline?: number[];
  net?: NetInfo | null;
}

export function GameScreen(props: GameScreenProps) {
  const { view, me, canAct, onAction } = props;
  const [tab, setTab] = useState<Tab>('market');
  const [sel, setSel] = useState<GemKind[]>([]);
  const [hint, setHint] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [menu, setMenu] = useState(false);
  const [netOpen, setNetOpen] = useState(false);
  const offline = props.offline ?? [];

  // 手番が変わったら選んでいたものを消す
  useEffect(() => {
    setSel([]);
    setPick(null);
    setHint(null);
  }, [view.current, view.turn]);

  const meP = me !== null ? view.players[me] : null;
  const currentP = view.players[view.current];

  // ---------------------------------------------------------- 宝石を選ぶ
  const tapGem = (g: Token) => {
    if (!canAct || view.phase !== 'action') return;
    if (g === 'opal') {
      setHint('オパールは、カードを予約したときにだけもらえます');
      return;
    }
    const count = sel.filter((x) => x === g).length;
    const double = sel.length === 2 && sel[0] === sel[1];
    setHint(null);
    if (count === 2) setSel([]);
    else if (count === 1) {
      // 選んでいる色をもう一度タップ → 同じ色を2つ（ほかに選んでいた色は外す）
      if (view.bank[g] >= 4) setSel([g, g]);
      else {
        setSel(sel.filter((x) => x !== g));
        setHint(`同じ色を2つとれるのは、場に4個以上あるときだけです（${GEM_NAMES[g]}は残り${view.bank[g]}個）`);
      }
    } else if (view.bank[g] <= 0) setHint(`${GEM_NAMES[g]}は場に残っていません`);
    else if (double) setSel([g]);
    else if (sel.length >= 3) setHint('ちがう色の宝石は3つまでです');
    else setSel([...sel, g]);
  };
  const takeAction: Action | null =
    me === null || sel.length === 0
      ? null
      : sel.length === 2 && sel[0] === sel[1]
        ? { type: 'TAKE_SAME', playerId: me, gem: sel[0] }
        : { type: 'TAKE_DIFFERENT', playerId: me, gems: sel };
  const takeOk = !!takeAction && canAct && isValidAction(view, takeAction);
  const need = differentCount(view);
  let selText = 'ちがう色を3つ、または同じ色を2回タップで2つ';
  if (sel.length > 0) {
    const names = sel.length === 2 && sel[0] === sel[1] ? `${GEM_NAMES[sel[0]]}×2` : sel.map((g) => GEM_NAMES[g]).join('・');
    selText = `選択中：${names}`;
    if (!(sel.length === 2 && sel[0] === sel[1])) {
      if (sel.length < need) selText += `（あと${need - sel.length}つ）`;
      if (sel.length === 1 && view.bank[sel[0]] >= 4) selText += '／もう一度タップで同じ色を2つ';
    }
  }

  const doTake = () => {
    if (!takeAction || !takeOk) return;
    onAction(takeAction);
    setSel([]);
  };

  // ---------------------------------------------------------- カードを選ぶ
  const openPick = (p: Pick) => {
    if (!canAct || view.phase !== 'action') return;
    setPick(p);
  };
  const pickCard = (p: Pick): string | null => {
    if (p.kind === 'market') return view.market[p.level - 1][p.slot];
    if (p.kind === 'reserved') return meP?.reserved[p.index]?.cardId ?? null;
    return null;
  };

  const affordableIds = useMemo(() => {
    const out = new Set<string>();
    if (!meP || !canAct || view.phase !== 'action') return out;
    for (const row of view.market) for (const c of row) if (c && canAfford(meP, CARDS[c])) out.add(c);
    for (const r of meP.reserved) if (canAfford(meP, CARDS[r.cardId])) out.add(r.cardId);
    return out;
  }, [view, meP, canAct]);

  // ---------------------------------------------------------- 見出し
  const finalNote = view.finalRound && view.phase !== 'gameOver';
  let status: string;
  if (props.caption) status = props.caption;
  else if (view.phase === 'gameOver') status = 'ゲーム終了';
  else if (canAct) status = view.phase === 'action' ? 'あなたの番：宝石をとるか、カードを選んでください' : 'あなたの番';
  else if (props.waiting) status = '送っています…';
  else if (props.thinking) status = `${currentP.name}が考え中…`;
  else if (offline.includes(currentP.id)) status = `${currentP.name}の番（通信が切れています。戻るのを待っています）`;
  else status = `${currentP.name}の番`;

  const sparkleClass = props.settings.sparkle ? '' : ' still';

  return (
    <div className={`game${sparkleClass}`} data-testid="table">
      <header className="topbar">
        <span className="brand">宝石工房</span>
        <span className="turn-badge" data-testid="turn">
          {view.phase === 'gameOver' ? '終了' : `${currentP.name}の番`}
          {finalNote && <span className="final-tag">最終ラウンド</span>}
        </span>
        {meP && (
          <span className="my-points" data-testid="my-points">
            <b>{points(meP)}</b>/{WIN_POINTS}点
          </span>
        )}
        {props.net && <NetBadge net={props.net} onClick={() => setNetOpen(true)} />}
        <button type="button" className="icon-btn" aria-label="設定" onClick={() => setMenu(true)}>
          ⚙
        </button>
      </header>

      {props.caption ? (
        <button type="button" className="statusbar playing" data-testid="status" onClick={props.onSkip} aria-live="polite">
          {status}
        </button>
      ) : (
        <div className={`statusbar${canAct ? ' mine' : ''}`} data-testid="status" role="status">
          {status}
          {props.thinking && <span className="dots" aria-hidden="true" />}
        </div>
      )}

      <main className="panes">
        {/* ---------------- 市場 ---------------- */}
        <section className={`pane pane-market${tab === 'market' ? ' active' : ''}`} aria-label="市場">
          <div className="orders-row" aria-label="特別注文">
            {view.orders.map((id) => (
              <OrderTile key={id} orderId={id} />
            ))}
            {view.orders.length === 0 && <p className="muted small">特別注文はもう残っていません</p>}
          </div>

          {[3, 2, 1].map((lv) => {
            const level = lv as Level;
            const deck = view.decks[level - 1];
            return (
              <div className="level-row" key={level} data-level={level}>
                <div className="level-side">
                  {deck.length > 0 ? (
                    <CardBack
                      level={level}
                      count={deck.length}
                      label={`Lv${level}の山（残り${deck.length}枚）`}
                      onClick={canAct && view.phase === 'action' ? () => openPick({ kind: 'deck', level }) : undefined}
                    />
                  ) : (
                    <div className="card empty-deck" aria-label={`Lv${level}の山はもうありません`}>
                      ×
                    </div>
                  )}
                </div>
                <div className="level-cards">
                  {view.market[level - 1].map((c, slot) =>
                    c ? (
                      <CardView
                        key={c}
                        cardId={c}
                        affordable={affordableIds.has(c)}
                        flash={props.flashCards.includes(c)}
                        onClick={canAct && view.phase === 'action' ? () => openPick({ kind: 'market', level, slot }) : undefined}
                      />
                    ) : (
                      <div key={`empty-${slot}`} className="card empty" aria-label="空き" />
                    ),
                  )}
                </div>
              </div>
            );
          })}

          <div className="tray" aria-label="宝石置き場">
            {TOKENS.map((k) => {
              const n = sel.filter((x) => x === k).length;
              return (
                <button
                  type="button"
                  key={k}
                  className={`slot${n ? ' selected' : ''}${view.bank[k] === 0 ? ' gone' : ''}`}
                  aria-pressed={n > 0}
                  aria-label={`${GEM_NAMES[k]}（残り${view.bank[k]}個）`}
                  data-gem={k}
                  onClick={() => tapGem(k)}
                >
                  <span className="slot-count">{view.bank[k]}</span>
                  <Gem kind={k} className="slot-gem" />
                  {n > 0 && <span className="slot-pick">{n === 2 ? '×2' : '✓'}</span>}
                  <span className="slot-name">{GEM_NAMES[k]}</span>
                </button>
              );
            })}
          </div>
          {canAct && view.phase === 'action' && (
            <div className="takebar">
              <p className="take-text">{hint ?? selText}</p>
              <button type="button" className="btn gold" disabled={!takeOk} onClick={doTake}>
                とる
              </button>
            </div>
          )}
        </section>

        {/* ---------------- 自分 ---------------- */}
        <section className={`pane pane-me${tab === 'me' ? ' active' : ''}`} aria-label="自分">
          {meP ? (
            <MyArea
              view={view}
              me={me!}
              canAct={canAct}
              flash={props.flashPlayer === me}
              affordable={affordableIds}
              onReserved={(index) => openPick({ kind: 'reserved', index })}
            />
          ) : (
            <p className="muted">CPU どうしの対戦を見ています</p>
          )}
        </section>

        {/* ---------------- 相手 ---------------- */}
        <section className={`pane pane-others${tab === 'others' ? ' active' : ''}`} aria-label="相手">
          {view.players
            .filter((p) => p.id !== me)
            .map((p) => (
              <div
                key={p.id}
                className={`player-box${p.id === view.current && view.phase !== 'gameOver' ? ' current' : ''}${props.flashPlayer === p.id ? ' flash' : ''}`}
                data-testid={`player-${p.id}`}
              >
                <PlayerHead player={p} active={p.id === view.current && view.phase !== 'gameOver'} offline={offline.includes(p.id)} />
                <Holdings player={p} compact />
                <div className="other-extra">
                  <span className="muted small">
                    宝石 {total(p.tokens)}/{MAX_TOKENS}
                  </span>
                  <span className="reserved-mini" aria-label={`予約 ${p.reserved.length}枚`}>
                    予約
                    {p.reserved.length === 0 && <span className="muted small"> なし</span>}
                    {p.reserved.map((r, i) =>
                      r.hidden ? (
                        <span key={i} className={`mini-back lv${CARDS[r.cardId].level}`}>
                          {['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][CARDS[r.cardId].level]}
                        </span>
                      ) : (
                        <span key={i} className="mini-card">
                          <Gem kind={CARDS[r.cardId].bonus} plain className="ic" />
                          {CARDS[r.cardId].points > 0 && <b>{CARDS[r.cardId].points}</b>}
                        </span>
                      ),
                    )}
                  </span>
                  {p.orders.length > 0 && <span className="small">特別注文 {p.orders.length}</span>}
                </div>
              </div>
            ))}
        </section>

        {/* ---------------- ログ ---------------- */}
        <section className={`pane pane-log${tab === 'log' ? ' active' : ''}`} aria-label="ログ">
          <ol className="log" data-testid="log">
            {[...view.log].reverse().map((e, i) => (
              <li key={view.log.length - i}>
                <span className="log-turn">{e.turn}</span>
                {e.text}
              </li>
            ))}
          </ol>
        </section>
      </main>

      <nav className="tabs" aria-label="画面の切り替え">
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            className={tab === t.id ? 'active' : ''}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'me' && meP && meP.reserved.some((r) => affordableIds.has(r.cardId)) && <span className="tab-dot" />}
          </button>
        ))}
      </nav>

      {/* ---------------- カードのメニュー ---------------- */}
      {pick && meP && canAct && view.phase === 'action' && (
        <PickSheet view={view} me={me!} pick={pick} cardId={pickCard(pick)} onClose={() => setPick(null)} onAction={(a) => {
          setPick(null);
          onAction(a);
        }} />
      )}

      {/* ---------------- 宝石を戻す・特別注文を選ぶ ---------------- */}
      {canAct && view.phase === 'discard' && meP && <DiscardPanel view={view} me={me!} onAction={onAction} />}
      {canAct && view.phase === 'chooseOrder' && (
        <div className="panel-backdrop">
          <div className="panel" role="dialog" aria-label="特別注文を選ぶ">
            <h2>特別注文を1つ選んでください</h2>
            <p className="muted small">条件を満たした注文が2つ以上あります。受けられるのは1手番に1つです。</p>
            <div className="orders-row big">
              {view.pendingOrders.map((id) => (
                <OrderTile key={id} orderId={id} onClick={() => onAction({ type: 'CHOOSE_ORDER', playerId: me!, orderId: id })} />
              ))}
            </div>
          </div>
        </div>
      )}

      {view.phase === 'gameOver' && !props.caption && (
        <GameOver view={view} me={me} online={!!props.online} onTitle={props.onTitle} onRematch={props.onRematch} />
      )}

      {netOpen && props.net && <NetSheet net={props.net} onClose={() => setNetOpen(false)} />}

      {menu && (
        <SettingsMenu
          settings={props.settings}
          onChange={props.onSettings}
          online={!!props.online}
          onClose={() => setMenu(false)}
          onTitle={() => {
            setMenu(false);
            props.onTitle();
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- 自分の欄

function MyArea({
  view,
  me,
  canAct,
  flash,
  affordable,
  onReserved,
}: {
  view: GameState;
  me: number;
  canAct: boolean;
  flash: boolean;
  affordable: Set<string>;
  onReserved: (index: number) => void;
}) {
  const p = view.players[me];
  const t = total(p.tokens);
  return (
    <div className={`player-box mine${flash ? ' flash' : ''}`} data-testid={`player-${me}`}>
      <PlayerHead player={p} active={view.current === me && view.phase !== 'gameOver'} me />
      <div className="me-stats">
        <span>
          宝石 <b data-testid="my-token-total">{t}</b>/{MAX_TOKENS}
        </span>
        <span>カード {p.cards.length}枚</span>
      </div>
      <Holdings player={p} />
      <p className="muted small legend">数字＝持っている宝石、＋＝買ったカードの割引</p>
      <h3 className="sub">予約しているカード（{p.reserved.length}/{MAX_RESERVED}）</h3>
      <div className="reserved-row">
        {p.reserved.map((r, i) => (
          <CardView
            key={r.cardId}
            cardId={r.cardId}
            affordable={affordable.has(r.cardId)}
            onClick={canAct && view.phase === 'action' ? () => onReserved(i) : undefined}
          />
        ))}
        {Array.from({ length: MAX_RESERVED - p.reserved.length }, (_, i) => (
          <div key={`e${i}`} className="card empty" aria-label="空き" />
        ))}
      </div>
      {p.orders.length > 0 && (
        <>
          <h3 className="sub">受けた特別注文</h3>
          <div className="orders-row">
            {p.orders.map((id) => (
              <OrderTile key={id} orderId={id} done />
            ))}
          </div>
        </>
      )}
      {p.cards.length > 0 && (
        <>
          <h3 className="sub">作ったジュエリー</h3>
          <div className="made-list">
            {GEMS.map((g) => {
              const list = p.cards.filter((id) => CARDS[id].bonus === g);
              if (list.length === 0) return null;
              return (
                <div key={g} className="made-col">
                  {list.map((id) => (
                    <span key={id} className="made-item" title={CARDS[id].name}>
                      <Gem kind={g} plain className="ic" />
                      {CARDS[id].points > 0 && <b>{CARDS[id].points}</b>}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- カードを選んだときのメニュー

function PickSheet({
  view,
  me,
  pick,
  cardId,
  onClose,
  onAction,
}: {
  view: GameState;
  me: number;
  pick: Pick;
  cardId: string | null;
  onClose: () => void;
  onAction: (a: Action) => void;
}) {
  const p = view.players[me];
  const reserveFull = p.reserved.length >= MAX_RESERVED;
  const opalNote = view.bank.opal > 0 ? '（オパールを1個もらう）' : '（オパールはもう残っていない）';

  if (pick.kind === 'deck') {
    const n = view.decks[pick.level - 1].length;
    return (
      <Sheet title={`Lv${pick.level}の山`} onClose={onClose}>
        <p>
          山のいちばん上のカードを、見ずに予約します{opalNote}。残り{n}枚。
        </p>
        {reserveFull && <p className="warn">予約は{MAX_RESERVED}枚までです</p>}
        <div className="sheet-actions">
          <button
            type="button"
            className="btn gold"
            disabled={reserveFull}
            onClick={() => onAction({ type: 'RESERVE', playerId: me, from: { kind: 'deck', level: pick.level } })}
          >
            予約する
          </button>
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
        </div>
      </Sheet>
    );
  }
  if (!cardId) return null;
  const c = CARDS[cardId];
  const pay = payment(p, c);
  const short = shortfall(p, c);
  const buy: Action =
    pick.kind === 'market'
      ? { type: 'BUY', playerId: me, from: { kind: 'market', level: pick.level, slot: pick.slot } }
      : { type: 'BUY', playerId: me, from: { kind: 'reserved', index: pick.index } };
  return (
    <Sheet title={c.name} onClose={onClose}>
      <div className="sheet-card">
        <CardView cardId={cardId} />
        <div className="sheet-info">
          <p className="sheet-kind">
            {c.kind}・Lv{c.level}
          </p>
          <p>
            <b>{c.points}点</b>・買うと<Gem kind={c.bonus} plain className="ic" />
            {GEM_NAMES[c.bonus]}1個分がずっと割引
          </p>
          <p className="small">
            必要：
            {GEMS.filter((g) => c.cost[g] > 0)
              .map((g) => `${GEM_NAMES[g]}${c.cost[g]}`)
              .join('・')}
          </p>
          {pay ? (
            <p className="small ok" data-testid="pay">
              払う：{gemsText(pay)}
            </p>
          ) : (
            <p className="small warn">宝石があと{short}個足りません</p>
          )}
        </div>
      </div>
      <div className="sheet-actions">
        <button type="button" className="btn gold" disabled={!pay} onClick={() => onAction(buy)}>
          買う
        </button>
        {pick.kind === 'market' && (
          <button
            type="button"
            className="btn"
            disabled={reserveFull}
            onClick={() => onAction({ type: 'RESERVE', playerId: me, from: { kind: 'market', level: pick.level, slot: pick.slot } })}
          >
            予約する
          </button>
        )}
        <button type="button" className="btn ghost" onClick={onClose}>
          やめる
        </button>
      </div>
      {pick.kind === 'market' && (
        <p className="muted small">予約すると手元に置けます{opalNote}。{reserveFull ? `予約は${MAX_RESERVED}枚までです。` : ''}</p>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------- 宝石を戻す

function DiscardPanel({ view, me, onAction }: { view: GameState; me: number; onAction: (a: Action) => void }) {
  const p = view.players[me];
  const excess = total(p.tokens) - MAX_TOKENS;
  const [back, setBack] = useState<Partial<TokenCounts>>({});
  const sum = TOKENS.reduce((n, k) => n + (back[k] ?? 0), 0);
  const change = (k: Token, d: number) => {
    const n = Math.max(0, Math.min(p.tokens[k], (back[k] ?? 0) + d));
    setBack({ ...back, [k]: n });
  };
  return (
    <div className="panel-backdrop">
      <div className="panel" role="dialog" aria-label="宝石を戻す">
        <h2>宝石が10個を超えました</h2>
        <p>
          あと<b>{excess}個</b>戻してください（選んだ数：{sum}）
        </p>
        <div className="discard-list">
          {TOKENS.filter((k) => p.tokens[k] > 0).map((k) => (
            <div key={k} className="discard-row">
              <Gem kind={k} plain className="ic big" />
              <span className="discard-name">
                {GEM_NAMES[k]}（{p.tokens[k]}個）
              </span>
              <button type="button" className="step" aria-label={`${GEM_NAMES[k]}を戻す数を減らす`} onClick={() => change(k, -1)}>
                −
              </button>
              <span className="discard-n" data-testid={`discard-${k}`}>
                {back[k] ?? 0}
              </span>
              <button
                type="button"
                className="step"
                aria-label={`${GEM_NAMES[k]}を戻す数を増やす`}
                disabled={sum >= excess}
                onClick={() => change(k, 1)}
              >
                ＋
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn gold wide"
          disabled={sum !== excess}
          onClick={() => {
            const tokens: Partial<TokenCounts> = {};
            for (const k of TOKENS) if (back[k]) tokens[k] = back[k];
            onAction({ type: 'DISCARD', playerId: me, tokens });
          }}
        >
          戻す
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 終わり

function GameOver({
  view,
  me,
  online,
  onTitle,
  onRematch,
}: {
  view: GameState;
  me: number | null;
  online: boolean;
  onTitle: () => void;
  onRematch?: () => void;
}) {
  const winners = view.winners.length ? view.winners : computeWinners(view);
  const ranked = [...view.players].sort((a, b) => points(b) - points(a) || a.cards.length - b.cards.length);
  const iWon = me !== null && winners.includes(me);
  return (
    <div className="panel-backdrop">
      <div className="panel gameover" role="dialog" aria-label="結果">
        <h2>{iWon ? 'あなたの勝ち！' : `${winners.map((i) => view.players[i].name).join('と')}の勝ち`}</h2>
        <ol className="ranking">
          {ranked.map((p) => (
            <li key={p.id} className={winners.includes(p.id) ? 'win' : ''}>
              <span className="rank-name">
                {winners.includes(p.id) && <span aria-label="勝ち">👑 </span>}
                {p.name}
              </span>
              <span className="rank-pts">{points(p)}点</span>
              <span className="muted small">カード{p.cards.length}枚・注文{p.orders.length}</span>
            </li>
          ))}
        </ol>
        <p className="muted small">同点のときは、買ったカードが少ない人の勝ち</p>
        <div className="sheet-actions">
          {onRematch && (
            <button type="button" className="btn gold" onClick={onRematch}>
              同じ顔ぶれでもう一度
            </button>
          )}
          <button type="button" className={`btn${onRematch ? '' : ' gold'}`} onClick={onTitle}>
            {online ? '部屋を出てタイトルへ' : 'タイトルへ'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 設定

const SPEED_LABELS: { id: Speed; label: string }[] = [
  { id: 'normal', label: 'ふつう' },
  { id: 'fast', label: 'はやい' },
  { id: 'none', label: 'なし' },
];

function SettingsMenu({
  settings,
  onChange,
  online,
  onClose,
  onTitle,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
  online: boolean;
  onClose: () => void;
  onTitle: () => void;
}) {
  return (
    <Sheet title="設定" onClose={onClose}>
      <div className="setting">
        <span>アニメーションの速さ</span>
        <div className="seg" role="radiogroup" aria-label="アニメーションの速さ">
          {SPEED_LABELS.map((s) => (
            <button
              type="button"
              key={s.id}
              role="radio"
              aria-checked={settings.speed === s.id}
              className={settings.speed === s.id ? 'on' : ''}
              onClick={() => onChange({ ...settings, speed: s.id })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <label className="setting" htmlFor="sparkle">
        <span>宝石のきらめき</span>
        <input
          id="sparkle"
          type="checkbox"
          checked={settings.sparkle}
          onChange={(e) => onChange({ ...settings, sparkle: e.target.checked })}
        />
      </label>
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onTitle}>
          {online ? '部屋を出る' : 'タイトルに戻る（続きから遊べます）'}
        </button>
        <button type="button" className="btn ghost" onClick={onClose}>
          閉じる
        </button>
      </div>
    </Sheet>
  );
}
