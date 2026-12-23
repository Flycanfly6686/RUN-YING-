// 存檔模組（UI 文件 §7）。五個欄位；打卡鐘自動存到「目前使用中」的欄位，暫停選單可以手動存到任何一格。

export interface SaveData {
  version: number;
  /** v1.17：在 B1 時，帶著 1F 的存檔（回 1F 時還原） */
  returnTo?: SaveData;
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
    /** 放在背包、沒帶在身上的武器 */
    bag?: string[];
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
  /** v1.14 起：手動存檔時的位置（讀檔時直接站在這裡） */
  pos?: { x: number; z: number; yaw: number; y?: number };
  /** 手動存檔＝true（列表上顯示「手動」） */
  manual?: boolean;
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
export const SLOT_COUNT = 5;
const ACTIVE_KEY = 'xyk_active_slot';
let active = 1;
try {
  const n = Number(localStorage.getItem(ACTIVE_KEY));
  if (n >= 1 && n <= SLOT_COUNT) active = n;
} catch {
  /* ignore */
}
/** 目前使用中的欄位（打卡鐘自動存檔、被慰留後讀檔都用這格） */
export function activeSlot(): number {
  return active;
}
export function setActiveSlot(n: number): void {
  active = Math.max(1, Math.min(SLOT_COUNT, n));
  try {
    localStorage.setItem(ACTIVE_KEY, String(active));
  } catch {
    /* ignore */
  }
}
/** 最近存過的欄位（主選單「繼續遊戲」用）；沒有存檔回傳 0 */
export function latestSlot(): number {
  let best = 0;
  let bestT = '';
  for (let i = 1; i <= SLOT_COUNT; i++) {
    const r = readSave(i);
    if (r.ok && r.data.savedAt > bestT) {
      best = i;
      bestT = r.data.savedAt;
    }
  }
  return best;
}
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

export function readSave(slot = active): ReadResult {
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

export function hasSave(slot = active): boolean {
  return readSave(slot).ok;
}

export function deleteSave(slot = active): void {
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
