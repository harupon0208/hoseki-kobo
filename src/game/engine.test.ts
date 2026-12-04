import { describe, expect, it } from 'vitest';
import { CARDS } from './cards';
import { computeWinners, isValidAction, legalActions, payment, points } from './engine';
import { createGame, gemsPerColor } from './state';
import { act, allTokens, cardId, giveBonuses, newGame, setTokens } from './testUtils';
import { mulberry32 } from './rng';

describe('準備', () => {
  it.each([
    [2, 4],
    [3, 5],
    [4, 7],
  ])('%i人なら5色それぞれ%i個・オパール5個', (n, per) => {
    const s = newGame(n);
    expect(gemsPerColor(n)).toBe(per);
    expect(s.bank).toEqual({ ruby: per, sapphire: per, emerald: per, amethyst: per, topaz: per, opal: 5 });
  });

  it('各レベル4枚が表、残りは山。特別注文は人数＋1枚', () => {
    const s = newGame(3);
    expect(s.market.map((r) => r.filter(Boolean).length)).toEqual([4, 4, 4]);
    expect(s.decks.map((d) => d.length)).toEqual([36, 26, 16]);
    expect(s.orders).toHaveLength(4);
    const all = [...s.market.flat(), ...s.decks.flat()];
    expect(new Set(all).size).toBe(90);
  });

  it('最初の手番の人は乱数で決まる', () => {
    const firsts = new Set<number>();
    for (let seed = 1; seed < 40; seed++) {
      const s = createGame({ seats: [0, 1, 2, 3].map((i) => ({ name: `P${i}`, isHuman: true })) }, mulberry32(seed));
      expect(s.current).toBe(s.firstPlayer);
      firsts.add(s.firstPlayer);
    }
    expect(firsts.size).toBe(4);
  });

  it('人数が2〜4人でなければ作れない', () => {
    expect(() => createGame({ seats: [{ name: 'A', isHuman: true }] }, mulberry32(1))).toThrow();
  });
});

describe('ちがう色を3個とる', () => {
  it('とった宝石が手持ちに入り、次の人の番になる', () => {
    const s = newGame(2);
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['ruby', 'sapphire', 'topaz'] });
    expect(r.state.players[0].tokens).toMatchObject({ ruby: 1, sapphire: 1, topaz: 1, emerald: 0 });
    expect(r.state.bank).toMatchObject({ ruby: 3, sapphire: 3, topaz: 3, emerald: 4 });
    expect(r.state.current).toBe(1);
    expect(r.events.map((e) => e.type)).toEqual(['TOKENS_TAKEN', 'TURN_STARTED']);
    // 元の状態は変わらない
    expect(s.players[0].tokens.ruby).toBe(0);
  });

  it('同じ色・オパール・2個だけ・場にない色は選べない', () => {
    const s = newGame(2);
    const p = 0;
    expect(() => act(s, { type: 'TAKE_DIFFERENT', playerId: p, gems: ['ruby', 'ruby', 'topaz'] })).toThrow();
    expect(() => act(s, { type: 'TAKE_DIFFERENT', playerId: p, gems: ['ruby', 'opal' as never, 'topaz'] })).toThrow();
    expect(() => act(s, { type: 'TAKE_DIFFERENT', playerId: p, gems: ['ruby', 'topaz'] })).toThrow();
    s.bank.ruby = 0;
    expect(() => act(s, { type: 'TAKE_DIFFERENT', playerId: p, gems: ['ruby', 'sapphire', 'topaz'] })).toThrow();
  });

  it('場に残っている色が2色なら、その2個をとる', () => {
    const s = newGame(2);
    s.bank = { ...s.bank, ruby: 0, sapphire: 0, emerald: 0 };
    expect(() => act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['amethyst'] })).toThrow();
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['amethyst', 'topaz'] });
    expect(r.state.players[0].tokens).toMatchObject({ amethyst: 1, topaz: 1 });
  });

  it('手番でない人は操作できない', () => {
    const s = newGame(2);
    expect(() => act(s, { type: 'TAKE_DIFFERENT', playerId: 1, gems: ['ruby', 'sapphire', 'topaz'] })).toThrow();
  });
});

