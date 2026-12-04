// ステップ1の仮の画面。ステップ2で CPU 対戦の画面に置き換える。
import { CARD_LIST, ORDER_LIST } from '../game/cards';

export function App() {
  return (
    <main
      style={{
        minHeight: '100vh',
        margin: 0,
        display: 'grid',
        placeItems: 'center',
        background: '#0d1830',
        color: '#ece6d6',
        fontFamily: 'system-ui, sans-serif',
        textAlign: 'center',
        padding: '0 16px',
      }}
    >
      <div>
        <h1 style={{ letterSpacing: '0.1em' }}>宝石工房</h1>
        <p>ただいま準備中です。</p>
        <p data-testid="counts" style={{ color: '#9ba5ba', fontSize: 13 }}>
          ジュエリーカード {CARD_LIST.length}枚・特別注文 {ORDER_LIST.length}枚
        </p>
      </div>
    </main>
  );
}
