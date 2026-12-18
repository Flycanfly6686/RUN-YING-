// 進入點與狀態機（UI 文件 §18）：
// loading → tap_to_start → main_menu → in_game ⇄ paused；in_game → dead／ended
import './style.css';
// 封面圖（素材放在 game/素材庫/）
import coverUrl from '../素材庫/Gemini_Generated_Image_b9b329b161d9b29e.jpeg';
import * as THREE from 'three';
import { UI } from './ui';
import { Input, isTouch } from './input';
import { Game } from './game';
import { sfx } from './audio';
import { readSave, hasSave, deleteSave, writeSave, profile, saveProfile, clearAllData } from './save';

document.documentElement.style.setProperty('--cover', `url("${coverUrl}")`);

const canvas = document.getElementById('game') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setClearColor(0x10121c);

/** 內部渲染解析度：像素風的核心（UI 文件 §8.4 中＝480×270） */
const INTERNAL_H = 270;

const ui = new UI(uiRoot);
const input = new Input(canvas);
if (isTouch) input.buildTouchControls(ui.touchRoot);
document.body.classList.toggle('touch-mode', isTouch);
ui.onClearData = () => {
  clearAllData();
  location.reload();
};

type State = 'boot' | 'menu' | 'playing' | 'paused' | 'modal';
let state: State = 'boot';
let game: Game | null = null;

function setState(s: State): void {
  state = s;
  document.body.classList.toggle('ingame', s === 'playing' || s === 'paused');
}

function resize(): void {
  const aspect = window.innerWidth / window.innerHeight;
  renderer.setSize(Math.round(INTERNAL_H * aspect), INTERNAL_H, false);
  if (game) {
    game.camera.aspect = aspect;
    game.camera.updateProjectionMatrix();
  }
}
window.addEventListener('resize', resize);
resize();

// ───────────────────── 流程 ─────────────────────
ui.showLoading(() =>
  ui.showTapStart(() => {
    sfx.unlock();
    sfx.beep();
    goMenu();
  }),
);

function goMenu(): void {
  disposeGame();
  setState('menu');
  input.enabled = false;
  input.releaseLock();
  ui.setHudVisible(false);
  ui.showMenu({
    hasSave: hasSave(),
    onContinue: continueGame,
    onNew: newGame,
    onSettings: () => ui.showSettings(goMenu),
    onGuide: () => ui.showGuide(goMenu),
    onCredits: () => ui.showCredits(goMenu),
  });
}

function newGame(): void {
  if (hasSave()) ui.showConfirm('此欄位有存檔，開新遊戲將覆蓋。', startNew, goMenu, '覆蓋');
  else startNew();
}

function startNew(): void {
  // 測試捷徑：網址加 ?at=g 直接從 G 區開始
  if (new URLSearchParams(location.search).get('at') === 'g') {
    deleteSave();
    createGame();
    game!.warpTo('g');
    enterPlay();
    return;
  }
  // 第一次開新遊戲：先看一次遊戲指引（關閉的點擊／按鍵也能用來鎖定滑鼠）
  if (!profile.guideSeen) {
    profile.guideSeen = true;
    saveProfile();
    ui.showGuide(startNew, '開始上班');
    return;
  }
  deleteSave();
  createGame();
  game!.startPrologue();
  enterPlay();
}

function continueGame(): void {
  const r = readSave();
  if (!r.ok) {
    const msg = r.reason === 'corrupt' ? '存檔毀損，無法讀取。<br>（原資料已保留，不會被覆蓋）' : '找不到存檔。';
    ui.showConfirm(msg, goMenu, goMenu, '確定', '返回');
    return;
  }
  createGame();
  game!.loadFrom(r.data);
  enterPlay();
}

function createGame(): void {
  disposeGame();
  game = new Game(ui, input, { onDeath, onEnd, setCursor });
  resize();
}

function disposeGame(): void {
  if (game) {
    game.dispose();
    game = null;
  }
}