describe('同じ色を2個とる', () => {
  it('場に4個以上あればとれる', () => {
    const s = newGame(2);
    const r = act(s, { type: 'TAKE_SAME', playerId: 0, gem: 'emerald' });
    expect(r.state.players[0].tokens.emerald).toBe(2);
    expect(r.state.bank.emerald).toBe(2);
  });

  it('3個以下ならとれない・オパールはとれない', () => {
    const s = newGame(2);
    s.bank.emerald = 3;
    expect(() => act(s, { type: 'TAKE_SAME', playerId: 0, gem: 'emerald' })).toThrow();
    expect(() => act(s, { type: 'TAKE_SAME', playerId: 0, gem: 'opal' as never })).toThrow();
  });
});

describe('予約', () => {
  it('場のカードを予約するとオパールをもらい、山から補充される', () => {
    const s = newGame(2);
    const c = s.market[1][2]!;
    const top = s.decks[1][s.decks[1].length - 1];
    const r = act(s, { type: 'RESERVE', playerId: 0, from: { kind: 'market', level: 2, slot: 2 } });
    const p = r.state.players[0];
    expect(p.reserved).toEqual([{ cardId: c, hidden: false }]);
    expect(p.tokens.opal).toBe(1);
    expect(r.state.bank.opal).toBe(4);
    expect(r.state.market[1][2]).toBe(top);
    expect(r.events.map((e) => e.type)).toEqual(['CARD_RESERVED', 'MARKET_REFILLED', 'TURN_STARTED']);
  });

  it('山から予約すると裏向き（hidden）', () => {
    const s = newGame(2);
    const top = s.decks[2][s.decks[2].length - 1];
    const r = act(s, { type: 'RESERVE', playerId: 0, from: { kind: 'deck', level: 3 } });
    expect(r.state.players[0].reserved).toEqual([{ cardId: top, hidden: true }]);
    expect(r.state.decks[2]).toHaveLength(15);
  });

  it('予約は3枚まで。オパールがなくても予約はできる', () => {
    const s = newGame(2);
    s.players[0].reserved = [
      { cardId: cardId(1, 'ruby', 0), hidden: false },
      { cardId: cardId(1, 'ruby', 1), hidden: false },
    ];
    s.bank.opal = 0;
    const r = act(s, { type: 'RESERVE', playerId: 0, from: { kind: 'market', level: 1, slot: 0 } });
    expect(r.state.players[0].reserved).toHaveLength(3);
    expect(r.state.players[0].tokens.opal).toBe(0);
    expect(r.events[0]).toMatchObject({ type: 'CARD_RESERVED', opal: false });
    r.state.current = 0;
    expect(() => act(r.state, { type: 'RESERVE', playerId: 0, from: { kind: 'deck', level: 1 } })).toThrow();
  });

  it('山がなければ山からは予約できない', () => {
    const s = newGame(2);
    s.decks[2] = [];
    expect(() => act(s, { type: 'RESERVE', playerId: 0, from: { kind: 'deck', level: 3 } })).toThrow();
  });
});

