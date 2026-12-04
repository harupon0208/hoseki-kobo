import { describe, expect, it } from 'vitest';
import { chooseCpuAction } from '../game/ai';
import { CARDS } from '../game/cards';
import { applyAction } from '../game/engine';
import { mulberry32 } from '../game/rng';
import { createGame } from '../game/state';
import { act, newGame, setTokens } from '../game/testUtils';
import { buildSteps, caption, replayAll, viewAt } from './timeline';

describe('演出の台本', () => {
  it('払う・作るは1コマにまとまり、補充・手番は別のコマ', () => {
    const s = newGame(2);
    s.market[0][0] = '1-ruby-3'; // トパーズ3個
    setTokens(s, 0, { topaz: 3 });
    const r = act(s, { type: 'BUY', playerId: 0, from: { kind: 'market', level: 1, slot: 0 } });
    const steps = buildSteps(r.events, 'normal');
    expect(steps.map((x) => x.kind)).toEqual(['buy', 'refill', 'turn']);
    expect(steps[0].events.map((e) => e.type)).toEqual(['TOKENS_PAID', 'CARD_BOUGHT']);
    expect(caption(steps[0], r.state)).toBe(`P0が「${CARDS['1-ruby-3'].name}」を作った`);
  });

  it('「はやい」は短く、「なし」はコマなし', () => {
    const s = newGame(2);
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['ruby', 'sapphire', 'topaz'] });
    const normal = buildSteps(r.events, 'normal');
    const fast = buildSteps(r.events, 'fast');
    expect(fast[0].ms).toBeLessThan(normal[0].ms);
    expect(buildSteps(r.events, 'none')).toEqual([]);
    expect(caption(normal[0], r.state)).toBe('P0がルビー・サファイア・トパーズをとった');
  });

  it('再生の途中は、そのコマまでの結果だけが見える', () => {
    const s = newGame(2);
    const r = act(s, { type: 'RESERVE', playerId: 0, from: { kind: 'market', level: 2, slot: 1 } });
    const steps = buildSteps(r.events, 'normal');
    const v0 = viewAt(s, r.state, steps, 0);
    expect(v0.players[0].reserved).toHaveLength(1);
    expect(v0.market[1][1]).toBeNull(); // まだ補充されていない
    expect(v0.current).toBe(0);
    const v1 = viewAt(s, r.state, steps, 1);
    expect(v1.market[1][1]).toBe(r.state.market[1][1]);
    expect(viewAt(s, r.state, steps, steps.length)).toBe(r.state);
  });

  it('CPU だけのゲームで、全部のイベントを再生すると本当の状態と一致する', () => {
    for (const n of [2, 3, 4]) {
      const rng = mulberry32(n * 7);
      let s = createGame({ seats: Array.from({ length: n }, (_, i) => ({ name: `C${i}`, isHuman: false })) }, rng);
      while (s.phase !== 'gameOver') {
        const r = applyAction(s, chooseCpuAction(s), rng);
        const v = replayAll(s, r.events);
        expect(v).toEqual({
          players: r.state.players,
          bank: r.state.bank,
          market: r.state.market,
          decks: r.state.decks,
          orders: r.state.orders,
          current: r.state.current,
        });
        for (const step of buildSteps(r.events, 'normal')) expect(caption(step, r.state)).not.toBe('');
        s = r.state;
      }
    }
  });
});
