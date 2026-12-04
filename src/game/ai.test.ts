import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from './ai';
import { applyAction, isValidAction, points } from './engine';
import { mulberry32 } from './rng';
import { createGame, WIN_POINTS } from './state';
import type { GameState } from './types';

function cpuGame(n: number, seed: number): { state: GameState; turns: number } {
  const rng = mulberry32(seed);
  let s = createGame({ seats: Array.from({ length: n }, (_, i) => ({ name: `CPU${i}`, isHuman: false })) }, rng);
  let steps = 0;
  while (s.phase !== 'gameOver') {
    const a = chooseCpuAction(s);
    if (!isValidAction(s, a)) throw new Error(`CPU が正しくない操作を選んだ: ${JSON.stringify(a)}`);
    s = applyAction(s, a, rng).state;
    if (++steps > 3000) throw new Error('終わらない');
  }
  return { state: s, turns: s.turn };
}

describe('CPU', () => {
  it.each([2, 3, 4])('CPU だけの%i人ゲームが、正しい操作だけで最後まで進む（20ゲーム）', (n) => {
    for (let seed = 1; seed <= 20; seed++) {
      const { state } = cpuGame(n, seed * 100 + n);
      expect(state.winners.length).toBeGreaterThan(0);
      const best = Math.max(...state.players.map(points));
      expect(best).toBeGreaterThanOrEqual(WIN_POINTS);
    }
  });
});
