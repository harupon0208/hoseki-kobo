// 全体の流れ。正しい最新の状態（authRef）はすぐ確定して保存し、画面（shown）は events を順に再生して追いかける。
import { useCallback, useEffect, useRef, useState } from 'react';
import { chooseCpuAction } from '../game/ai';
import { applyAction, isValidAction } from '../game/engine';
import { clearSave, getDefaultStorage, loadGame, saveGame } from '../game/save';
import { createGame } from '../game/state';
import type { Action, GameEvent, GameState, SeatConfig } from '../game/types';
import { GameScreen } from './GameScreen';
import { GemDefs } from './gems/Gem';
import { type Settings, cpuDelayMs, loadSettings, saveSettings } from './settings';
import { StartScreen } from './StartScreen';
import { type Step, buildSteps, caption, stepCards, stepPlayer, viewAt } from './timeline';

const storage = getDefaultStorage();
const rng = Math.random;

/** 開発中の自動テスト用：?cpuDelay=0 で CPU の間を変えられる（本番ビルドでは無効） */
const DEV_CPU_DELAY = (() => {
  if (!import.meta.env.DEV) return null;
  const v = new URLSearchParams(location.search).get('cpuDelay');
  return v === null ? null : Number(v);
})();

interface Playback {
  from: GameState;
  to: GameState;
  steps: Step[];
  index: number;
}

/** 見ている人：手番の人が人間ならその人。CPU の番なら前に操作した人間（いなければ最初の人間） */
function viewer(view: GameState, last: number | null): number | null {
  const cur = view.players[view.current];
  if (cur.isHuman) return cur.id;
  return last ?? view.players.find((p) => p.isHuman)?.id ?? null;
}

export function App() {
  const [saved, setSaved] = useState<GameState | null>(() => loadGame(storage));
  const [screen, setScreen] = useState<'start' | 'game'>('start');
  const [shown, setShownState] = useState<GameState | null>(null);
  const [playback, setPlaybackState] = useState<Playback | null>(null);
  const [settings, setSettingsState] = useState<Settings>(() => loadSettings(storage));
  const [thinking, setThinking] = useState(false);
  const [lastHuman, setLastHuman] = useState<number | null>(null);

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

  const dispatch = useCallback(
    (a: Action) => {
      const s = authRef.current;
      if (!s || !isValidAction(s, a)) return;
      if (s.players[s.current].isHuman) setLastHuman(s.current);
      const r = applyAction(s, a, rng);
      authRef.current = r.state;
      if (r.state.phase === 'gameOver') {
        clearSave(storage);
        setSaved(null);
      } else {
        saveGame(storage, r.state);
        setSaved(r.state);
      }
      queueRef.current.push({ to: r.state, events: r.events });
      pump();
    },
    [pump],
  );

  // CPU の番：画面の再生が追いついてから、少し待って操作する
  const auth = authRef.current;
  const cpuTurn =
    screen === 'game' &&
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
      if (s && s.phase !== 'gameOver' && !s.players[s.current].isHuman) dispatch(chooseCpuAction(s));
    }, ms);
    return () => clearTimeout(t);
  }, [cpuTurn, shown, dispatch, settings.speed]);

  const begin = (s: GameState) => {
    authRef.current = s;
    queueRef.current = [];
    setPlayback(null);
    setLastHuman(null);
    show(s);
    setScreen('game');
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
    // 再生の途中で抜けても、続きからは最新の状態で始まる
    if (authRef.current) show(authRef.current);
    setScreen('start');
  };

  const changeSettings = (s: Settings) => {
    setSettingsState(s);
    saveSettings(storage, s);
  };

  let body;
  if (screen === 'start' || !shown) {
    body = <StartScreen hasSave={!!saved} onStart={startGame} onContinue={continueGame} />;
  } else {
    const view = playback ? viewAt(playback.from, playback.to, playback.steps, playback.index) : shown;
    const step = playback ? playback.steps[playback.index] : null;
    const me = viewer(view, lastHuman);
    const canAct =
      !playback && me !== null && view.current === me && view.players[me].isHuman && view.phase !== 'gameOver';
    body = (
      <GameScreen
        view={view}
        me={me}
        canAct={canAct}
        caption={step ? caption(step, playback!.to) : null}
        flashCards={step ? stepCards(step) : []}
        flashPlayer={step ? stepPlayer(step) : null}
        thinking={thinking}
        onAction={dispatch}
        onSkip={finishPlayback}
        settings={settings}
        onSettings={changeSettings}
        onTitle={toTitle}
        onRematch={() => startGame(seatsRef.current)}
      />
    );
  }

  return (
    <div className={`app${settings.sparkle ? '' : ' still'}`}>
      <GemDefs />
      {body}
    </div>
  );
}
