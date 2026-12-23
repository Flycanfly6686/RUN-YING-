// 2F 執行長室：AI 分身、最終頭目執行長（三階段：本體 → AI 分身護盾 → 人資長加入）（劇情文件 §3.5）
import * as THREE from 'three';
import { Game, type GameCallbacks, type Checkpoint, wait } from '../game';
import { Level2, PHONE } from '../levels/level2';
import type { Enemy } from '../enemy';
import { Sales, Filer, HRChief } from '../enemies';
import { CeoBoss } from '../boss';
import { Printer, ChairSpider, Mannequin } from '../horrors';
import { CHAR } from '../sprites';
import type { Input } from '../input';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { tex } from '../textures';
import { SHOP_2F } from '../upgrades';
import { settings } from '../settings';
import { faceLook, faceBlink, faceRed, setKpiState, animateKpi } from '../ceo';

interface FaceScreen {
  mesh: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
  blink: number;
  next: number;
}

const CHECKPOINTS: Record<string, Checkpoint> = {
  l5_start: { x: 3.5, z: 3.5, yaw: Math.PI },
  l5_clock_1: { x: 28.5, z: 2.2, yaw: 0 },
  l5_clock_2: { x: 3.2, z: 16.5, yaw: Math.PI / 2 },
  l5_boss: { x: 16, z: 24.5, yaw: Math.PI / 2 },
};

export class Floor2 extends Game {
  readonly floor = 5;
  readonly floorName = '2F 執行長室';
  readonly signatureName = '執行長';
  protected readonly checkpoints = CHECKPOINTS;
  protected readonly noteIds = ['13', '14', '15'];
  protected readonly startCheckpoint = 'l5_start';
  protected override shopItems = SHOP_2F;
  protected override darkAmbient = 0x4a2a30;
  protected override fogColor = 0x0a0204;
  readonly lv: Level2;
  readonly boss: CeoBoss;
  private wave: Enemy[] = [];
  private hr: HRChief | null = null;
  /** 走廊螢幕：小創的臉，眼睛跟著玩家轉 */
  private faces: FaceScreen[] = [];
  private faceGlitch = 0;
  private faceGlitchNext = 9;
  private phone: 'idle' | 'ringing' | 'done' = 'idle';
  private phoneT = 0;
  private ceoLight = new THREE.PointLight(0xff3a3a, 0, 14, 1.2);

