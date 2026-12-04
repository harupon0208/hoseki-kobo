// ジュエリーカード（90枚）と特別注文（10枚）。
// カードは「必要な宝石の形」と「割引の色」から作る（SPEC 4章）。使う色は割引の色の次から順にずらし、
// 自分の色は含めない。

import { GEMS } from './types';
import type { CardDef, Gem, GemCounts, Level, OrderDef } from './types';

interface Pattern {
  points: number;
  /** 必要な宝石の数の並び（大きい順） */
  parts: number[];
}

/** レベルごとの形。どの色にも1枚ずつ（Lv1 は8枚、Lv2 は6枚、Lv3 は4枚） */
export const PATTERNS: Record<Level, Pattern[]> = {
  1: [
    { points: 0, parts: [1, 1, 1, 1] },
    { points: 0, parts: [2, 1, 1] },
    { points: 0, parts: [2, 2] },
    { points: 0, parts: [3] },
    { points: 0, parts: [2, 1, 1, 1] },
    { points: 0, parts: [3, 1] },
    { points: 0, parts: [2, 1] },
    { points: 1, parts: [4] },
  ],
  2: [
    { points: 1, parts: [3, 2, 2] },
    { points: 1, parts: [3, 3] },
    { points: 2, parts: [5] },
    { points: 2, parts: [4, 2, 1] },
    { points: 2, parts: [4, 3] },
    { points: 3, parts: [6] },
  ],
  3: [
    { points: 3, parts: [4, 3, 3, 2] },
    { points: 4, parts: [7] },
    { points: 4, parts: [5, 3, 3] },
    { points: 5, parts: [7, 4] },
  ],
};

const KINDS: Record<Level, string[]> = {
  1: ['ピアス', 'ペンダント', 'ブレスレット', 'イヤリング', 'チャーム', 'アンクレット', '髪飾り', 'ブローチ'],
  2: ['指輪', 'ブローチ', 'ネックレス', 'カフス', '指輪', 'ネックレス'],
  3: ['ティアラ', '王冠', '首飾り', '宝冠'],
};

/** 名前の前半。色ごとに Lv1 の8つ → Lv2 の6つ → Lv3 の4つ */
const MOTIFS: Record<Gem, string[]> = {
  ruby: ['木苺', '夕焼け', '紅茶', '椿', 'さくらんぼ', '灯火', '紅葉', '金魚', '薔薇', '情熱', '葡萄酒', '炎', '舞姫', '緋色', '女王', '不死鳥', '紅蓮', '緋の王'],
  sapphire: ['雨粒', '朝顔', '湖', '星屑', '露草', '夜空', '泉', '青い鳥', '深海', '月夜', '瑠璃', '氷河', '航海', '蒼穹', '海神', '星座', '夜明け', '天空'],
  emerald: ['若葉', '森', '苔玉', '四つ葉', '小川', 'ミント', '蔦', '蛍', '庭園', '竹林', '湖畔', '妖精', '春風', '楽園', '森の王', '大樹', '常磐', '翠嶺'],
  amethyst: ['すみれ', '藤', '桔梗', '葡萄', '宵', 'ラベンダー', '菖蒲', '紫陽花', '魔法', '黄昏', '夢', '秘密', '星占い', '月光', '魔女', '王妃', '夜会', '神秘'],
  topaz: ['蜂蜜', 'ひまわり', '檸檬', '麦穂', '蒲公英', '金木犀', '菜の花', '蜜柑', '黄金', '陽だまり', '稲穂', '光', '砂漠', '秋', '太陽', '黄金郷', '王', '光輝'],
};

export function emptyGems(): GemCounts {
  return { ruby: 0, sapphire: 0, emerald: 0, amethyst: 0, topaz: 0 };
}

function buildCards(): CardDef[] {
  const cards: CardDef[] = [];
  for (const level of [1, 2, 3] as Level[]) {
    const motifOffset = level === 1 ? 0 : level === 2 ? 8 : 14;
    GEMS.forEach((bonus, c) => {
      const others = [1, 2, 3, 4].map((k) => GEMS[(c + k) % 5]);
      PATTERNS[level].forEach((pat, j) => {
        const cost = emptyGems();
        pat.parts.forEach((n, t) => {
          cost[others[(j + t) % 4]] += n;
        });
        const kind = KINDS[level][j];
        cards.push({
          id: `${level}-${bonus}-${j}`,
          level,
          bonus,
          points: pat.points,
          cost,
          name: `${MOTIFS[bonus][motifOffset + j]}の${kind}`,
          kind,
        });
      });
    });
  }
  return cards;
}

export const CARD_LIST: readonly CardDef[] = buildCards();
export const CARDS: Readonly<Record<string, CardDef>> = Object.fromEntries(CARD_LIST.map((c) => [c.id, c]));

export function isCardId(x: unknown): x is string {
  return typeof x === 'string' && Object.prototype.hasOwnProperty.call(CARDS, x);
}

function order(id: string, name: string, gems: Gem[], n: number): OrderDef {
  const need: Partial<GemCounts> = {};
  for (const g of gems) need[g] = n;
  return { id, name, need, points: 3 };
}

/** 2色×4 が5枚、3色×3 が5枚。どの色も同じ回数ずつ出る */
export const ORDER_LIST: readonly OrderDef[] = [
  order('o1', '王妃の舞踏会', ['ruby', 'amethyst'], 4),
  order('o2', '若き王子の婚約', ['ruby', 'sapphire'], 4),
  order('o3', '大聖堂の祭壇', ['sapphire', 'emerald'], 4),
  order('o4', '歌姫の初舞台', ['emerald', 'topaz'], 4),
  order('o5', '銀行家の晩餐会', ['amethyst', 'topaz'], 4),
  order('o6', '港の商人組合', ['sapphire', 'emerald', 'topaz'], 3),
  order('o7', '魔術師の塔', ['ruby', 'sapphire', 'amethyst'], 3),
  order('o8', '東の国の使節', ['sapphire', 'emerald', 'amethyst'], 3),
  order('o9', '騎士団の叙勲', ['ruby', 'emerald', 'topaz'], 3),
  order('o10', '公爵家の家宝', ['ruby', 'amethyst', 'topaz'], 3),
];

export const ORDERS: Readonly<Record<string, OrderDef>> = Object.fromEntries(ORDER_LIST.map((o) => [o.id, o]));

export function isOrderId(x: unknown): x is string {
  return typeof x === 'string' && Object.prototype.hasOwnProperty.call(ORDERS, x);
}