describe('買う', () => {
  // Lv1・ルビーの割引・形「3」＝トパーズ3個
  const TOPAZ3 = cardId(1, 'ruby', 3);

  it('必要な宝石を払って買う。払った宝石は場に戻り、カードは補充される', () => {
    expect(CARDS[TOPAZ3].cost).toMatchObject({ topaz: 3 });
    const s = newGame(2);
    s.market[0][0] = TOPAZ3;
    setTokens(s, 0, { topaz: 3, ruby: 1 });
    s.bank.topaz = 1;
    const r = act(s, { type: 'BUY', playerId: 0, from: { kind: 'market', level: 1, slot: 0 } });
    const p = r.state.players[0];
    expect(p.cards).toEqual([TOPAZ3]);
    expect(p.tokens).toMatchObject({ topaz: 0, ruby: 1 });
    expect(r.state.bank.topaz).toBe(4);
    expect(r.events.map((e) => e.type)).toEqual(['TOKENS_PAID', 'CARD_BOUGHT', 'MARKET_REFILLED', 'TURN_STARTED']);
  });

  it('割引の分だけ払う宝石が減る。割引だけで買えれば何も払わない', () => {
    const s = newGame(2);
    s.market[0][0] = TOPAZ3;
    giveBonuses(s, 0, { topaz: 2 });
    setTokens(s, 0, { topaz: 1 });
    expect(payment(s.players[0], CARDS[TOPAZ3])).toEqual({ topaz: 1 });
    giveBonuses(s, 0, { topaz: 1 });
    expect(payment(s.players[0], CARDS[TOPAZ3])).toEqual({});
    const r = act(s, { type: 'BUY', playerId: 0, from: { kind: 'market', level: 1, slot: 0 } });
    expect(r.events.map((e) => e.type)).not.toContain('TOKENS_PAID');
    expect(r.state.players[0].tokens.topaz).toBe(1);
  });

  it('足りない分はオパールで払える。それでも足りなければ買えない', () => {
    const s = newGame(2);
    s.market[0][0] = TOPAZ3;
    setTokens(s, 0, { topaz: 1, opal: 2 });
    expect(payment(s.players[0], CARDS[TOPAZ3])).toEqual({ topaz: 1, opal: 2 });
    setTokens(s, 0, { topaz: 1, opal: 1 });
    expect(payment(s.players[0], CARDS[TOPAZ3])).toBeNull();
    expect(() => act(s, { type: 'BUY', playerId: 0, from: { kind: 'market', level: 1, slot: 0 } })).toThrow();
  });

  it('予約したカードを買える（場は補充しない）', () => {
    const s = newGame(2);
    s.players[0].reserved = [{ cardId: TOPAZ3, hidden: true }];
    setTokens(s, 0, { topaz: 3 });
    const before = s.market.map((r) => [...r]);
    const r = act(s, { type: 'BUY', playerId: 0, from: { kind: 'reserved', index: 0 } });
    expect(r.state.players[0].reserved).toEqual([]);
    expect(r.state.players[0].cards).toEqual([TOPAZ3]);
    expect(r.state.market).toEqual(before);
  });

  it('山がなくなったら、空いた場所は空きのまま', () => {
    const s = newGame(2);
    s.market[0][0] = TOPAZ3;
    s.decks[0] = [];
    setTokens(s, 0, { topaz: 3 });
    const r = act(s, { type: 'BUY', playerId: 0, from: { kind: 'market', level: 1, slot: 0 } });
    expect(r.state.market[0][0]).toBeNull();
    expect(r.events).toContainEqual({ type: 'MARKET_REFILLED', level: 1, slot: 0, cardId: null });
    r.state.current = 0;
    expect(() => act(r.state, { type: 'BUY', playerId: 0, from: { kind: 'market', level: 1, slot: 0 } })).toThrow();
  });
});

describe('宝石は10個まで', () => {
  it('11個以上になったら戻すまで止まる。ちょうどの数を戻すと次の人へ', () => {
    const s = newGame(2);
    setTokens(s, 0, { ruby: 3, sapphire: 3, emerald: 2 });
    s.bank = { ...s.bank, ruby: 1, sapphire: 1, emerald: 2 };
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['ruby', 'sapphire', 'topaz'] });
    expect(r.state.phase).toBe('discard');
    expect(r.state.current).toBe(0);
    expect(r.events.at(-1)).toEqual({ type: 'MUST_DISCARD', player: 0, count: 1 });
    // ほかの操作はできない・数が違うとだめ・持っていないものはだめ
    expect(() => act(r.state, { type: 'TAKE_SAME', playerId: 0, gem: 'topaz' })).toThrow();
    expect(() => act(r.state, { type: 'DISCARD', playerId: 0, tokens: { ruby: 2 } })).toThrow();
    expect(() => act(r.state, { type: 'DISCARD', playerId: 0, tokens: { opal: 1 } })).toThrow();
    const r2 = act(r.state, { type: 'DISCARD', playerId: 0, tokens: { ruby: 1 } });
    expect(r2.state.players[0].tokens.ruby).toBe(3);
    expect(r2.state.bank.ruby).toBe(1);
    expect(r2.state.current).toBe(1);
    expect(r2.state.phase).toBe('action');
    expect(r2.events.map((e) => e.type)).toEqual(['TOKENS_DISCARDED', 'TURN_STARTED']);
  });

  it('予約でオパールをもらって11個になったときも戻す', () => {
    const s = newGame(2);
    setTokens(s, 0, { ruby: 4, sapphire: 4, emerald: 2 });
    const r = act(s, { type: 'RESERVE', playerId: 0, from: { kind: 'deck', level: 1 } });
    expect(r.state.phase).toBe('discard');
    expect(legalActions(r.state).every((a) => a.type === 'DISCARD')).toBe(true);
  });
});

