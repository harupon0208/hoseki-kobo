// 宝石とジュエリーの絵（SVG の文字列）。見本ページ（design/sample.html）の描き方をゲーム用にしたもの。
// グラデーションや切り抜きの定義は GEM_DEFS としてページに1回だけ置き、各宝石はその ID を参照する
// （同じ宝石の絵はいつも同じ文字列になるので、何個並べても軽い）。

import type { Gem, Token } from '../../game/types';
import { GEMS } from '../../game/types';

type Pt = [number, number];

const D = Math.PI / 180;
const hsl = (h: number, s: number, l: number) =>
  `hsl(${h} ${Math.max(0, s)}% ${Math.max(6, Math.min(90, l)).toFixed(1)}%)`;
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 31.7) * 43758.5453;
  return x - Math.floor(x);
};
const poly = (pts: Pt[]) => pts.map((p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join(' ');

interface GemLook {
  h: number;
  s: number;
  l: number;
  shape: 'round' | 'oval' | 'cushion' | 'pear' | 'step';
}

export const GEM_LOOK: Record<Gem, GemLook> = {
  ruby: { h: 350, s: 85, l: 0, shape: 'oval' },
  sapphire: { h: 222, s: 80, l: -2, shape: 'cushion' },
  emerald: { h: 152, s: 72, l: 0, shape: 'step' },
  amethyst: { h: 280, s: 55, l: 6, shape: 'pear' },
  topaz: { h: 38, s: 92, l: 10, shape: 'round' },
};

/** 宝石のカットの名前（遊び方・見た目の説明用） */
export const CUT_NAMES: Record<Token, string> = {
  ruby: 'オーバル',
  sapphire: 'クッション',
  emerald: 'エメラルドカット',
  amethyst: 'ペアシェイプ',
  topaz: 'ラウンドブリリアント',
  opal: 'カボション',
};

type Shape = (x: number, y: number) => Pt;
const SHAPES: Record<Exclude<GemLook['shape'], 'step'>, Shape> = {
  round: (x, y) => [x, y],
  oval: (x, y) => [x * 0.74, y],
  cushion: (x, y) => {
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const k = 1 / Math.pow(Math.abs(Math.cos(a)) ** 4 + Math.abs(Math.sin(a)) ** 4, 0.25);
    return [r * k * 0.84 * Math.cos(a), r * k * 0.84 * Math.sin(a)];
  },
  pear: (x, y) => {
    const t = (y + 1) / 2;
    const m = 0.35 + 0.65 * Math.pow(Math.sin((t * Math.PI) / 2), 0.6);
    return [x * 0.8 * m, y];
  },
};

interface Facet {
  kind: 'table' | 'star' | 'kite' | 'girdle' | 'step';
  ring?: number;
  pts: Pt[];
}
interface Geo {
  facets: Facet[];
  outline: Pt[];
  glare: Pt[];
  spark: Pt;
}

function brilliant(f: Shape): Geo {
  const P = (r: number, deg: number) => f(r * Math.cos(deg * D), r * Math.sin(deg * D));
  const T: Pt[] = [];
  const S: Pt[] = [];
  const G: Pt[] = [];
  for (let i = 0; i < 8; i++) {
    T.push(P(0.5, i * 45 - 90));
    S.push(P(0.74, (i + 0.5) * 45 - 90));
  }
  for (let j = 0; j < 16; j++) G.push(P(1, j * 22.5 - 90));
  const facets: Facet[] = [{ kind: 'table', pts: T }];
  for (let i = 0; i < 8; i++) {
    facets.push({ kind: 'star', pts: [T[i], T[(i + 1) % 8], S[i]] });
    facets.push({ kind: 'kite', pts: [T[i], S[(i + 7) % 8], G[2 * i], S[i]] });
    facets.push({ kind: 'girdle', pts: [S[i], G[2 * i], G[2 * i + 1]] });
    facets.push({ kind: 'girdle', pts: [S[i], G[2 * i + 1], G[(2 * i + 2) % 16]] });
  }
  return {
    facets,
    outline: G,
    glare: [P(0.46, 200), P(0.46, 245), P(0.22, 235), P(0.22, 210)],
    spark: P(0.66, 228),
  };
}

function stepCut(): Geo {
  const ring = (d: number): Pt[] => {
    const W = 0.7 - d;
    const H = 1 - d;
    const c = 0.24 - d * 0.45;
    return [
      [-W + c, -H],
      [W - c, -H],
      [W, -H + c],
      [W, H - c],
      [W - c, H],
      [-W + c, H],
      [-W, H - c],
      [-W, -H + c],
    ];
  };
  const R = [0, 0.1, 0.2, 0.3].map(ring);
  const facets: Facet[] = [];
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      facets.push({ kind: 'step', ring: k, pts: [R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]] });
    }
  facets.push({ kind: 'table', pts: R[3] });
  return {
    facets,
    outline: R[0],
    glare: [
      [-0.3, -0.6],
      [0.05, -0.6],
      [-0.15, -0.15],
      [-0.3, -0.15],
    ],
    spark: [-0.44, -0.8],
  };
}

