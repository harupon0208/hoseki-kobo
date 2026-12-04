// オンライン対戦の通信のようす：見出しの小さな札（📶）と、タップで開く詳しい表
import type { LinkStats, NetInfo } from '../net/stats';
import { Sheet } from './parts';

function routeLabel(s: LinkStats | null): string {
  if (!s) return '確認中';
  if (s.route === 'server') return 'サーバー';
  return s.route === 'relay' ? '中継' : '直接';
}

/** 札の文字。友達は「サーバー 40ms」、ホストは「サーバー2」。切れたことがあれば回数も */
export function netSummary(net: NetInfo): string {
  const drops = net.peers.reduce((n, p) => n + p.drops, 0);
  let text: string;
  if (net.role === 'guest') {
    const s = net.peers[0]?.stats ?? null;
    text = routeLabel(s) + (s?.rtt != null ? ` ${s.rtt}ms` : '');
  } else {
    const n = net.peers.filter((p) => p.stats).length;
    text = n > 0 ? `サーバー${n}` : '確認中';
  }
  if (drops > 0) text += ` ・切断${drops}`;
  return text;
}

/** 見出しは狭いので 📶 と切れた回数だけ */
export function NetBadge({ net, onClick }: { net: NetInfo; onClick: () => void }) {
  const drops = net.peers.reduce((n, p) => n + p.drops, 0);
  return (
    <button
      type="button"
      className="net-badge"
      onClick={onClick}
      aria-label={`通信のようす：${netSummary(net)}`}
      data-testid="net-badge"
    >
      📶{drops > 0 ? ` ${drops}` : ''}
    </button>
  );
}

export function NetSheet({ net, onClose }: { net: NetInfo; onClose: () => void }) {
  return (
    <Sheet title="通信のようす" onClose={onClose}>
      <ul className="net-list" data-testid="net-list">
        {net.peers.map((p) => (
          <li key={p.name}>
            <b>{net.role === 'guest' ? `${p.name}（ホスト）` : p.name}</b>
            <span>{routeLabel(p.stats)}</span>
            <span>{p.stats?.rtt != null ? `往復 ${p.stats.rtt}ms` : ''}</span>
            <span>切れた回数 {p.drops}回</span>
          </li>
        ))}
        {net.peers.length === 0 && <li className="muted">まだ友達がいません</li>}
      </ul>
      <p className="muted small">
        宝石工房の中継サーバー（Cloudflare）を通してやりとりしています。5秒ごとに更新。切れた回数はこのゲームの中で数えています。
      </p>
    </Sheet>
  );
}
