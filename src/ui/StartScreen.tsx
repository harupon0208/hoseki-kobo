// 開始画面（SPEC 6.1）。人数と各席（人間／CPU・名前）を決める。
import { useState } from 'react';
import { GEMS } from '../game/types';
import type { SeatConfig } from '../game/types';
import { Gem } from './gems/Gem';

export const CPU_NAMES = ['ルカ', 'ミオ', 'ソラ'];

export function defaultSeats(n: number): SeatConfig[] {
  return Array.from({ length: n }, (_, i) =>
    i === 0 ? { name: 'あなた', isHuman: true } : { name: CPU_NAMES[i - 1], isHuman: false },
  );
}

export function StartScreen({
  hasSave,
  onStart,
  onContinue,
  onHostRoom,
  onJoinRoom,
}: {
  hasSave: boolean;
  onStart: (seats: SeatConfig[]) => void;
  onContinue: () => void;
  onHostRoom: () => void;
  onJoinRoom: () => void;
}) {
  const [seats, setSeats] = useState<SeatConfig[]>(() => defaultSeats(2));
  const setCount = (n: number) => {
    const next = defaultSeats(n);
    for (let i = 0; i < Math.min(n, seats.length); i++) next[i] = seats[i];
    setSeats(next);
  };
  const update = (i: number, s: Partial<SeatConfig>) => setSeats(seats.map((x, j) => (j === i ? { ...x, ...s } : x)));
  const names = seats.map((s) => s.name.trim());
  const ok = names.every((n) => n.length > 0) && new Set(names).size === names.length;

  return (
    <div className="start">
      <div className="start-gems" aria-hidden="true">
        {[...GEMS, 'opal' as const].map((g) => (
          <Gem key={g} kind={g} />
        ))}
      </div>
      <h1 className="title">宝石工房</h1>
      <p className="tagline">宝石を集めてジュエリーを作り、特別注文を受けて名声を競う</p>

      {hasSave && (
        <button type="button" className="btn gold wide" onClick={onContinue}>
          続きから
        </button>
      )}

      <section className="setup" aria-label="新しいゲーム">
        <h2>新しいゲーム</h2>
        <div className="seg" role="radiogroup" aria-label="人数">
          {[2, 3, 4].map((n) => (
            <button
              type="button"
              key={n}
              role="radio"
              aria-checked={seats.length === n}
              className={seats.length === n ? 'on' : ''}
              onClick={() => setCount(n)}
            >
              {n}人
            </button>
          ))}
        </div>
        <ol className="seats">
          {seats.map((s, i) => (
            <li key={i} className="seat">
              <input
                id={`seat-${i}`}
                aria-label={`席${i + 1}の名前`}
                value={s.name}
                maxLength={8}
                onChange={(e) => update(i, { name: e.target.value })}
              />
              <div className="seg small" role="radiogroup" aria-label={`席${i + 1}`}>
                <button type="button" role="radio" aria-checked={s.isHuman} className={s.isHuman ? 'on' : ''} onClick={() => update(i, { isHuman: true })}>
                  人間
                </button>
                <button type="button" role="radio" aria-checked={!s.isHuman} className={!s.isHuman ? 'on' : ''} onClick={() => update(i, { isHuman: false })}>
                  CPU
                </button>
              </div>
            </li>
          ))}
        </ol>
        {!ok && <p className="warn small">名前は空にせず、ほかの人と別の名前にしてください</p>}
        <p className="muted small">人間が2人以上なら、1台の端末を順番に回して遊びます</p>
        <button type="button" className={`btn wide${hasSave ? '' : ' gold'}`} disabled={!ok} onClick={() => onStart(seats.map((s) => ({ ...s, name: s.name.trim() })))}>
          はじめる
        </button>
      </section>

      <section className="setup" aria-label="オンライン">
        <h2>友達とオンラインで</h2>
        <p className="muted small">別々のスマホで遊びます。ひとりが部屋を作り、ほかの人は部屋コードで入ります。</p>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onHostRoom}>
            部屋を作る
          </button>
          <button type="button" className="btn" onClick={onJoinRoom}>
            部屋に入る
          </button>
        </div>
      </section>
    </div>
  );
}
