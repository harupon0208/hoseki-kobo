// 全体の流れ。正しい最新の状態（authRef）はすぐ確定し、画面（shown）は events を順に再生して追いかける。
// オンライン（SPEC 10章）：ホストの端末が applyAction と CPU を持ち、状態と events を友達に配る。
// 友達は操作を送り、届いた状態を再生するだけ。
import { useCallback, useEffect, useRef, useState } from 'react';
import { chooseCpuAction } from '../game/ai';
import { applyAction, isValidAction } from '../game/engine';
import { clearSave, getDefaultStorage, loadGame, saveGame } from '../game/save';
import { createGame } from '../game/state';
import type { Action, GameEvent, GameState, SeatConfig } from '../game/types';
import { HOST_ID, isRoomCode, seatOf, seatsFor } from '../net/lobby';
import type { RoomMember } from '../net/protocol';
import { GuestRoom, type GuestHandlers, HostRoom, getClientId } from '../net/room';
import type { NetInfo } from '../net/stats';
import { defaultNetwork } from '../net/transport';
import { GameScreen } from './GameScreen';
import { GemDefs } from './gems/Gem';
import { type ConnIssue, ConnectionOverlay, GuestLobby, HostLobby, JoinForm } from './Online';
import { type Settings, cpuDelayMs, loadSettings, saveSettings } from './settings';
import { CPU_NAMES, StartScreen } from './StartScreen';
import { type Step, buildSteps, caption, stepCards, stepPlayer, viewAt } from './timeline';

const storage = getDefaultStorage();
const rng = Math.random;
const network = defaultNetwork();
const clientId = getClientId();
const NAME_KEY = 'hoseki-kobo:name';

/** 開発中の自動テスト用：?cpuDelay=0 で CPU の間を変えられる（本番ビルドでは無効） */
const DEV_CPU_DELAY = (() => {
  if (!import.meta.env.DEV) return null;
  const v = new URLSearchParams(location.search).get('cpuDelay');
  return v === null ? null : Number(v);
})();

/** 招待リンク（?room=1234）で開いたときの部屋コード */
const INVITED_CODE = (() => {
  const v = new URLSearchParams(location.search).get('room');
  return v && isRoomCode(v) ? v : null;
})();

/** 友達側：操作を送って返事がないとき、もう一度押せるようになるまで */
const RESEND_MS = 3000;
/** 友達側：通信が切れたとき、自動でつなぎ直し続ける時間 */
const RECONNECT_FOR_MS = 120_000;

interface Playback {
  from: GameState;
  to: GameState;
  steps: Step[];
  index: number;
}

type Screen =
  | { kind: 'start' }
  | { kind: 'game' }
  | { kind: 'hostLobby'; error: string | null }
  | { kind: 'join'; code: string; busy: boolean; error: string | null }
  | { kind: 'guestLobby'; members: RoomMember[]; count: number };

type Online =
  | { role: 'host'; room: HostRoom }
  | { role: 'guest'; room: GuestRoom | null; code: string; name: string };

function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}
function storeName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // 何もしない
  }
}

/** 1台で遊ぶときに見ている人：手番の人が人間ならその人。CPU の番なら前に操作した人間（いなければ最初の人間） */
function localViewer(view: GameState, last: number | null): number | null {
  const cur = view.players[view.current];
  if (cur.isHuman) return cur.id;
  return last ?? view.players.find((p) => p.isHuman)?.id ?? null;
}