function shade(f: Facet, i: number, g: GemLook): number {
  const c = f.pts.reduce<Pt>((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]).map((v) => v / f.pts.length);
  const n = Math.hypot(c[0], c[1]) || 1;
  const dot = (-0.6 * c[0] - 0.8 * c[1]) / n;
  let L = 0;
  if (f.kind === 'star') L = 50 + 16 * dot;
  if (f.kind === 'kite') L = 34 - 18 * dot;
  if (f.kind === 'girdle') L = 27 + 22 * dot;
  if (f.kind === 'step') L = 24 + f.ring! * 8 + 20 * dot * (f.ring! % 2 ? -1 : 1);
  L += (rnd(i * 3.1 + g.h) * 2 - 1) * 9 + g.l;
  if (rnd(i * 7.7 + g.h * 0.3) > 0.9) L += 24;
  return L;
}

function sparkle([x, y]: Pt, r: number): string {
  const q = r * 0.18;
  return `<path class="twinkle" fill="#fff" d="M${x} ${y - r}L${x + q} ${y - q}L${x + r} ${y}L${x + q} ${y + q}L${x} ${y + r}L${x - q} ${y + q}L${x - r} ${y}L${x - q} ${y - q}Z"/>`;
}

const GEO: Record<Gem, Geo> = Object.fromEntries(
  GEMS.map((k) => {
    const look = GEM_LOOK[k];
    return [k, look.shape === 'step' ? stepCut() : brilliant(SHAPES[look.shape])];
  }),
) as Record<Gem, Geo>;

export const VIEWBOX = '-1.25 -1.25 2.5 2.6';

const OPAL_BLOBS: [string, number, number, number][] = [
  ['#35d07f', -0.3, 0.15, 0.32],
  ['#2f7dff', 0.25, -0.3, 0.3],
  ['#d94bd0', 0.3, 0.45, 0.22],
  ['#ff8f3a', -0.2, 0.62, 0.22],
  ['#3fe0e6', -0.25, -0.52, 0.22],
  ['#b6f03c', 0.35, 0.05, 0.16],
  ['#5b5cff', -0.45, -0.1, 0.16],
];

/** ページに1回だけ置く定義 */
export const GEM_DEFS = (() => {
  let s = `
  <radialGradient id="gemShadow"><stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
  <linearGradient id="sweepGrad" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <radialGradient id="opalVeil" cx=".45" cy=".4" r=".7"><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#e8eef8" stop-opacity=".55"/></radialGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2c2"/><stop offset=".28" stop-color="#e2b754"/><stop offset=".55" stop-color="#94691a"/><stop offset=".8" stop-color="#f3d27a"/><stop offset="1" stop-color="#8a6418"/></linearGradient>
  <radialGradient id="goldBall" cx=".35" cy=".3" r=".7"><stop offset="0" stop-color="#fff6d6"/><stop offset=".5" stop-color="#d9ad4c"/><stop offset="1" stop-color="#6f500f"/></radialGradient>
  <radialGradient id="pearl" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#ebe4da"/><stop offset="1" stop-color="#9d958a"/></radialGradient>
  <radialGradient id="opal-b" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#f6f8fb"/><stop offset=".55" stop-color="#cbd7e6"/><stop offset="1" stop-color="#7c8ca6"/></radialGradient>
  <clipPath id="opal-c"><ellipse rx=".8" ry="1"/></clipPath>
  <filter id="opal-f" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation=".08"/></filter>
  <filter id="opal-h" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation=".04"/></filter>`;
  for (const k of GEMS) {
    const g = GEM_LOOK[k];
    s += `<linearGradient id="gem-${k}-t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hsl(g.h, g.s, 66 + g.l)}"/><stop offset=".5" stop-color="${hsl(g.h, g.s, 36 + g.l)}"/><stop offset="1" stop-color="${hsl(g.h, g.s, 20 + g.l)}"/></linearGradient>`;
    s += `<clipPath id="gem-${k}-c"><polygon points="${poly(GEO[k].outline)}"/></clipPath>`;
  }
  return s;
})();

