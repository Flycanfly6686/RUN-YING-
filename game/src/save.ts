// 存檔模組（UI 文件 §7）。原型只用欄位 1。

export interface SaveData {
  version: number;
  slot: number;
  savedAt: string;
  playTimeSec: number;
  difficulty: 'easy' | 'normal' | 'hard';
  level: number;
  checkpoint: string;
  player: {
    hp: number;
    armor: number;
    weapons: string[];
    signatures: number;
    flashlightBattery: number;
    items: string[];
    /** v0.2 起：備彈、彈匣、目前武器（舊存檔沒有這些欄位時用預設值） */
    ammo?: Record<string, number>;
    clip?: Record<string, number>;
    current?: string;
    /** v0.3 起：加班費（販賣機貨幣）與已買的升級 */
    overtimePay?: number;
    upgrades?: string[];
  };
  world: {
    enemiesKilled: string[];
    pickupsTaken: string[];
    triggersFired: string[];
  };
  flags: Record<string, boolean>;
  stats: { kills: number; executions: number; deaths: number };
  /** v0.5 起：進入這層樓時的累計數字（結算畫面算「本層」用） */
  floorBase?: { kills: number; executions: number; deaths: number; time: number };
  /** v0.5 起：每層拿到的星數（樓層編號 → 0–3） */
  stars?: Record<string, number>;
}

export interface Profile {
  version: number;
  firstLaunchDone: boolean;
  notesCollected: string[];
  floorsVisited: number[];
  cleared: boolean;
  /** 「被慰留」演出是否完整看過（之後只播短版） */
  retainedSeen: boolean;
  /** 第一次開新遊戲時自動顯示過遊戲指引 */
  guideSeen: boolean;
  /** 看過的結局（A／B／C） */
  endingsSeen: string[];
}

export const SAVE_VERSION = 2;
const SLOT_KEY = (slot: number) => `xyk_save_${slot}`;
const PROFILE_KEY = 'xyk_profile';

function isValid(d: unknown): d is SaveData {
  if (!d || typeof d !== 'object') return false;
  const s = d as Partial<SaveData>;
  return (
    typeof s.version === 'number' &&
    typeof s.checkpoint === 'string' &&
    !!s.player &&
    typeof s.player.hp === 'number' &&
    !!s.world &&
    Array.isArray(s.world.triggersFired)
  );
}

export function writeSave(data: SaveData): boolean {
  try {
    localStorage.setItem(SLOT_KEY(data.slot), JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export type ReadResult = { ok: true; data: SaveData } | { ok: false; reason: 'empty' | 'corrupt' };

export function readSave(slot = 1): ReadResult {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SLOT_KEY(slot));
  } catch {
    return { ok: false, reason: 'empty' };
  }
  if (!raw) return { ok: false, reason: 'empty' };
  try {
    const parsed = JSON.parse(raw);
    // 存檔毀損時保留原資料，不覆蓋
    if (!isValid(parsed)) return { ok: false, reason: 'corrupt' };
    return { ok: true, data: migrate(parsed) };
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
}

function migrate(d: SaveData): SaveData {
  // 之後版本更新時在這裡轉換舊存檔
  return d;
}

export function hasSave(slot = 1): boolean {
  return readSave(slot).ok;
}

export function deleteSave(slot = 1): void {
  try {
    localStorage.removeItem(SLOT_KEY(slot));
  } catch {
    /* ignore */
  }
}

function loadProfile(): Profile {
  const base: Profile = {
    version: 1,
    firstLaunchDone: false,
    notesCollected: [],
    floorsVisited: [],
    cleared: false,
    retainedSeen: false,
    guideSeen: false,
    endingsSeen: [],
  };
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return { ...base, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return base;
}

export const profile: Profile = loadProfile();

export function saveProfile(): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* ignore */
  }
}

export function clearAllData(): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('xyk_'))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}