describe('特別注文', () => {
  it('条件を満たした特別注文は手番の終わりに自動で受ける（3点）', () => {
    const s = newGame(2);
    s.orders = ['o1', 'o3'];
    giveBonuses(s, 0, { ruby: 4, amethyst: 4 }); // o1：ルビーとアメジスト4つずつ
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['ruby', 'sapphire', 'topaz'] });
    expect(r.state.players[0].orders).toEqual(['o1']);
    expect(r.state.orders).toEqual(['o3']);
    expect(points(r.state.players[0])).toBe(3);
    expect(r.events.map((e) => e.type)).toEqual(['TOKENS_TAKEN', 'ORDER_RECEIVED', 'TURN_STARTED']);
  });

  it('手持ちの宝石は数えない', () => {
    const s = newGame(2);
    s.orders = ['o1'];
    giveBonuses(s, 0, { ruby: 4, amethyst: 3 });
    setTokens(s, 0, { amethyst: 2 });
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['ruby', 'sapphire', 'topaz'] });
    expect(r.state.players[0].orders).toEqual([]);
  });

  it('2枚以上満たしたら選ぶ。1手番に1枚だけ', () => {
    const s = newGame(2);
    s.orders = ['o1', 'o2']; // o1 ルビー・アメジスト、o2 ルビー・サファイア
    giveBonuses(s, 0, { ruby: 4, amethyst: 4, sapphire: 4 });
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['ruby', 'emerald', 'topaz'] });
    expect(r.state.phase).toBe('chooseOrder');
    expect(r.state.pendingOrders).toEqual(['o1', 'o2']);
    expect(() => act(r.state, { type: 'CHOOSE_ORDER', playerId: 0, orderId: 'o5' })).toThrow();
    const r2 = act(r.state, { type: 'CHOOSE_ORDER', playerId: 0, orderId: 'o2' });
    expect(r2.state.players[0].orders).toEqual(['o2']);
    expect(r2.state.orders).toEqual(['o1']);
    expect(r2.state.pendingOrders).toEqual([]);
    expect(r2.state.current).toBe(1);
    // 次の自分の手番の終わりに、残りの1枚を受ける
    const r3 = act(r2.state, { type: 'TAKE_DIFFERENT', playerId: 1, gems: ['ruby', 'emerald', 'topaz'] });
    const r4 = act(r3.state, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['sapphire', 'emerald', 'topaz'] });
    expect(r4.state.players[0].orders).toEqual(['o2', 'o1']);
  });

  it('宝石を戻してから特別注文を受ける', () => {
    const s = newGame(2);
    s.orders = ['o1'];
    giveBonuses(s, 0, { ruby: 4, amethyst: 4 });
    setTokens(s, 0, { emerald: 4, sapphire: 4 });
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 0, gems: ['ruby', 'amethyst', 'topaz'] });
    expect(r.state.phase).toBe('discard');
    expect(r.state.players[0].orders).toEqual([]);
    const r2 = act(r.state, { type: 'DISCARD', playerId: 0, tokens: { emerald: 1 } });
    expect(r2.events.map((e) => e.type)).toEqual(['TOKENS_DISCARDED', 'ORDER_RECEIVED', 'TURN_STARTED']);
  });
});