function opalInner(plain: boolean): string {
  return `<ellipse cx=".06" cy="1.13" rx=".78" ry=".13" fill="url(#gemShadow)"/>
  <ellipse rx=".8" ry="1" fill="url(#opal-b)"/>
  <g clip-path="url(#opal-c)">
    <g class="${plain ? '' : 'opal-play'}"><g filter="url(#opal-f)" opacity=".72">${OPAL_BLOBS.map((b) => `<circle cx="${b[1]}" cy="${b[2]}" r="${b[3]}" fill="${b[0]}"/>`).join('')}</g></g>
    <ellipse rx=".8" ry="1" fill="url(#opalVeil)"/>
  </g>
  <ellipse cx="-.28" cy="-.5" rx=".26" ry=".12" transform="rotate(-35 -.28 -.5)" fill="#fff" opacity=".85" filter="url(#opal-h)"/>
  <ellipse rx=".8" ry="1" fill="none" stroke="#5f6f88" stroke-width=".03"/>
  ${plain ? '' : sparkle([-0.42, -0.62], 0.2)}`;
}

function gemInnerUncached(k: Token, plain: boolean): string {
  if (k === 'opal') return opalInner(plain);
  const g = GEM_LOOK[k];
  const geo = GEO[k];
  let s = `<ellipse cx=".06" cy="1.13" rx=".8" ry=".13" fill="url(#gemShadow)"/>
  <polygon points="${poly(geo.outline)}" fill="${hsl(g.h, g.s, 14 + g.l)}"/>`;
  geo.facets.forEach((f, i) => {
    const fill = f.kind === 'table' ? `url(#gem-${k}-t)` : hsl(g.h, g.s, shade(f, i, g));
    s += `<polygon points="${poly(f.pts)}" fill="${fill}" stroke="${hsl(g.h, g.s - 25, 82)}" stroke-opacity=".22" stroke-width=".012" stroke-linejoin="round"/>`;
  });
  s += `<polygon points="${poly(geo.glare)}" fill="#fff" opacity=".2"/>`;
  s += `<polygon points="${poly(geo.outline)}" fill="none" stroke="${hsl(g.h, g.s, 10)}" stroke-width=".03" stroke-linejoin="round"/>`;
  if (!plain) {
    s += `<g clip-path="url(#gem-${k}-c)"><g transform="rotate(18)"><rect class="sweep" x="-.35" y="-1.7" width=".7" height="3.4" fill="url(#sweepGrad)"/></g></g>`;
    s += sparkle(geo.spark, 0.22);
  }
  return s;
}

const cache = new Map<string, string>();
/** 宝石1個の中身（viewBox は VIEWBOX）。plain なら光の演出なし（小さいアイコン用） */
export function gemInner(k: Token, plain = false): string {
  const key = `${k}:${plain}`;
  let s = cache.get(key);
  if (!s) {
    s = gemInnerUncached(k, plain);
    cache.set(key, s);
  }
  return s;
}

/** 絵の中に宝石を置く（cx, cy が中心、w が幅） */
function nest(k: Token, cx: number, cy: number, w: number, plain = false): string {
  return `<svg x="${cx - w / 2}" y="${cy - w * 0.5}" width="${w}" height="${w * 1.04}" viewBox="${VIEWBOX}">${gemInner(k, plain)}</svg>`;
}

const goldBall = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#goldBall)"/>`;
const pearl = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#pearl)"/>`;

/** 引き立て役の色（割引の色の2つ先） */
function accent(g: Gem): Gem {
  return GEMS[(GEMS.indexOf(g) + 2) % 5];
}

function quad(p0: Pt, p1: Pt, p2: Pt, t: number): Pt {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
}

// ---------------------------------------------------------------- ジュエリー（viewBox 0 0 200 150）

