// 通信の設定

/**
 * 中継サーバー（relay/ フォルダを Cloudflare に置いたもの）の場所。
 * ビルドのときに VITE_RELAY_URL で上書きできる
 */
export const RELAY_URL: string =
  import.meta.env.VITE_RELAY_URL ?? 'wss://hoseki-kobo-relay.saikoro-town-relay.workers.dev';
