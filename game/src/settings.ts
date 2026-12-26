// 設定模組：預設值、讀寫、變更通知（UI 文件 §8、§8.7）

export interface Settings {
  version: number;
  master: number; // 0–100
  /** 分開調：音效（槍、怪物、腳步）、環境聲（整棟樓、電梯、雨）、人聲（喘氣、笑、低語） */
  sfxVol: number;
  ambVol: number;
  voiceVol: number;
  sensitivity: number; // 0–100（水平）
  sensitivityY: number; // 0–100（垂直）
  brightness: number; // 0–100
  reduceFlicker: boolean;
  officeWording: boolean;
  /** 目標箭頭＋任務欄距離 */
  guideArrow: boolean;
  /** 手機：準星對到敵人時自動攻擊 */
  autoAttack: boolean;
  /** 詭異濾鏡（顆粒、色差、暗角、畫面撕裂） */
  eerieFx: boolean;
  /** 省電模式：畫面最多每秒 30 張（手機比較不燙、比較省電） */
  batterySaver: boolean;
}

const KEY = 'xyk_settings';
const SETTINGS_VERSION = 1;

export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  master: 70,
  sfxVol: 100,
  ambVol: 100,
  voiceVol: 100,
  sensitivity: 50,
  sensitivityY: 50,
  brightness: 50,
  reduceFlicker: false,
  officeWording: true,
  guideArrow: true,
  autoAttack: true,
  eerieFx: true,
  batterySaver: false,
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      // 新增設定時自動補預設值
      const saved = JSON.parse(raw);
      // 舊設定只有一個靈敏度：垂直沿用同一個值
      if (saved.sensitivityY === undefined && typeof saved.sensitivity === 'number') saved.sensitivityY = saved.sensitivity;
      return { ...DEFAULT_SETTINGS, ...saved, version: SETTINGS_VERSION };
    }
  } catch {
    /* 無痕模式或資料損毀：用預設值 */
  }
  return { ...DEFAULT_SETTINGS };
}

export const settings: Settings = load();

const listeners: Array<() => void> = [];

export function onSettingsChange(fn: () => void): void {
  listeners.push(fn);
}

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* 寫入失敗不影響遊戲 */
  }
  listeners.forEach((fn) => fn());
}

export function resetSettings(): void {
  Object.assign(settings, DEFAULT_SETTINGS);
  saveSettings();
}

/** 滑鼠靈敏度：每像素旋轉的弧度（水平） */
export function lookSpeed(): number {
  return 0.0006 + (settings.sensitivity / 100) * 0.004;
}

/** 垂直靈敏度 */
export function lookSpeedY(): number {
  return 0.0006 + (settings.sensitivityY / 100) * 0.004;
}