function earrings(g: Gem, clip: boolean): string {
  const one = (cx: number) =>
    (clip
      ? `${goldBall(cx, 40, 9)}<circle cx="${cx}" cy="40" r="5" fill="none" stroke="#fff3c9" stroke-opacity=".5"/>`
      : `<path d="M${cx} 50 C${cx} 26 ${cx + 20} 22 ${cx + 22} 38" fill="none" stroke="url(#gold)" stroke-width="3" stroke-linecap="round"/>${goldBall(cx, 52, 5)}`) +
    `<line x1="${cx}" y1="${clip ? 48 : 52}" x2="${cx}" y2="68" stroke="url(#gold)" stroke-width="2.5"/>
     <circle cx="${cx}" cy="68" r="3.5" fill="none" stroke="url(#gold)" stroke-width="2"/>
     ${nest(g, cx, 94, 50)}`;
  return one(62) + one(138);
}

function pendant(g: Gem, small: boolean): string {
  const w = small ? 50 : 66;
  return `<path d="M24 6 Q100 ${small ? 70 : 78} 176 6" fill="none" stroke="url(#gold)" stroke-width="2" stroke-dasharray="3 2"/>
    <circle cx="100" cy="${small ? 45 : 50}" r="5" fill="none" stroke="url(#gold)" stroke-width="2.5"/>
    ${nest(g, 100, small ? 82 : 92, w)}
    ${small ? goldBall(78, 70, 3) + goldBall(122, 70, 3) : ''}`;
}

function bracelet(g: Gem, anklet: boolean): string {
  const a = accent(g);
  return `<ellipse cx="100" cy="78" rx="78" ry="${anklet ? 30 : 40}" fill="none" stroke="#4d3709" stroke-width="5"/>
    <ellipse cx="100" cy="78" rx="78" ry="${anklet ? 30 : 40}" fill="none" stroke="url(#gold)" stroke-width="3.5" stroke-dasharray="${anklet ? '2 3' : '6 2'}"/>
    ${nest(a, 56, anklet ? 100 : 108, 22)}${nest(a, 144, anklet ? 100 : 108, 22)}
    ${nest(g, 100, anklet ? 106 : 116, 42)}`;
}

function flower(g: Gem, pin: boolean): string {
  let petals = '';
  for (let i = 0; i < 8; i++) {
    const deg = i * 45;
    petals += `<ellipse cx="100" cy="46" rx="11" ry="26" transform="rotate(${deg} 100 72)" fill="url(#gold)" stroke="#6b4d10" stroke-width="1"/>`;
  }
  let beads = '';
  for (let i = 0; i < 8; i++) {
    const deg = (i * 45 + 22.5) * D;
    beads += pearl(100 + Math.sin(deg) * 40, 72 - Math.cos(deg) * 40, 4.5);
  }
  return (
    (pin
      ? `<path d="M20 128 L176 34" stroke="url(#gold)" stroke-width="4" stroke-linecap="round"/>`
      : '') + petals + beads + nest(g, 100, 72, 56)
  );
}

function ring(g: Gem): string {
  return `<ellipse cx="100" cy="100" rx="50" ry="36" fill="none" stroke="#4d3709" stroke-width="12"/>
    <ellipse cx="100" cy="100" rx="50" ry="36" fill="none" stroke="url(#gold)" stroke-width="9"/>
    <ellipse cx="100" cy="100" rx="45.5" ry="31.5" fill="none" stroke="#fff3c9" stroke-opacity=".35" stroke-width="1.2"/>
    <path d="M86 70 L114 70 L108 58 L92 58Z" fill="url(#gold)"/>
    ${nest(g, 100, 38, 64)}
    ${goldBall(86, 22, 3.4)}${goldBall(114, 22, 3.4)}${goldBall(86, 56, 3.4)}${goldBall(114, 56, 3.4)}`;
}

function cufflinks(g: Gem): string {
  const one = (cx: number, cy: number) =>
    `<rect x="${cx - 30}" y="${cy - 30}" width="60" height="60" rx="10" fill="url(#gold)" stroke="#5c430f" stroke-width="2"/>
     <rect x="${cx - 24}" y="${cy - 24}" width="48" height="48" rx="7" fill="#1a1208" opacity=".45"/>
     ${nest(g, cx, cy, 46)}`;
  return one(62, 70) + one(138, 82);
}

