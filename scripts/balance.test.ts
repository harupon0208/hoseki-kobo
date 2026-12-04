// カードの強さの偏りを見るための集計（ふだんのテストには入れない）。
// 実行: npm run balance
// CPU 同士で何百ゲームも回し、形ごとの「買われた割合」「買った人が勝った割合」、色ごとの勝ちやすさ、
// 手番順の有利不利、ゲームの長さを出す。
import { it } from 'vitest';
import { chooseCpuAction } from '../src/game/ai';
import { CARDS, PATTERNS } from '../src/game/cards';
import { applyAction, bonuses } from '../src/game/engine';
import { mulberry32 } from '../src/game/rng';
import { createGame } from '../src/game/state';
import { GEMS } from '../src/game/types';
import type { GameState, Level } from '../src/game/types';

const GAMES = Number(process.env.GAMES ?? 400);

function play(n: number, seed: number): GameState {
  const rng = mulberry32(seed);
  let s = createGame({ seats: Array.from({ length: n }, (_, i) => ({ name: `C${i}`, isHuman: false })) }, rng);
  while (s.phase !== 'gameOver') s = applyAction(s, chooseCpuAction(s), rng).state;
  return s;
}

const pct = (a: number, b: number) => (b === 0 ? '  -  ' : `${((100 * a) / b).toFixed(1).padStart(5)}%`);

it('集計', () => {
  const lines: string[] = [];
  for (const n of [2, 3, 4]) {
    const pat: Record<string, { seen: number; bought: number; won: number }> = {};
    const colorWin: Record<string, { major: number; won: number }> = {};
    const seatWin = Array(n).fill(0);
    let rounds = 0;
    for (let g = 0; g < GAMES; g++) {
      const s = play(n, 1000 * n + g);
      rounds += s.turn / n;
      const winners = new Set(s.winners);
      s.players.forEach((p, i) => {
        if (winners.has(p.id)) seatWin[(i - s.firstPlayer + n) % n] += 1 / winners.size;
        for (const id of p.cards) {
          const c = CARDS[id];
          const key = `${c.level}-${id.split('-')[2]}`;
          pat[key] ??= { seen: 0, bought: 0, won: 0 };
          pat[key].bought++;
          if (winners.has(p.id)) pat[key].won++;
        }
        // いちばん多く集めた割引の色
        const b = bonuses(p);
        const major = GEMS.reduce((a, c) => (b[c] > b[a] ? c : a), GEMS[0]);
        colorWin[major] ??= { major: 0, won: 0 };
        colorWin[major].major++;
        if (winners.has(p.id)) colorWin[major].won++;
      });
    }
    lines.push(`\n===== ${n}人 × ${GAMES}ゲーム  平均 ${(rounds / GAMES).toFixed(1)} 周 =====`);
    lines.push(`手番順の勝率: ${seatWin.map((w, i) => `${i + 1}番目 ${pct(w, GAMES)}`).join('  ')}`);
    lines.push('形ごと（色5枚ぶんの合計）: 買われた枚数/ゲーム  買った人が勝った割合');
    for (const level of [1, 2, 3] as Level[]) {
      PATTERNS[level].forEach((p, j) => {
        const r = pat[`${level}-${j}`] ?? { bought: 0, won: 0 };
        lines.push(
          `  Lv${level} ${String(p.points)}点 [${p.parts.join('-')}]`.padEnd(24) +
            `${(r.bought / GAMES).toFixed(2).padStart(5)}  ${pct(r.won, r.bought)}`,
        );
      });
    }
    lines.push(
      '主な割引の色の勝率: ' +
        GEMS.map((c) => `${c} ${pct(colorWin[c]?.won ?? 0, colorWin[c]?.major ?? 0)}`).join('  '),
    );
  }
  console.log(lines.join('\n'));
}, 600_000);
