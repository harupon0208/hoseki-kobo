import { describe, expect, it } from 'vitest';
import { CARD_LIST, ORDER_LIST } from './cards';
import { GEMS } from './types';

describe('ジュエリーカード', () => {
  it('全部で90枚（Lv1 40・Lv2 30・Lv3 20）で、IDと名前は重ならない', () => {
    expect(CARD_LIST).toHaveLength(90);
    expect(CARD_LIST.filter((c) => c.level === 1)).toHaveLength(40);
    expect(CARD_LIST.filter((c) => c.level === 2)).toHaveLength(30);
    expect(CARD_LIST.filter((c) => c.level === 3)).toHaveLength(20);
    expect(new Set(CARD_LIST.map((c) => c.id)).size).toBe(90);
    expect(new Set(CARD_LIST.map((c) => c.name)).size).toBe(90);
  });

  it('どの色も各レベルで同じ枚数', () => {
    for (const g of GEMS) {
      expect(CARD_LIST.filter((c) => c.bonus === g && c.level === 1)).toHaveLength(8);
      expect(CARD_LIST.filter((c) => c.bonus === g && c.level === 2)).toHaveLength(6);
      expect(CARD_LIST.filter((c) => c.bonus === g && c.level === 3)).toHaveLength(4);
    }
  });

  it('自分の割引の色は必要な宝石に入らない', () => {
    for (const c of CARD_LIST) expect(c.cost[c.bonus]).toBe(0);
  });

  it('必要な宝石の合計と点数は SPEC 4.1 の範囲', () => {
    const range = { 1: [3, 5, 0, 1], 2: [5, 8, 1, 3], 3: [7, 12, 3, 5] } as const;
    for (const c of CARD_LIST) {
      const total = GEMS.reduce((n, g) => n + c.cost[g], 0);
      const [lo, hi, pLo, pHi] = range[c.level];
      expect(total).toBeGreaterThanOrEqual(lo);
      expect(total).toBeLessThanOrEqual(hi);
      expect(c.points).toBeGreaterThanOrEqual(pLo);
      expect(c.points).toBeLessThanOrEqual(pHi);
    }
  });

  it('必要な宝石の色は、全体で偏らない（レベルごとに5色が同じ数ずつ）', () => {
    for (const level of [1, 2, 3]) {
      const sums = GEMS.map((g) =>
        CARD_LIST.filter((c) => c.level === level).reduce((n, c) => n + c.cost[g], 0),
      );
      expect(new Set(sums).size).toBe(1);
    }
  });
});

describe('特別注文', () => {
  it('10枚・どれも3点・2色×4 が5枚と 3色×3 が5枚', () => {
    expect(ORDER_LIST).toHaveLength(10);
    expect(new Set(ORDER_LIST.map((o) => o.name)).size).toBe(10);
    const two = ORDER_LIST.filter((o) => Object.keys(o.need).length === 2);
    const three = ORDER_LIST.filter((o) => Object.keys(o.need).length === 3);
    expect(two).toHaveLength(5);
    expect(three).toHaveLength(5);
    for (const o of two) expect(Object.values(o.need)).toEqual([4, 4]);
    for (const o of three) expect(Object.values(o.need)).toEqual([3, 3, 3]);
    for (const o of ORDER_LIST) expect(o.points).toBe(3);
  });

  it('どの色も同じ回数ずつ出る', () => {
    for (const g of GEMS) {
      expect(ORDER_LIST.filter((o) => Object.keys(o.need).length === 2 && o.need[g])).toHaveLength(2);
      expect(ORDER_LIST.filter((o) => Object.keys(o.need).length === 3 && o.need[g])).toHaveLength(3);
    }
  });
});
