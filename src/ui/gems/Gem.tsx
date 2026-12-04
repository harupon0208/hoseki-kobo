// 宝石とジュエリーの絵の React 部品。
import { type CSSProperties, useState } from 'react';
import { CARDS } from '../../game/cards';
import type { Token } from '../../game/types';
import { GEM_DEFS, VIEWBOX, gemInner, jewelryInner } from './gemSvg';

/** ページに1回だけ置く（グラデーションなどの定義） */
export function GemDefs() {
  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute', width: 0, height: 0 }}
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: `<defs>${GEM_DEFS}</defs>` }}
    />
  );
}

let counter = 0;

/** 宝石1個。plain なら光らない（小さいアイコン用） */
export function Gem({ kind, plain, className }: { kind: Token; plain?: boolean; className?: string }) {
  // 光が走るタイミングを宝石ごとにずらす（そろって光ると不自然）。描き直しても変えない
  const [offset] = useState(() => (-((counter++ * 2.39) % 6.5)).toFixed(2) + 's');
  const delay = plain ? undefined : offset;
  return (
    <svg
      className={`gem${className ? ` ${className}` : ''}`}
      viewBox={VIEWBOX}
      aria-hidden="true"
      style={delay ? ({ '--d': delay } as CSSProperties) : undefined}
      dangerouslySetInnerHTML={{ __html: gemInner(kind, plain) }}
    />
  );
}

/** カードの絵 */
export function JewelryArt({ cardId }: { cardId: string }) {
  const c = CARDS[cardId];
  return (
    <svg
      className="art"
      viewBox="0 0 200 150"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: jewelryInner(c.kind, c.bonus) }}
    />
  );
}
