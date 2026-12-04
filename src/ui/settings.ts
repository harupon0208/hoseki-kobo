// 設定（アニメーションの速さ・きらめき）。localStorage に保存する。
import type { StorageLike } from '../game/save';
import type { Speed } from './timeline';

export const SETTINGS_KEY = 'hoseki-kobo:settings';

export interface Settings {
  speed: Speed;
  /** 宝石の光が走る・きらめく */
  sparkle: boolean;
}

export const DEFAULT_SETTINGS: Settings = { speed: 'normal', sparkle: true };

const SPEEDS: Speed[] = ['normal', 'fast', 'none'];

export function loadSettings(storage: StorageLike | undefined): Settings {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const x = JSON.parse(raw) as Partial<Settings>;
    return {
      speed: SPEEDS.includes(x.speed as Speed) ? (x.speed as Speed) : DEFAULT_SETTINGS.speed,
      sparkle: typeof x.sparkle === 'boolean' ? x.sparkle : DEFAULT_SETTINGS.sparkle,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(storage: StorageLike | undefined, s: Settings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // 何もしない
  }
}

/** CPU が操作するまでの間（ミリ秒） */
export function cpuDelayMs(speed: Speed): number {
  return speed === 'normal' ? 1100 : speed === 'fast' ? 450 : 250;
}