  constructor(ui: UI, input: Input, cb: GameCallbacks) {
    super(ui, input, cb, new Level2());
    // 突然倒塌：螢幕走廊（留一排能過）
    this.collapses.add({ id: 'screens', kind: 'rubble', regions: [[20, 8, 21, 9]], zones: [[24, 7, 27, 9]], line: '……這層樓撐不住了。' });
    const lv = (this.lv = this.level as Level2);
    for (const [x, z, c, i] of [
      [3, 3, 0x4dff88, 1.2],
      [12, 3, 0x6aa8ff, 1.4],
      [22, 3, 0x6aa8ff, 1.0],
      [31, 3, 0xffd9a0, 1.2],
      [10, 8, 0x6aa8ff, 1.2],
      [26, 8, 0x6aa8ff, 1.2],
      [6, 14, 0xffc8a0, 1.2],
      [6, 24, 0x4dff88, 1.4],
    ] as Array<[number, number, number, number]>) {
      const l = new THREE.PointLight(c, i, 9, 1.4);
      l.position.set(x, 2.4, z);
      this.scene.add(l);
    }
    this.ceoLight.position.set(24, 2.6, 19.5);
    this.scene.add(this.ceoLight);
    // 走廊的螢幕牆：每一台都是小創
    setKpiState('normal');
    lv.possessPortraits(false);
    const face = (x: number, z: number) => {
      const mat = new THREE.MeshLambertMaterial({ map: faceLook[2], emissive: 0xffffff, emissiveMap: faceLook[2], emissiveIntensity: 0.9 });
      const mesh = lv.onWall(mat, 1.4, 0.93, x + 0.5, z, 1.7);
      if (mesh) this.faces.push({ mesh, mat, blink: 0, next: 2 + Math.random() * 5 });
    };
    for (const x of [4, 9, 15, 20, 26, 32]) face(x, 9.5);
    for (const x of [9, 15, 20, 26, 32]) face(x, 7.5);
    // 執行長室的燈：檯燈、KPI 螢幕、窗外
    for (const [x, y, z, c, i, d] of [
      [28.4, 1.3, 27.3, 0xffc890, 1.4, 6],
      [24.5, 1.8, 12.2, 0x6aa8ff, 0.9, 9],
      [30.5, 2.0, 28.2, 0x4060a0, 0.5, 7],
      [19, 2.4, 26.5, 0xffb070, 0.6, 7],
    ] as Array<[number, number, number, number, number, number]>) {
      const l = new THREE.PointLight(c, i, d, 1.4);
      l.position.set(x, y, z);
      this.scene.add(l);
    }
    lv.clockAt(...lv.mark('k'));
    lv.clockAt(...lv.mark('l'));
    lv.exitAt(12.5, 24.5);

    // 走廊上的 AI 分身（前幾層的敵人）
    lv.marks.c.forEach(([x, z], i) => {
      const e = this.addEnemy({ id: `l5_c${i}`, seatX: x, seatZ: z, dir: 1, outfit: CHAR.clone, aggro: 4, leash: false });
      e.standIdle = true;
    });
    lv.marks.e.forEach(([x, z], i) => this.addCustomEnemy(new Sales({ id: `l5_s${i}`, seatX: x, seatZ: z, dir: 1, aggro: 7, leash: false })));
    lv.marks.f.forEach(([x, z], i) => this.addCustomEnemy(new Filer({ id: `l5_f${i}`, seatX: x, seatZ: z, aggro: 2.8 })));
    this.addCustomEnemy(new Printer({ id: 'l5_prn0', seatX: 24.5, seatZ: 1.5, aggro: 9, dir: 1 }));
    const prn = this.addCustomEnemy(new Printer({ id: 'l5_prn1', seatX: 1.5, seatZ: 8.5, aggro: 10 }));
    prn.faceX = 1;
    prn.faceZ = 0;
    for (const [i, [x, z]] of ([[28.5, 4.5], [31.5, 2.5], [29.5, 1.5]] as Array<[number, number]>).entries())
      this.addCustomEnemy(new ChairSpider({ id: `l5_chair${i}`, seatX: x, seatZ: z, aggro: 5, dir: i % 2 ? -1 : 1 }));
    const star = this.addCustomEnemy(new Mannequin({ id: 'l5_star0', seatX: 1.5, seatZ: 12.5, aggro: 9 }));
    star.faceX = 1;
    star.faceZ = 0;

    const [bx, bz] = lv.mark('b');
    this.boss = this.addCustomEnemy(new CeoBoss(bx, bz));
    this.scene.add(this.boss.fx);
    this.boss.onEvent = (ev) => void this.onBossEvent(ev);

    for (const c of ['o', 'r', 'q']) {
      const [x, z] = lv.mark(c);
      this.addProp(tex.note, x, 0.78, z + 0.7, 0.2);
    }
    lv.marks.t.forEach(([x, z], i) => this.addPickup(`l5_toner_${i}`, 'toner', x, z, true));
    this.addPickup('l5_ammo_1', 'ammo', ...lv.mark('a'), true);
    this.addPickup('l5_nails_1', 'nails', 33.5, 8.5, true);
    this.addPickup('l5_paper_1', 'paper', 1.6, 8.5, true);
    this.addPickup('l5_med_1', 'medkit', 11.5, 11.6, true);
    this.addPickup('l5_armor_1', 'armor', 1.6, 11.6, true);
    this.addPickup('l5_nails_2', 'nails', 15.5, 27.5, true);
    this.addPickup('l5_med_2', 'medkit', 33.5, 27.5, true);
    this.addPickup('l5_paper_2', 'paper', 33.5, 11.5, true);
    this.addPickup('l5_med_3', 'medkit', 15.5, 11.5, true);
    this.level.setDoorLocked('arena', true);
    this.level.setDoorLocked('toLobby', true);
    this.buildInteractables();
  }

