import { describe, expect, it } from 'vitest';
import { act, newGame } from './testUtils';
import { SAVE_KEY, deserialize, loadGame, saveGame, serialize } from './save';
import type { StorageLike } from './save';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('保存', () => {
  it('保存して読むと同じ状態に戻る（途中の状態でも）', () => {
    let s = newGame(3);
    s = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['ruby', 'sapphire', 'topaz'] }).state;
    s = act(s, { type: 'RESERVE', playerId: 1, from: { kind: 'deck', level: 2 } }).state;
    const st = memoryStorage();
    expect(saveGame(st, s)).toBe(true);
    expect(loadGame(st)).toEqual(s);
  });

  it('壊れたデータ・形の違うデータは読まずに消す', () => {
    const st = memoryStorage();
    st.setItem(SAVE_KEY, '{oops');
    expect(loadGame(st)).toBeNull();
    expect(st.data.has(SAVE_KEY)).toBe(false);

    const s = newGame(2);
    const bad = JSON.parse(serialize(s));
    bad.state.market[0][0] = 'no-such-card';
    expect(deserialize(JSON.stringify(bad))).toBeNull();
    const bad2 = JSON.parse(serialize(s));
    bad2.state.players[0].tokens.ruby = -1;
    expect(deserialize(JSON.stringify(bad2))).toBeNull();
    const bad3 = JSON.parse(serialize(s));
    bad3.version = 99;
    expect(deserialize(JSON.stringify(bad3))).toBeNull();
  });

  it('保存先がなくても失敗しない', () => {
    expect(saveGame(undefined, newGame(2))).toBe(false);
    expect(loadGame(undefined)).toBeNull();
  });
});