function necklace(g: Gem, grand: boolean): string {
  const p0: Pt = [16, 6];
  const p1: Pt = [100, grand ? 150 : 130];
  const p2: Pt = [184, 6];
  let beads = '';
  const a = accent(g);
  const n = grand ? 9 : 7;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (Math.abs(t - 0.5) < 0.01) continue;
    const [x, y] = quad(p0, p1, p2, t);
    beads +=
      grand && i % 2 === 0 ? nest(a, x, y, 20) : pearl(x, y, grand ? 5.5 : 4.5);
  }
  const [cx, cy] = quad(p0, p1, p2, 0.5);
  return `<path d="M${p0[0]} ${p0[1]} Q${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]}" fill="none" stroke="url(#gold)" stroke-width="2.5"/>
    ${beads}
    ${nest(g, cx, cy + (grand ? 10 : 8), grand ? 58 : 46)}`;
}

function tiara(g: Gem, circlet: boolean): string {
  const a = accent(g);
  const B = (t: number) => quad([18, 128], [100, 88], [182, 128], t);
  let pearls = '';
  for (let t = 0.06; t <= 0.95; t += 0.08) {
    const [x, y] = B(t);
    pearls += pearl(x, y - 1, 4.2);
  }
  return `<path d="M18 128 Q100 88 182 128" fill="none" stroke="#4d3709" stroke-width="9" stroke-linecap="round"/>
    <path d="M18 128 Q100 88 182 128" fill="none" stroke="url(#gold)" stroke-width="6" stroke-linecap="round"/>
    ${
      circlet
        ? `<path d="M30 116 C60 90 80 70 100 64 C120 70 140 90 170 116" fill="none" stroke="url(#gold)" stroke-width="3"/>`
        : `<path d="M30 118 C46 98 58 90 66 102 C76 74 88 58 100 46 C112 58 124 74 134 102 C142 90 154 98 170 118" fill="none" stroke="url(#gold)" stroke-width="3.5" stroke-linejoin="round"/>
           <path d="M48 112 C60 100 70 104 76 108 M152 112 C140 100 130 104 124 108" fill="none" stroke="url(#gold)" stroke-width="2"/>`
    }
    ${pearls}
    ${nest(a, 64, 92, 28)}${nest(a, 136, 92, 28)}
    ${nest(g, 100, circlet ? 80 : 66, circlet ? 44 : 50)}
    ${circlet ? '' : pearl(100, 30, 5)}`;
}

function crown(g: Gem): string {
  const a = accent(g);
  return `<path d="M30 128 L22 52 L62 86 L100 30 L138 86 L178 52 L170 128 Z" fill="url(#gold)" stroke="#5c430f" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M30 128 L22 52 L62 86 L100 30 L138 86 L178 52 L170 128 Z" fill="#1a1208" opacity=".18"/>
    <rect x="28" y="108" width="144" height="22" rx="4" fill="url(#gold)" stroke="#5c430f" stroke-width="2"/>
    ${pearl(22, 50, 7)}${pearl(100, 27, 7)}${pearl(178, 50, 7)}
    ${nest(a, 52, 118, 18)}${nest(a, 148, 118, 18)}
    ${nest(a, 76, 119, 14)}${nest(a, 124, 119, 14)}
    ${nest(g, 100, 84, 46)}`;
}

const ART: Record<string, (g: Gem) => string> = {
  ピアス: (g) => earrings(g, false),
  イヤリング: (g) => earrings(g, true),
  ペンダント: (g) => pendant(g, false),
  チャーム: (g) => pendant(g, true),
  ブレスレット: (g) => bracelet(g, false),
  アンクレット: (g) => bracelet(g, true),
  髪飾り: (g) => flower(g, true),
  ブローチ: (g) => flower(g, false),
  指輪: ring,
  カフス: cufflinks,
  ネックレス: (g) => necklace(g, false),
  首飾り: (g) => necklace(g, true),
  ティアラ: (g) => tiara(g, false),
  宝冠: (g) => tiara(g, true),
  王冠: crown,
};

export const ART_KINDS = Object.keys(ART);

const artCache = new Map<string, string>();
/** ジュエリーの絵の中身（viewBox 0 0 200 150） */
export function jewelryInner(kind: string, g: Gem): string {
  const key = `${kind}:${g}`;
  let s = artCache.get(key);
  if (!s) {
    s = (ART[kind] ?? ring)(g);
    artCache.set(key, s);
  }
  return s;
}
