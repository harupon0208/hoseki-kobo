# 宝石工房

仕様は SPEC.md。9章の実装ステップの順に進める。作り方の型はスキル browser-board-game（サイコロタウン c:\saikoro-town と同じやり方）。

## 決まりごと
- ルール（`src/game/`）は React に依存しない純粋な関数
- 操作はすべて Action → `applyAction` を通す
- ステップごとに Vitest と Playwright の両方を通してから報告し、コミット・プッシュする
- 名前・カードの中身・絵はオリジナル（市販ゲームのものは使わない）
- CPU の強さ・クセはユーザーが後で考える。こちらから提案しない

## 進み具合
- 2026-12-05：見た目の見本（宝石6種・カード・特別注文）をユーザーがOK。SPEC.md v0.1 を作成
  - ユーザー選択：別リポジトリ hoseki-kobo、カード表はこちらで作る、15点で勝ち、オンラインも最初の完成までに入れる
- ステップ1（ルール・CPU・テスト）完了（2026-12-05）
  - `src/game/`：types・cards（形と色のずらしでカード90枚を生成。名前も生成）・state・engine（`applyAction`・`legalActions`・`isValidAction`）・ai（素直な CPU）・save
  - Vitest 47件（各操作・払い方・10個の上限・特別注文・終わりと同点・パス・でたらめ操作で壊れない・CPU だけで最後まで・保存）。Playwright は仮の画面が開くことだけ
  - `npm run balance`：CPU 同士の集計（scripts/balance.test.ts）。1500ゲームで、平均25〜27周。手番順で勝率に差（3人：1番目27%・2番目39%、4人：2番目19%）。CPU が全員同じ考え方なので、カードより CPU の動きの影響と見ている。Lv3 の5点[7-4]はほとんど買われない
- ステップ2（CPU 対戦の画面）完了（2026-12-05）
  - `src/ui/gems/gemSvg.ts`：見本ページの宝石の描き方を移したもの。グラデーション等の定義は `GemDefs` でページに1回だけ置き、各宝石は同じ文字列を使い回す。ジュエリーの絵は種類（ピアス・指輪・ティアラなど15種）ごとの関数
  - `src/ui/timeline.ts`：events → コマ（take/buy/reserve/refill/discard/order/final/pass/turn/end）、`viewAt`、一言キャプション。速さ ふつう/はやい(0.35倍)/なし
  - `src/ui/App.tsx`：authRef（正しい最新）と shown（再生し終えたところ）、queueRef。CPU は再生が追いついてから `cpuDelayMs` 待って動く。見ている人＝手番の人間（CPU の番は前に操作した人間）
  - `src/ui/GameScreen.tsx`：見出し・一言の欄（再生中はタップで飛ばせる）・市場/自分/相手/ログ（スマホはタブ、768px 以上は3列）・カードのメニュー・宝石を戻す・特別注文を選ぶ・結果・設定
  - 宝石の選び方：タップで選ぶ（ちがう色3つまで）。選んでいる色をもう一度タップで「×2」（ほかの色は外れる）。場に3個以下ならその理由を出す。何も選んでいないときは「同じ色を2回タップで2つ」と案内（ユーザーが2個とれないと思った）
  - CSS の注意：`svg.gem` が width:100% なので、宝石の大きさを変えるときは `svg.gem.xxx` と書く（`.xxx` だけだと負ける）
  - e2e：`e2e/play.spec.ts`（10件×PC/スマホ）、`e2e/shots.spec.ts`（写真を test-results/shots/ に保存。目で確認用）
  - まだ：飛ぶ演出・効果音（ステップ4）、遊び方のページ（ステップ5）
- ステップ3（オンライン対戦）完了（2026-12-05）
  - `src/net/`：サイコロタウンの仕組みをそのまま（PeerJS は消した。CPU が指し示す pick・遊ぶバージョンの options もなし）。ホストが applyAction と CPU を持ち、状態と events を配る
  - 中継サーバー `relay/`（Cloudflare Workers + Durable Objects）：`wss://hoseki-kobo-relay.saikoro-town-relay.workers.dev`（サイコロタウンと同じアカウント・別の Worker）。relay の変更は `cd relay && npx wrangler deploy`（git push では反映されない）。自分のPCでは 8788 番（サイコロタウンは 8787）
  - App：オンラインのゲームは保存しない。友達は操作を送ってから3秒は押せない（返事がなければまた押せる）。結果画面はオンラインだと「部屋を出てタイトルへ」だけ
  - e2e：`online.spec.ts`（2タブ・?net=local）、`online-relay.spec.ts`（別ブラウザ・自分のPCの中継サーバー。回線切れも）。本番の中継サーバーで：`E2E_RELAY=wss://hoseki-kobo-relay.saikoro-town-relay.workers.dev npx playwright test e2e/online-relay.spec.ts`