describe('終わり', () => {
  it('誰かが15点に届いたら、その回の最後の人まで回して終わる', () => {
    const s = newGame(3);
    s.current = 1;
    s.players[1].orders = ['o1', 'o2', 'o3', 'o4', 'o5']; // 15点
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 1, gems: ['ruby', 'sapphire', 'topaz'] });
    expect(r.state.finalRound).toBe(true);
    expect(r.events.map((e) => e.type)).toEqual(['TOKENS_TAKEN', 'FINAL_ROUND', 'TURN_STARTED']);
    expect(r.state.current).toBe(2);
    const r2 = act(r.state, { type: 'TAKE_DIFFERENT', playerId: 2, gems: ['ruby', 'sapphire', 'topaz'] });
    expect(r2.state.phase).toBe('gameOver');
    expect(r2.state.winners).toEqual([1]);
    expect(r2.events.at(-1)).toEqual({ type: 'GAME_OVER', winners: [1] });
    expect(() => act(r2.state, { type: 'TAKE_SAME', playerId: 0, gem: 'ruby' })).toThrow();
    expect(legalActions(r2.state)).toEqual([]);
  });

  it('回の最後の人が15点に届いたら、すぐ終わる', () => {
    const s = newGame(2);
    s.current = 1;
    s.players[1].orders = ['o1', 'o2', 'o3', 'o4', 'o5'];
    const r = act(s, { type: 'TAKE_DIFFERENT', playerId: 1, gems: ['ruby', 'sapphire', 'topaz'] });
    expect(r.state.phase).toBe('gameOver');
  });

  it('同点なら買ったカードが少ない人の勝ち。それも同じなら引き分け', () => {
    const s = newGame(3);
    s.players[0].orders = ['o1', 'o2', 'o3', 'o4', 'o5'];
    s.players[1].orders = ['o6', 'o7', 'o8', 'o9', 'o10'];
    s.players[0].cards = [cardId(1, 'ruby', 0)];
    expect(computeWinners(s)).toEqual([1]);
    s.players[1].cards = [cardId(1, 'ruby', 1)];
    expect(computeWinners(s)).toEqual([0, 1]);
  });
});

describe('パス', () => {
  it('何かできるときはパスできない', () => {
    const s = newGame(2);
    expect(() => act(s, { type: 'PASS', playerId: 0 })).toThrow();
  });

  it('何もできないときだけパスでき、全員パスが続いたら終わる', () => {
    const s = newGame(2);
    s.bank = { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0, topaz: 0, opal: 0 };
    for (const p of s.players) {
      p.reserved = [0, 1, 2].map((j) => ({ cardId: cardId(3, 'ruby', j), hidden: false }));
    }
    expect(legalActions(s)).toEqual([{ type: 'PASS', playerId: 0 }]);
    const r = act(s, { type: 'PASS', playerId: 0 });
    expect(r.state.current).toBe(1);
    expect(r.state.passStreak).toBe(1);
    const r2 = act(r.state, { type: 'PASS', playerId: 1 });
    expect(r2.state.phase).toBe('gameOver');
  });
});

describe('できる操作の一覧', () => {
  it('一覧の操作はどれも正しく、一覧にない操作の例は正しくない', () => {
    const s = newGame(4, 7);
    const list = legalActions(s);
    expect(list.length).toBeGreaterThan(10);
    for (const a of list) expect(isValidAction(s, a)).toBe(true);
    expect(isValidAction(s, { type: 'TAKE_SAME', playerId: 1, gem: 'ruby' })).toBe(false);
    expect(isValidAction(s, { type: 'DISCARD', playerId: 0, tokens: {} })).toBe(false);
    expect(isValidAction(s, { type: 'BUY', playerId: 0, from: { kind: 'market', level: 9 as never, slot: 0 } })).toBe(false);
  });

  it('でたらめに操作を続けても、宝石の総数は変わらず、ルールが壊れない', () => {
    for (const n of [2, 3, 4]) {
      let s = newGame(n, n * 11);
      const total = allTokens(s);
      const rng = mulberry32(n);
      for (let i = 0; i < 600 && s.phase !== 'gameOver'; i++) {
        const list = legalActions(s);
        expect(list.length).toBeGreaterThan(0);
        s = act(s, list[Math.floor(rng() * list.length)]).state;
        expect(allTokens(s)).toEqual(total);
        for (const p of s.players) {
          expect(p.reserved.length).toBeLessThanOrEqual(3);
          if (s.phase !== 'discard' || p.id !== s.current)
            expect(Object.values(p.tokens).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(10);
        }
        const cards = [...s.market.flat().filter(Boolean), ...s.decks.flat(), ...s.players.flatMap((p) => [...p.cards, ...p.reserved.map((r) => r.cardId)])];
        expect(cards).toHaveLength(90);
        expect(new Set(cards).size).toBe(90);
      }
    }
  });
});