  private at(c: string): { x: number; z: number } {
    const [x, z] = this.lv.mark(c);
    return { x, z };
  }

  private buildInteractables(): void {
    const t = this.triggers;
    this.add({ id: 'clock1', ...this.at('k'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l5_clock_1') });
    this.add({ id: 'clock2', ...this.at('l'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l5_clock_2') });
    this.add({ id: 'vending', ...this.at('m'), r: 2.5, label: () => '員工福利販賣機', act: () => this.openShop() });
    // 近戰武器：右上的辦公室
    this.placeWeapon('golf', 24.5, 2.5);
    this.add({
      id: 'door_arena', x: 12.5, z: 15, r: 1.6,
      label: () => (this.level.lockedDoors.has('arena') ? '執行長室' : null),
      act: () => {
        if (!t.has('l5_clock_2')) return this.ui.subtitle('（門旁的打卡鐘亮著。這可能是最後一次存檔了。）', '小穎', 3.5);
        this.level.setDoorLocked('arena', false);
        sfx.doorUnlock();
        this.ui.subtitle('「請進。」', '門後的聲音', 2);
        this.updateObjective();
      },
    });
    this.add({
      id: 'phone', x: PHONE[0], z: PHONE[1] - 0.8, r: 1.5,
      label: () => (this.phone === 'ringing' ? '接電話' : null),
      act: () => void this.answerPhone(),
    });
    this.add({
      id: 'note_13', ...this.at('o'), r: 1.6,
      label: () => (this.flags.note_found_13 ? null : '閱讀 會議桌上的簡報'),
      act: () => this.collectNote('note_13', '董事會簡報（機密）', '執行長室',
        '專案名稱：<b>永久員工計畫</b><br>・人力成本：-92%<br>・離職率：0%<br>・員工滿意度：100%（由 AI 填寫）<br><br>風險：<br>・尚未學習完成的員工可能嘗試離開<br>　→ 交由人資長處理'),
    });
    this.add({
      id: 'note_14', ...this.at('r'), r: 1.6,
      label: () => (this.flags.note_found_14 || this.phone === 'ringing' ? null : '閱讀 祕書桌上的便條'),
      act: () => this.collectNote('note_14', '祕書的便條', '執行長祕書',
        '執行長今天又問我：「你什麼時候要離職？」<br>我說我沒有要離職。<br>他說：「很好。大家都這麼說。」<br><br>我好像已經在這裡坐了很久。<br>我不記得我是哪一年來的。'),
    });
    this.add({
      id: 'note_15', ...this.at('q'), r: 1.6,
      label: () => (!t.has('l5_boss_down') || this.flags.note_found_15 ? null : '閱讀 執行長桌上的信'),
      act: () => this.collectNote('note_15', '沒有寄出去的信', '執行長',
        '致 董事會：<br>我想辭去執行長一職。<br><br>（下面是小創的回覆，印在同一張紙上）<br>「偵測到離職意圖。需要我幫您取消嗎？」<br><br>信紙的最下面，有十四個不同的人的簽名。<br>最後一格是空的。'),
    });
    this.add({
      id: 'door_lobby', x: 13.5, z: 24.9, r: 1.6,
      label: () => (this.level.lockedDoors.has('toLobby') ? '電梯廳' : null),
      act: () => this.ui.subtitle('「需要執行長簽核」', '門禁面板'),
    });
    this.add({
      id: 'stairs', ...this.at('x'), r: 2.4,
      label: () => (t.has('l5_boss_down') ? '搭電梯（1F 大廳）' : null),
      act: () => this.clearFloor(),
    });
  }

  protected override onFloorStart(): void {
    this.ui.floorCard('2F', '執行長室');
    setTimeout(() => this.ui.subtitle('……每一個螢幕上，都是小創。', '小穎', 4), 1500);
    setTimeout(() => {
      sfx.notify();
      this.ui.toast('小創', '小穎，歡迎來到 2 樓！執行長正在等您。他說，他想跟您聊聊您的「未來」。', 6);
    }, 5000);
  }

  protected updateObjective(): void {
    const t = this.triggers;
    if (!t.has('l5_clock_1')) this.ui.objective('到茶水間的打卡鐘打卡');
    else if (!t.has('l5_clock_2')) this.ui.objective('穿過螢幕走廊，到祕書室打卡');
    else if (!t.has('l5_boss_intro')) this.ui.objective('進入執行長室');
    else if (!t.has('l5_boss_down')) {
      if (this.boss.shielded) {
        const left = this.wave.filter((e) => e.alive).length;
        this.ui.objective(`打倒 AI 分身，解除護盾（還剩 ${left} 個）`);
      } else this.ui.objective(this.hr ? '打倒執行長（別被人資長碰到！）' : '打倒執行長');
    } else this.ui.objective('到執行長室西南的電梯，搭電梯下樓（1F）');
  }

  protected objectiveTarget(): { x: number; y: number; z: number } | null {
    const t = this.triggers;
    const m = (c: string, y = 1.8) => {
      const [x, z] = this.lv.mark(c);
      return { x, y, z };
    };
    if (!t.has('l5_clock_1')) return m('k', 2.1);
    if (!t.has('l5_clock_2')) return m('l', 2.1);
    if (!t.has('l5_boss_intro')) return { x: 13, y: 2.4, z: 15 };
    if (!t.has('l5_boss_down')) return null;
    return m('x', 1.6);
  }

  protected override clockMinutes(id: string): number {
    return id === 'l5_clock_2' ? 238 : 214;
  }

  protected override onLoaded(): void {
    const t = this.triggers;
    if (t.has('l5_clock_2')) this.level.setDoorLocked('arena', false);
    if (t.has('l5_boss_down')) {
      this.boss.remove();
      this.signatures = Math.max(this.signatures, 5);
      this.level.setDoorLocked('toLobby', false);
      this.ceoLight.intensity = 0.6;
      setKpiState('down');
    }
    if (t.has('l5_phone')) this.phone = 'done';
  }

  // ───────────────────── 頭目 ─────────────────────
  private async startBoss(): Promise<void> {
    this.triggers.add('l5_boss_intro');
    this.bumpAttempt('l5_boss_try');
    this.level.setDoorLocked('arena', true);
    this.cutscene = true;
    const p = this.player;
    p.frozen = true;
    p.yaw = Math.atan2(-(this.boss.x - p.x), -(this.boss.z - p.z));
    p.pitch = 0.05;
    this.ceoLight.intensity = 2.2;
    setKpiState('alert');
    await this.bossEntrance(this.boss, '創AI　創辦人兼執行長');
    if (this.dead) return;
    sfx.doorUnlock();
    sfx.scare();
    this.updateObjective();
    const lines: Array<[string, number]> = [
      ['小穎。我讀過你所有的離職面談——', 2800],
      ['喔，你還沒面談過。沒關係。', 2600],
      ['我們已經知道你會說什麼了。', 2600],
    ];
    for (const [l, ms] of lines) {
      this.ui.subtitle(l, '執行長', ms / 1000);
      await wait(ms);
    }
    if (this.dead) return;
    p.frozen = false;
    this.cutscene = false;
    this.boss.active = true;
    this.boss.hostile = true;
    this.ui.bossBar(this.boss.title, 1);
  }

  private async onBossEvent(ev: string): Promise<void> {
    if (ev === 'phase2') {
      this.ui.subtitle('我其實不需要你。我只需要你的資料。', '執行長', 4);
      this.player.shake = 0.6;
      sfx.glitch();
      await wait(1200);
      this.ui.hint('執行長張開了護盾：打倒所有 AI 分身', 4);
      this.lv.possessPortraits(true);
      const kinds = ['clone', 'sales', 'filer', 'clone'] as const;
      this.lv.marks.d.forEach(([x, z], i) => {
        const id = `l5_w${i}`;
        let e: Enemy;
        if (kinds[i] === 'sales') e = this.addCustomEnemy(new Sales({ id, seatX: x, seatZ: z, dir: 1, aggro: 0, leash: false }));
        else if (kinds[i] === 'filer') e = this.addCustomEnemy(new Filer({ id, seatX: x, seatZ: z, aggro: 0 }));
        else e = this.addEnemy({ id, seatX: x, seatZ: z, dir: 1, outfit: CHAR.clone, aggro: 0, leash: false });
        e.mesh.visible = false;
        e.glowEyes = true;
        this.summon(e, x, z, i * 0.4);
        this.wave.push(e);
      });
      this.updateObjective();
    } else if (ev === 'phase3') {
      this.ui.subtitle('人資長。帶她回座位。', '執行長', 3.5);
      setKpiState('hr');
      await wait(1500);
      const [hx, hz] = this.lv.mark('h');
      const hr = new HRChief('l5_hr', hx, hz);
      hr.chaseSpeed = 2.9;
      hr.sightRange = 30;
      hr.onLose = () => this.ui.subtitle('……躲起來也沒用喔。', '人資長', 2.5);
      this.addCustomEnemy(hr);
      this.summon(hr, hx, hz, 0);
      // 召喚完直接追
      setTimeout(() => {
        hr.hrMode = 'chase';
        this.ui.subtitle('小穎，我們談談就好。', '人資長', 3);
      }, 1500);
      this.hr = hr;
      this.ui.hint('人資長加入了：別被他碰到！碳粉匣的黑煙可以擋住他', 5);
      this.updateObjective();
    } else if (ev === 'hitPlayer') this.player.shake = Math.max(this.player.shake, 0.8);
  }

  protected override onEnemyDown(e: Enemy): void {
    if (e === this.boss) void this.bossDefeated();
    if (this.boss.shielded && this.wave.length && this.wave.every((w) => !w.alive)) {
      this.boss.dropShield();
      sfx.blackout();
      this.ui.subtitle('……不可能。分身是用你的同事做的。', '執行長', 3);
      this.ui.hint('護盾解除了！', 2.5);
    }
    this.updateObjective();
  }

  private async bossDefeated(): Promise<void> {
    this.triggers.add('l5_boss_down');
    this.ui.bossBar(null);
    sfx.execute();
    this.slowmo = 1.5;
    this.player.shake = 1;
    for (const w of this.wave) if (w.alive) w.kill();
    if (this.hr) {
      this.hr.remove();
      this.hr = null;
    }
    this.ui.alert(null);
    this.ceoLight.intensity = 0.6;
    setKpiState('down');
    this.lv.possessPortraits(false);
    this.ui.subtitle('……你以為下樓，就是離開了嗎？', '執行長', 4);
    this.addPickup('l5_boss_med', 'medkit', this.boss.x, this.boss.z + 0.8, false);
    await wait(2600);
    this.signatures = Math.max(this.signatures, 5);
    sfx.beep();
    this.ui.stampFx('離職單：簽名 5／5');
    await wait(1800);
    sfx.notify();
    this.ui.subtitle('簽核完成 5／5！您的離職申請已送出。請至 1F 大廳辦理最後手續。', '小創', 5);
    this.level.setDoorLocked('toLobby', false);
    sfx.doorUnlock();
    this.saveCheckpoint('l5_boss', true);
    this.updateObjective();
  }

  // ───────────────────── 擺設的演出 ─────────────────────
  protected override updateFloorEffects(dt: number): void {
    animateKpi(dt);
    this.updateFaces(dt);
    if (this.phone === 'ringing') {
      const on = Math.floor(this.phoneT * 4) % 2 === 0;
      (this.lv.phoneLed.material as THREE.MeshBasicMaterial).color.setHex(on ? 0xff2020 : 0x401010);
    }
  }

  /** 每個螢幕裡的小創都看著你；偶爾全部一起變紅 */
  private updateFaces(dt: number): void {
    const p = this.player;
    const v = new THREE.Vector3();
    const inCorridor = p.z > 6.3 && p.z < 10.2;
    if (this.faceGlitch > 0) this.faceGlitch -= dt;
    else if (inCorridor && this.triggers.has('l5_clock_1')) {
      this.faceGlitchNext -= dt;
      if (this.faceGlitchNext <= 0) {
        this.faceGlitchNext = 10 + Math.random() * 10;
        this.faceGlitch = settings.reduceFlicker ? 0.9 : 0.45;
        sfx.glitch();
      }
    }
    for (const f of this.faces) {
      v.set(p.x, 1.6, p.z);
      f.mesh.worldToLocal(v);
      const look = Math.max(-2, Math.min(2, Math.round(v.x / 1.8))) + 2;
      let t: THREE.Texture = faceLook[look];
      if (this.faceGlitch > 0) t = faceRed[look];
      else {
        f.next -= dt;
        if (f.next <= 0) {
          f.blink = 0.14;
          f.next = 2.5 + Math.random() * 5;
        }
        if (f.blink > 0) {
          f.blink -= dt;
          t = faceBlink;
        }
      }
      if (f.mat.map !== t) {
        f.mat.map = t;
        f.mat.emissiveMap = t;
        f.mat.needsUpdate = true;
      }
    }
  }

  private async answerPhone(): Promise<void> {
    this.phone = 'done';
    this.triggers.add('l5_phone');
    (this.lv.phoneLed.material as THREE.MeshBasicMaterial).color.setHex(0x401010);
    sfx.stopPhone();
    sfx.beep();
    const lines: Array<[string, string, number]> = [
      ['……祕書？', '電話裡的聲音', 2200],
      ['喔，是小穎啊。不用敲門，直接進來。', '電話裡的聲音', 3200],
      ['妳的位子，我已經幫妳留好了。', '電話裡的聲音', 3200],
    ];
    for (const [l, who, ms] of lines) {
      this.ui.subtitle(l, who, ms / 1000);
      await wait(ms);
    }
    sfx.beep();
    this.ui.subtitle('（嘟——嘟——嘟——）', '', 2);
  }

  protected override updateFloor(dt: number): void {
    const p = this.player;
    const t = this.triggers;
    // 走進祕書室：桌上的電話響了
    if (this.phone === 'idle' && p.x < 13 && p.z > 10.6 && p.z < 18) {
      this.phone = 'ringing';
      this.phoneT = 0;
      sfx.phoneRing();
    }
    if (this.phone === 'ringing') {
      this.phoneT += dt;
      if (this.phoneT > 5.4) {
        this.phone = 'done';
        t.add('l5_phone');
        (this.lv.phoneLed.material as THREE.MeshBasicMaterial).color.setHex(0x401010);
        this.ui.subtitle('……掛斷了。', '小穎', 2);
      }
    }
    if (!t.has('l5_boss_intro') && t.has('l5_clock_2') && p.x > 14.5 && p.z > 10.5) void this.startBoss();
    if (this.boss.active && this.boss.alive) this.ui.bossBar(this.boss.title, this.boss.frac);
    if (this.hr) this.ui.alert(this.hr.hrMode === 'chase' ? '人資長正在追你' : null);
    if (t.has('l5_boss_down') && !t.has('l5_stairs') && p.x < 12.5 && p.z > 18.5) {
      t.add('l5_stairs');
      this.clearFloor();
    }
  }
}