export function App() {
  const [saved, setSaved] = useState<GameState | null>(() => loadGame(storage));
  const [screen, setScreen] = useState<Screen>(() =>
    INVITED_CODE ? { kind: 'join', code: INVITED_CODE, busy: false, error: null } : { kind: 'start' },
  );
  const [shown, setShownState] = useState<GameState | null>(null);
  const [playback, setPlaybackState] = useState<Playback | null>(null);
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings(storage));
  const [thinking, setThinking] = useState(false);
  const [lastHuman, setLastHuman] = useState<number | null>(null);

  // --- オンライン ---
  const [online, setOnlineState] = useState<Online | null>(null);
  const onlineRef = useRef<Online | null>(null);
  const setOnline = (o: Online | null) => {
    onlineRef.current = o;
    setOnlineState(o);
  };
  const [offline, setOffline] = useState<number[]>([]);
  const [connIssue, setConnIssue] = useState<ConnIssue | null>(null);
  const connIssueRef = useRef(connIssue);
  connIssueRef.current = connIssue;
  const [net, setNet] = useState<NetInfo | null>(null);
  const dropsRef = useRef(0);
  const [name, setName] = useState(loadName);
  const [, setRoomTick] = useState(0);
  /** オンラインでの自分の席 */
  const [mine, setMine] = useState<number | null>(null);
  /** 友達側：操作を送った時刻（返事の状態が届いたら null）。3秒たてばもう一度押せる */
  const [sentAt, setSentAt] = useState<number | null>(null);
  const sentRef = useRef<number | null>(null);
  const markSent = (t: number | null) => {
    sentRef.current = t;
    setSentAt(t);
  };

  const authRef = useRef<GameState | null>(null);
  const shownRef = useRef<GameState | null>(null);
  const playbackRef = useRef<Playback | null>(null);
  const queueRef = useRef<{ to: GameState; events: GameEvent[] }[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const seatsRef = useRef<SeatConfig[]>([]);

  const show = (s: GameState | null) => {
    shownRef.current = s;
    setShownState(s);
  };
  const setPlayback = (p: Playback | null) => {
    playbackRef.current = p;
    setPlaybackState(p);
  };

  /** 次の再生を始める（なければ何もしない） */
  const pump = useCallback(() => {
    while (!playbackRef.current) {
      const next = queueRef.current.shift();
      if (!next) return;
      const from = shownRef.current ?? next.to;
      const steps = buildSteps(next.events, settingsRef.current.speed);
      if (steps.length === 0) {
        show(next.to);
        continue;
      }
      setPlayback({ from, to: next.to, steps, index: 0 });
    }
  }, []);

  /** 変化を見せる（再生中なら、終わってから順に） */
  const present = useCallback(
    (to: GameState, events: GameEvent[]) => {
      queueRef.current.push({ to, events });
      pump();
    },
    [pump],
  );

  const finishPlayback = useCallback(() => {
    const p = playbackRef.current;
    if (!p) return;
    show(p.to);
    setPlayback(null);
    pump();
  }, [pump]);

  // 再生：コマごとに進める
  useEffect(() => {
    if (!playback) return;
    const step = playback.steps[playback.index];
    const t = setTimeout(() => {
      if (playback.index + 1 >= playback.steps.length) finishPlayback();
      else setPlayback({ ...playback, index: playback.index + 1 });
    }, step.ms);
    return () => clearTimeout(t);
  }, [playback, finishPlayback]);

  /** 操作を適用する（1台で遊ぶとき・ホスト） */
  const apply = useCallback(
    (a: Action) => {
      const s = authRef.current;
      if (!s || !isValidAction(s, a)) return;
      if (s.players[s.current].isHuman) setLastHuman(s.current);
      const r = applyAction(s, a, rng);
      authRef.current = r.state;
      const o = onlineRef.current;
      if (o?.role === 'host') o.room.publish(r.state, r.events);
      else if (!o) {
        // 状態はすぐ確定して保存する（再生中に閉じても保存は正しい）
        if (r.state.phase === 'gameOver') {
          clearSave(storage);
          setSaved(null);
        } else {
          saveGame(storage, r.state);
          setSaved(r.state);
        }
      }
      present(r.state, r.events);
    },
    [present],
  );

  const dispatch = useCallback(
    (a: Action) => {
      const s = authRef.current;
      if (!s || playbackRef.current || !isValidAction(s, a)) return;
      const o = onlineRef.current;
      if (o?.role === 'guest') {
        if (!o.room || (sentRef.current !== null && Date.now() - sentRef.current < RESEND_MS)) return;
        markSent(Date.now());
        o.room.sendAction(a);
        return;
      }
      apply(a);
    },
    [apply],
  );

  // 友達側：送った操作の返事が3秒こなければ、もう一度押せるようにする（画面を描き直す）
  useEffect(() => {
    if (sentAt === null) return;
    const t = setTimeout(() => setRoomTick((n) => n + 1), RESEND_MS + 50);
    return () => clearTimeout(t);
  }, [sentAt]);

  // CPU の番：画面の再生が追いついてから、少し待って操作する（オンラインではホストだけ）
  const auth = authRef.current;
  const cpuTurn =
    screen.kind === 'game' &&
    online?.role !== 'guest' &&
    !!auth &&
    !playback &&
    shown === auth &&
    auth.phase !== 'gameOver' &&
    !auth.players[auth.current].isHuman;
  useEffect(() => {
    if (!cpuTurn) {
      setThinking(false);
      return;
    }
    setThinking(true);
    const ms = DEV_CPU_DELAY ?? cpuDelayMs(settings.speed);
    const t = setTimeout(() => {
      setThinking(false);
      const s = authRef.current;
      if (s && s.phase !== 'gameOver' && !s.players[s.current].isHuman) apply(chooseCpuAction(s));
    }, ms);
    return () => clearTimeout(t);
  }, [cpuTurn, shown, apply, settings.speed]);

  const begin = (s: GameState) => {
    authRef.current = s;
    queueRef.current = [];
    setPlayback(null);
    setLastHuman(null);
    show(s);
    setScreen({ kind: 'game' });
  };

  const startGame = (seats: SeatConfig[]) => {
    seatsRef.current = seats;
    const s = createGame({ seats }, rng);
    saveGame(storage, s);
    setSaved(s);
    begin(s);
  };

  const continueGame = () => {
    if (!saved) return;
    seatsRef.current = saved.players.map((p) => ({ name: p.name, isHuman: p.isHuman }));
    begin(saved);
  };

  const toTitle = () => {
    setPlayback(null);
    queueRef.current = [];
    authRef.current = null;
    show(null);
    setMine(null);
    setOffline([]);
    setConnIssue(null);
    markSent(null);
    setSaved(loadGame(storage));
    setScreen({ kind: 'start' });
  };

  const changeSettings = (s: Settings) => {
    setSettingsState(s);
    saveSettings(storage, s);
  };

  // ---------------------------------------------------------- オンライン：共通

  /** オンラインの部屋から抜けて、タイトルへ */
  const roomToken = useRef(0);
  const leaveOnline = () => {
    roomToken.current++;
    const o = onlineRef.current;
    if (o?.role === 'host') o.room.close();
    if (o?.role === 'guest') o.room?.leave();
    setOnline(null);
    toTitle();
  };

  // ページを閉じたら部屋も閉じる（友達に知らせる）
  useEffect(() => {
    const onHide = (e: PageTransitionEvent) => {
      if (e.persisted) return;
      const o = onlineRef.current;
      if (o?.role === 'host') o.room.close();
      if (o?.role === 'guest') o.room?.leave();
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  // 通信のようすを5秒ごとに読む（往復時間・切れた回数）
  useEffect(() => {
    if (!online) {
      setNet(null);
      dropsRef.current = 0;
      return;
    }
    let alive = true;
    const poll = async () => {
      const o = onlineRef.current;
      if (!o) return;
      let info: NetInfo;
      if (o.role === 'host') info = { role: 'host', peers: await o.room.netStats() };
      else {
        const stats = o.room ? await o.room.stats() : null;
        const host = authRef.current?.players.find((p) => p.owner === HOST_ID)?.name ?? 'ホスト';
        info = { role: 'guest', peers: [{ name: host, stats, drops: dropsRef.current }] };
      }
      if (alive) setNet(info);
    };
    void poll();
    const t = setInterval(() => void poll(), 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [online, connIssue, offline]);

  // 画面に戻ってきたら：待ち時間を数え直してすぐ確認する。友達側で切れたままなら、つなぎ直す
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const o = onlineRef.current;
      if (o?.role === 'host') o.room.wake();
      if (o?.role === 'guest') {
        if (o.room) o.room.wake();
        else if (connIssueRef.current?.kind === 'lost') void reconnectRef.current(o.code);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, []);

  // 招待リンクの ?room= は、読んだら URL から消す（戻ったときに何度も開かないように）
  useEffect(() => {
    if (!INVITED_CODE) return;
    const url = new URL(location.href);
    url.searchParams.delete('room');
    history.replaceState(null, '', url);
  }, []);

  // ---------------------------------------------------------- ホスト

  const createRoom = async () => {
    const token = ++roomToken.current;
    setScreen({ kind: 'hostLobby', error: null });
    try {
      const room = await HostRoom.open(network, name.trim() || 'ホスト', rng, isValidAction);
      if (token !== roomToken.current) {
        room.close();
        return;
      }
      room.onChange = () => {
        setRoomTick((t) => t + 1);
        setOffline(room.offline());
      };
      room.onAction = (a) => {
        const cur = authRef.current;
        if (cur && isValidAction(cur, a)) apply(a);
      };
      setOnline({ role: 'host', room });
    } catch (e) {
      if (token !== roomToken.current) return;
      setScreen({ kind: 'hostLobby', error: e instanceof Error ? e.message : String(e) });
    }
  };

  const startOnline = () => {
    const o = onlineRef.current;
    if (o?.role !== 'host') return;
    const s = createGame({ seats: seatsFor(o.room.members, o.room.count, CPU_NAMES) }, rng);
    setMine(seatOf(s, HOST_ID) ?? null);
    o.room.start(s);
    begin(s);
  };

  // ---------------------------------------------------------- 友達

  const guestHandlers = (code: string): GuestHandlers => ({
    onRoom: (members, count) => setScreen({ kind: 'guestLobby', members, count }),
    onState: (state, events, off) => {
      setOffline(off);
      markSent(null);
      const first = authRef.current === null;
      authRef.current = state;
      setMine(seatOf(state, clientId) ?? null);
      if (first) begin(state);
      else present(state, events);
    },
    onPresence: setOffline,
    onReject: (reason) => {
      setOnline(null);
      authRef.current = null;
      show(null);
      setScreen({ kind: 'join', code, busy: false, error: reason });
    },
    onClosed: () => {
      if (onlineRef.current?.role === 'guest') onlineRef.current.room = null;
      setConnIssue({ kind: 'closed' });
    },
    onLost: () => {
      if (onlineRef.current?.role === 'guest') onlineRef.current.room = null;
      if (authRef.current) dropsRef.current += 1;
      void reconnect(code);
    },
  });

  const joinRoom = async (code: string, guestName: string) => {
    storeName(guestName);
    setName(guestName);
    setScreen({ kind: 'join', code, busy: true, error: null });
    try {
      const room = await GuestRoom.join(network, code, clientId, guestName, guestHandlers(code));
      setOnline({ role: 'guest', room, code, name: guestName });
      setScreen((s) => (s.kind === 'join' ? { kind: 'guestLobby', members: [], count: 0 } : s));
    } catch (e) {
      setScreen({ kind: 'join', code, busy: false, error: e instanceof Error ? e.message : String(e) });
    }
  };

  /**
   * 友達側：ホストとの通信が切れたら、つながるまで自動でつなぎ直す（2分まで。だめなら「もう一度つなぐ」）。
   * ホストのスマホが少し眠っていただけなら、起きたところでつながる
   */
  const reconnecting = useRef(false);
  const reconnect = async (code: string) => {
    if (reconnecting.current) return;
    reconnecting.current = true;
    setConnIssue({ kind: 'retrying' });
    const until = Date.now() + RECONNECT_FOR_MS;
    try {
      while (Date.now() < until) {
        const o = onlineRef.current;
        if (o?.role !== 'guest') return;
        try {
          const room = await GuestRoom.join(network, code, clientId, o.name, guestHandlers(code));
          if (onlineRef.current !== o) {
            room.leave();
            return;
          }
          o.room = room;
          markSent(null);
          setConnIssue(null);
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      if (onlineRef.current?.role === 'guest') setConnIssue({ kind: 'lost' });
    } finally {
      reconnecting.current = false;
    }
  };
  const reconnectRef = useRef(reconnect);
  reconnectRef.current = reconnect;

  // ---------------------------------------------------------- 表示

  const overlay = connIssue && online?.role === 'guest' && (
    <ConnectionOverlay issue={connIssue} onRetry={() => void reconnect(online.code)} onExit={leaveOnline} />
  );

  let body;
  if (screen.kind === 'hostLobby') {
    const room = online?.role === 'host' ? online.room : null;
    body = (
      <HostLobby
        code={room?.code ?? null}
        error={screen.error}
        members={room?.members ?? []}
        count={room?.count ?? 4}
        name={name}
        onName={(n) => {
          storeName(n);
          setName(n);
          room?.setHostName(n.trim() || 'ホスト');
        }}
        onCount={(n) => room?.setCount(n)}
        onStart={startOnline}
        onCancel={leaveOnline}
      />
    );
  } else if (screen.kind === 'join') {
    body = (
      <JoinForm
        key={screen.error ?? ''}
        initialCode={screen.code}
        name={name}
        busy={screen.busy}
        error={screen.error}
        onJoin={(code, n) => void joinRoom(code, n)}
        onCancel={leaveOnline}
      />
    );
  } else if (screen.kind === 'guestLobby' && online?.role === 'guest') {
    body = (
      <>
        <GuestLobby code={online.code} members={screen.members} count={screen.count} onLeave={leaveOnline} />
        {overlay}
      </>
    );
  } else if (screen.kind !== 'game' || !shown) {
    body = (
      <StartScreen
        hasSave={!!saved}
        onStart={startGame}
        onContinue={continueGame}
        onHostRoom={() => void createRoom()}
        onJoinRoom={() => setScreen({ kind: 'join', code: '', busy: false, error: null })}
      />
    );
  } else {
    const view = playback ? viewAt(playback.from, playback.to, playback.steps, playback.index) : shown;
    const step = playback ? playback.steps[playback.index] : null;
    const me = online ? mine : localViewer(view, lastHuman);
    const waiting = online?.role === 'guest' && sentAt !== null && Date.now() - sentAt < RESEND_MS;
    const canAct =
      !playback &&
      !waiting &&
      !(online?.role === 'guest' && connIssue) &&
      me !== null &&
      view.current === me &&
      view.players[me].isHuman &&
      view.phase !== 'gameOver';
    body = (
      <>
        <GameScreen
          view={view}
          me={me}
          canAct={canAct}
          caption={step ? caption(step, playback!.to) : null}
          flashCards={step ? stepCards(step) : []}
          flashPlayer={step ? stepPlayer(step) : null}
          thinking={thinking}
          waiting={waiting}
          onAction={dispatch}
          onSkip={finishPlayback}
          settings={settings}
          onSettings={changeSettings}
          onTitle={online ? leaveOnline : toTitle}
          onRematch={online ? undefined : () => startGame(seatsRef.current)}
          online={online?.role ?? null}
          offline={offline}
          net={net}
        />
        {overlay}
      </>
    );
  }

  return (
    <div className={`app${settings.sparkle ? '' : ' still'}`}>
      <GemDefs />
      {body}
    </div>
  );
}