/** 必須在使用者點擊／按鍵的事件中呼叫，才能鎖定滑鼠 */
function enterPlay(): void {
  ui.hideScreen();
  ui.setHudVisible(true);
  input.clear();
  input.enabled = true;
  setState('playing');
  if (!isTouch) {
    void input.requestLock().then((ok) => {
      if (!ok && state === 'playing') waitForClick();
    });
  }
}

/** 販賣機開著時放開滑鼠（不算暫停）；關掉後鎖回去 */
let cursorFree = false;
function setCursor(free: boolean): void {
  if (isTouch) return;
  cursorFree = free;
  if (free) input.releaseLock();
  else if (state === 'playing') {
    void input.requestLock().then((ok) => {
      if (!ok && state === 'playing') waitForClick();
    });
  }
}

function pause(): void {
  if (state !== 'playing' && state !== 'paused') return;
  setState('paused');
  input.enabled = false;
  input.clear();
  sfx.stopHum();
  game?.closeModal();
  ui.showPause({
    onResume: resume,
    onGuide: () => ui.showGuide(pause),
    onSettings: () => ui.showSettings(pause, true),
    onMenu: () => ui.showConfirm('最後一次打卡後的進度將會遺失。', goMenu, pause, '回主選單'),
  });
}

function resume(): void {
  if (isTouch) {
    backToPlay();
    return;
  }
  void input.requestLock().then((ok) => {
    // 瀏覽器剛解除鎖定時可能拒絕，改成「點擊畫面回到工作」
    if (!ok) waitForClick();
  });
}

function waitForClick(): void {
  setState('paused');
  input.enabled = false;
  ui.showClickToResume(resume);
}

function backToPlay(): void {
  ui.hideScreen();
  input.clear();
  input.enabled = true;
  setState('playing');
  if (game?.mode === 'dark') sfx.startHum();
}

document.addEventListener('pointerlockchange', () => {
  if (isTouch) return;
  if (input.locked) {
    if (state === 'paused') backToPlay();
  } else if (state === 'playing' && !cursorFree) {
    // Esc 會強制解除鎖定 → 直接開暫停選單
    pause();
  }
});

// 切換分頁、縮小視窗：自動暫停（UI 文件 §15）
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') {
    input.releaseLock();
    pause();
  }
});
window.addEventListener('blur', () => {
  if (state === 'playing' && isTouch) pause();
});

// 遊戲中離開頁面的提示
// 開發版（start.bat）每次存檔會自動重新整理，不跳離開確認
window.addEventListener('beforeunload', (e) => {
  if (import.meta.env.DEV) return;
  if (state === 'playing' || state === 'paused') e.preventDefault();
});

function onDeath(info: { cause: string; time: string }): void {
  setState('modal');
  input.enabled = false;
  input.clear();
  input.releaseLock();
  ui.setHudVisible(false);
  // 死亡次數寫回存檔
  const r = readSave();
  if (r.ok) {
    r.data.stats.deaths++;
    writeSave(r.data);
  }
  const first = !profile.retainedSeen;
  profile.retainedSeen = true;
  saveProfile();
  ui.showRetained(first, info, continueGame, goMenu);
}

function onEnd(stats: { time: string; kills: number; executions: number; deaths: number; notes: number }): void {
  setState('modal');
  input.enabled = false;
  input.releaseLock();
  ui.setHudVisible(false);
  sfx.stopHum();
  ui.showEnd(stats, goMenu);
}

// 測試用：網址加上 ?debug 才會開啟
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as Record<string, unknown>).__xyk = {
    game: () => game,
    state: () => state,
    input,
    forcePlay: backToPlay,
  };
}

// ───────────────────── 主迴圈 ─────────────────────
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game) {
    if (state === 'playing') {
      if (input.consume('pause')) pause();
      else game.update(dt);
    } else game.sync();
    renderer.render(game.scene, game.camera);
  } else {
    renderer.clear();
  }
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
