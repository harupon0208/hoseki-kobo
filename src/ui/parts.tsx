// 画面の小さな部品：カード・特別注文・宝石の数・人の欄・下から出るメニュー。
import type { ReactNode } from 'react';
import { CARDS, ORDERS } from '../game/cards';
import { bonuses, points } from '../game/engine';
import { GEMS, GEM_NAMES, TOKENS } from '../game/types';
import type { Gem as GemKind, Level, Player, TokenCounts } from '../game/types';
import { Gem, JewelryArt } from './gems/Gem';

const ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ'];

export function CardView({
  cardId,
  affordable,
  flash,
  onClick,
  label,
}: {
  cardId: string;
  affordable?: boolean;
  flash?: boolean;
  onClick?: () => void;
  label?: string;
}) {
  const c = CARDS[cardId];
  const cost = GEMS.filter((g) => c.cost[g] > 0);
  const body = (
    <>
      <div className="card-head">
        <span className="card-pts">{c.points || ''}</span>
        <span className="card-lv">{ROMAN[c.level]}</span>
        <span className="card-bonus">
          <Gem kind={c.bonus} />
        </span>
      </div>
      <JewelryArt cardId={cardId} />
      <ul className="card-cost" aria-label="必要な宝石">
        {cost.map((g) => (
          <li key={g} className={`cost-${g}`}>
            <Gem kind={g} plain className="ic" />
            {c.cost[g]}
          </li>
        ))}
      </ul>
      {affordable && <span className="card-chip">買える</span>}
    </>
  );
  const cls = `card lv${c.level}${affordable ? ' affordable' : ''}${flash ? ' flash' : ''}`;
  const aria =
    label ??
    `${c.name}（${c.kind}・${c.points}点・${GEM_NAMES[c.bonus]}の割引）必要：${cost.map((g) => `${GEM_NAMES[g]}${c.cost[g]}`).join('・')}`;
  if (onClick)
    return (
      <button type="button" className={cls} onClick={onClick} aria-label={aria} data-card={cardId}>
        {body}
      </button>
    );
  return (
    <div className={cls} aria-label={aria} role="img" data-card={cardId}>
      {body}
    </div>
  );
}

/** 裏向きのカード（相手が山から予約したもの・山） */
export function CardBack({ level, count, onClick, label }: { level: Level; count?: number; onClick?: () => void; label: string }) {
  const body = (
    <>
      <span className="back-lv">{ROMAN[level]}</span>
      {count !== undefined && <span className="back-count">{count}</span>}
    </>
  );
  if (onClick)
    return (
      <button type="button" className={`card back lv${level}`} onClick={onClick} aria-label={label}>
        {body}
      </button>
    );
  return (
    <div className={`card back lv${level}`} role="img" aria-label={label}>
      {body}
    </div>
  );
}

export function OrderTile({ orderId, onClick, done }: { orderId: string; onClick?: () => void; done?: boolean }) {
  const o = ORDERS[orderId];
  const need = GEMS.filter((g) => (o.need[g] ?? 0) > 0);
  const body = (
    <>
      <span className="order-name">{o.name}</span>
      <span className="order-need">
        {need.map((g) => (
          <span key={g}>
            <Gem kind={g} plain className="ic" />×{o.need[g]}
          </span>
        ))}
      </span>
      <span className="seal">{o.points}</span>
    </>
  );
  const label = `特別注文「${o.name}」：${need.map((g) => `${GEM_NAMES[g]}のカード${o.need[g]}枚`).join('・')}で${o.points}点`;
  if (onClick)
    return (
      <button type="button" className={`order${done ? ' done' : ''}`} onClick={onClick} aria-label={label}>
        {body}
      </button>
    );
  return (
    <div className={`order${done ? ' done' : ''}`} role="img" aria-label={label}>
      {body}
    </div>
  );
}

export function tokenTotal(t: TokenCounts): number {
  return TOKENS.reduce((n, k) => n + t[k], 0);
}

/** 持っている宝石と割引を色ごとに並べる */
export function Holdings({ player, compact }: { player: Player; compact?: boolean }) {
  const b = bonuses(player);
  return (
    <div className={`holdings${compact ? ' compact' : ''}`}>
      {TOKENS.map((k) => (
        <div key={k} className={`hold hold-${k}`} aria-label={`${GEM_NAMES[k]}：宝石${player.tokens[k]}個${k === 'opal' ? '' : `・割引${b[k as GemKind]}`}`}>
          <Gem kind={k} plain className="hold-gem" />
          <span className="hold-tokens">{player.tokens[k]}</span>
          {k !== 'opal' && <span className={`hold-bonus${b[k as GemKind] ? '' : ' zero'}`}>+{b[k as GemKind]}</span>}
        </div>
      ))}
    </div>
  );
}

export function PlayerHead({ player, active, me, offline }: { player: Player; active: boolean; me?: boolean; offline?: boolean }) {
  return (
    <div className="player-head">
      <span className="player-name">
        {active && <span className="turn-dot" aria-label="手番" />}
        {player.name}
        {me && <span className="me-tag">あなた</span>}
        {!player.isHuman && <span className="cpu-tag">CPU</span>}
        {offline && <span className="off-tag">通信切れ</span>}
      </span>
      <span className="player-pts" data-testid={`points-${player.id}`}>
        <b>{points(player)}</b>点
      </span>
    </div>
  );
}

/** 下から出るメニュー */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-title">{title}</div>
        {children}
      </div>
    </div>
  );
}

export function gemsText(t: Partial<TokenCounts>): string {
  const list = TOKENS.filter((k) => (t[k] ?? 0) > 0).map((k) => `${GEM_NAMES[k]}×${t[k]}`);
  return list.length ? list.join('・') : 'なし';
}
