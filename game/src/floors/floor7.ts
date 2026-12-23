// 7F 檔案室／機房：沒有燈、歸檔者、IT 阿哲（真相＋釘槍）、門禁卡（劇情文件 §3.3）
import * as THREE from 'three';
import { Game, type GameCallbacks, type Checkpoint, wait } from '../game';
import { Level7, UP_Y, CATWALK_MID, type CabinetFace } from '../levels/level7';
import { DECK_TEX } from '../level';
import { jolt } from '../postfx';
import { settings } from '../settings';
import type { Enemy } from '../enemy';
import { Sales, Filer } from '../enemies';
import { CeilingCrawler } from '../horrors';
import { CHAR } from '../sprites';
import type { Input } from '../input';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { tex } from '../textures';
import { SHOP_7F } from '../upgrades';
import { isTouch } from '../input';

const CHECKPOINTS: Record<string, Checkpoint> = {
  l3_start: { x: 31.5, z: 3.5, yaw: Math.PI },
  l3_clock_1: { x: 27.5, z: 9.3, yaw: 0 },
  l3_clock_2: { x: 25.5, z: 8.7, yaw: Math.PI },
  l3_sig: { x: 29.5, z: 17.6, yaw: Math.PI },
};

export class Floor7 extends Game {
  readonly floor = 3;
  readonly floorName = '7F 檔案室';
  readonly signatureName = '阿哲（IT 帳號停用）';
  protected readonly checkpoints = CHECKPOINTS;
  protected readonly noteIds = ['07', '08', '09'];
  protected readonly startCheckpoint = 'l3_start';
  protected override shopItems = SHOP_7F;
  protected override darkAmbient = 0x1c2a22;
  protected override fogColor = 0x000000;
  protected override fogFar = 12;
  protected override fillLight = 0.5;
  readonly lv: Level7;
  readonly azhe: Enemy;
  private cardProp: THREE.Mesh;
  private swarmIds: string[] = [];
  private talking = false;
  /** IT 控制室（樓上）值夜班的人：一直盯著監視器，背對樓梯 */
  readonly watcher: Enemy;
  private cctvLight: THREE.PointLight;
  private screenT = 0;
  private staticT = 6;
  private staticOn = -1;
  /** 鐵格柵走道：到過北邊的平台（回程才會塌）、開始搖晃的時間（−1＝還沒） */
  private catwalkArmed = false;
  private catwalkT = -1;
  /** 一起掉下去：落地時扣血（秒數內沒落地就算了） */
  private fallHurt = 0;
  private grates: Array<{ m: THREE.Mesh; vy: number; y0: number; rest: THREE.Euler; t: number; landed: boolean }> = [];
  private emergency: THREE.PointLight[] = [];
  private beacons: Array<{ light: THREE.PointLight; mat: THREE.MeshBasicMaterial; ph: number }> = [];
  private beaconT = 0;
  private blackout = false;
  private drawerT = 6;
  private drawers: Array<{ g: THREE.Group; face: CabinetFace; t: number; out: number }> = [];
  private usedFaces = new Set<CabinetFace>();

  constructor(ui: UI, input: Input, cb: GameCallbacks) {
    super(ui, input, cb, new Level7());
    // 突然倒塌：檔案室中間的走道，塌在玩家正前方的那一條
    this.collapses.add({
      id: 'archive',
      kind: 'rubble',
      regions: [[5, 21, 6, 22], [9, 21, 10, 22], [17, 21, 18, 22], [13, 18, 14, 19], [17, 18, 18, 19], [21, 18, 22, 19]],
      zones: [[1, 14, 22, 16]],
      line: '……上面有東西在動？',
    });
    const lv = (this.lv = this.level as Level7);
    // 機房的綠光、走廊的緊急照明；檔案室全黑
    for (const [x, z, c, i] of [
      [29, 12, 0x3dff7a, 1.6],
      [29, 17.5, 0x3dff7a, 1.6],
      [32.5, 18.5, 0xffe6b0, 1.2],
      [31.5, 4, 0x9fb8ff, 0.9],
      [20, 8.5, 0xff6a4a, 0.9],
      [5, 8.5, 0xff6a4a, 0.9],
      [29, 25, 0x4dff88, 1.4],
    ] as Array<[number, number, number, number]>) {
      const l = new THREE.PointLight(c, i, 9, 1.4);
      l.position.set(x, 2.4, z);
      this.scene.add(l);
      if (c === 0xff6a4a) {
        this.emergency.push(l);
        // 牆上的警示燈座：會慢慢明滅
        const mat = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.12), mat);
        lamp.position.set(x, 2.55, 8.07);
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.16), new THREE.MeshLambertMaterial({ color: 0x2a2a2a }));
        base.position.set(x, 2.45, 8.09);
        this.scene.add(lamp, base);
        this.beacons.push({ light: l, mat, ph: this.beacons.length * 1.7 });
      }
    }
    lv.clockAt(...lv.mark('k'));
    lv.clockAt(...lv.mark('l'));
    lv.exitAt(23.5, 24.5);

    // 敵人
    lv.marks.f.forEach(([x, z], i) => this.addCustomEnemy(new Filer({ id: `l3_f${i}`, seatX: x, seatZ: z, aggro: 2.8 })));
    lv.marks.e.forEach(([x, z], i) => this.addCustomEnemy(new Sales({ id: `l3_s${i}`, seatX: x, seatZ: z, dir: 1, aggro: 7, leash: false })));
    // 天花板上的東西：檔案室兩隻、出口那間一隻
    this.addCustomEnemy(new CeilingCrawler({ id: 'l3_cc0', seatX: 11.5, seatZ: 18.5, aggro: 8, outfit: 3 }));
    this.addCustomEnemy(new CeilingCrawler({ id: 'l3_cc1', seatX: 16.5, seatZ: 27.5, aggro: 8, outfit: 1 }));
    this.addCustomEnemy(new CeilingCrawler({ id: 'l3_cc2', seatX: 27.5, seatZ: 23.5, aggro: 7, outfit: 4 }));
    lv.marks.d.forEach(([x, z], i) => {
      const id = `l3_sw${i}`;
      this.swarmIds.push(id);
      this.addCustomEnemy(new Filer({ id, seatX: x, seatZ: z, aggro: 0 }));
    });
    // IT 阿哲：坐在機房的桌子前打字
    const [zx, zz] = lv.mark('z');
    this.azhe = this.addEnemy({ id: 'npc_azhe', seatX: zx, seatZ: zz, dir: 1, outfit: CHAR.azhe, aggro: 0, leash: false });
    this.azhe.hittable = false;
    this.azhe.hostile = false;
    // 樓上的 IT 控制室：小林三天沒下樓了，一直盯著監視器
    this.watcher = this.addEnemy({ id: 'l3_watch', seatX: 29.5, seatZ: 19.45, dir: 1, outfit: 5, aggro: 3.4, leash: false });
    this.watcher.y = this.watcher.homeY = UP_Y;
    this.cctvLight = new THREE.PointLight(0x7fe0b0, 1.1, 7, 1.5);
    this.cctvLight.position.set(29.5, UP_Y + 1.4, 19.5);
    this.scene.add(this.cctvLight);

    const [ix, iz] = lv.mark('i');
    this.cardProp = this.addProp(tex.keycard, ix, 0.02, iz, 0.25);
    for (const c of ['o', 'r', 'q']) {
      const [x, z] = lv.mark(c);
      this.addProp(tex.note, x, c === 'r' ? 0.78 : 0.02, z, 0.2);
    }
    this.addPickup('l3_battery_1', 'battery', 33, 5.5, true);
    this.addPickup('l3_battery_2', 'battery', 1.6, 11.6, true);
    this.addPickup('l3_battery_3', 'battery', 17.5, 18.5, true);
    this.addPickup('l3_ammo_a', 'ammo', ...lv.mark('a'), true);
    this.addPickup('l3_paper_1', 'paper', 13.5, 27.5, true);
    this.addPickup('l3_med_1', 'medkit', 21.5, 27.5, true);
    this.addPickup('l3_nails_1', 'nails', 24.6, 11.6, true);
    this.addPickup('l3_nails_2', 'nails', 9.5, 11.5, true);
    this.addPickup('l3_armor_1', 'armor', 33.5, 11.6, true);
    this.addPickup('l3_med_2', 'medkit', 24.6, 22.6, true);
    // 走道盡頭的維修平台（樓上）
    this.addPickup('l3_up_ammo', 'ammo', 34.45, 11.6, true, UP_Y);
    this.addPickup('l3_up_nails', 'nails', 33.5, 12.3, true, UP_Y);
    this.addPickup('l3_up_med', 'medkit', 33.6, 13.25, true, UP_Y);

    this.level.setDoorLocked('server', true);
    this.level.setDoorLocked('toStairs', true);
    this.buildInteractables();
    this.addStash('l3_stash', this.lv.stashNotes[0], '把自己歸檔的人', '檔案室（編號 7F-0000）',
      '我把自己的人事資料抽出來燒掉了。不存在的文件，他們找不到。<br>' +
      '晚上那些櫃子會自己打開，一格一格地找。找我。<br>' +
      '我在通風管裡聽著抽屜開關的聲音，數到天亮。<br><br>' +
      '<b>檔案櫃中間那條走道塌了。蹲下去鑽，檔案櫃後面的東西過不來。</b>',
      [['armor', 9.6, 3.4], ['battery', 15.5, 5.4], ['medkit', 12.5, 5.5]]);
  }

  private at(c: string): { x: number; z: number } {
    const [x, z] = this.lv.mark(c);
    return { x, z };
  }

  protected override setMode(mode: 'prologue' | 'dark'): void {
    super.setMode(mode);
    this.azhe.glowEyes = false;
  }

  private buildInteractables(): void {
    const t = this.triggers;
    this.add({ id: 'clock1', ...this.at('k'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l3_clock_1') });
    this.add({ id: 'clock2', ...this.at('l'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l3_clock_2') });
    this.add({ id: 'vending', ...this.at('m'), r: 2.5, label: () => '員工福利販賣機', act: () => this.openShop() });
    // 近戰武器：機房牆邊
    this.placeWeapon('extinguisher', 33.5, 12.5);
    this.add({
      id: 'server_door', x: 29, z: 9.4, r: 1.6,
      label: () => (this.level.lockedDoors.has('server') ? '敲門（機房）' : null),
      act: () => void this.knock(),
    });
    this.add({
      id: 'azhe', x: 31.5, z: 17.4, r: 1.8,
      label: () => (this.talking ? null : '和 阿哲 說話'),
      act: () => void this.talk(),
    });
    this.add({
      id: 'card', ...this.at('i'), r: 1.4,
      label: () => (t.has('l3_card') || !t.has('l3_met') ? null : '撿起 門禁卡'),
      act: () => this.takeCard(),
    });
    this.add({
      id: 'note_07', ...this.at('o'), r: 1.4,
      label: () => (this.flags.note_found_07 ? null : '閱讀 地上的檔案'),
      act: () => this.collectNote('note_07', '人事檔案（第 3,014 號）', '檔案室',
        '姓名：（塗黑）<br>職稱：資深工程師<br>離職日期：<s>2019/03/31</s><br>狀態：<b>已歸檔</b><br><br>備註：本員工之工作模式已完整學習，可由 AI 接手。<br>本人無須離職。'),
    });
    this.add({
      id: 'note_08', ...this.at('r'), r: 1.4,
      label: () => (this.flags.note_found_08 ? null : '閱讀 阿哲桌上的便條'),
      act: () => this.collectNote('note_08', '阿哲的便條', 'IT 阿哲',
        '小創的訓練資料：<br>・全體員工的聊天紀錄<br>・全體員工的工作紀錄<br>・<b>全體離職員工的「離職面談」錄音</b><br><br>它知道每個人想走的理由。<br>所以它知道怎麼讓每個人留下來。'),
    });
    this.add({
      id: 'note_09', ...this.at('q'), r: 1.4,
      label: () => (this.flags.note_found_09 ? null : '閱讀 櫃子底下的紙條'),
      act: () => this.collectNote('note_09', '櫃子底下的紙條', '歸檔前的某人',
        '它們怕光。<br>不是因為光會痛。<br>是因為被照到的時候，它們會想起自己原本長什麼樣子。'),
    });
    this.add({
      id: 'stairs_door', x: 22.5, z: 25.5, r: 1.6,
      label: () => (this.level.lockedDoors.has('toStairs') ? '電梯廳' : null),
      act: () => this.ui.subtitle('「帳號仍在使用中，無法通行」', '門禁面板'),
    });
    this.add({
      id: 'stairs', ...this.at('x'), r: 2.4,
      label: () => (t.has('l3_sig') ? '搭電梯（4F）' : null),
      act: () => this.clearFloor(),
    });
  }

  // ───────────────────── 劇情 ─────────────────────
  protected override onFloorStart(): void {
    this.ui.floorCard('7F', '檔案室');
    setTimeout(() => this.ui.subtitle('……全黑的。只有走廊盡頭有一點紅光。', '小穎', 4), 1500);
    setTimeout(() => this.ui.hint(isTouch ? '7 樓沒有燈：用手電筒。歸檔者怕光（被照到會變慢、受傷 ×1.5）' : '7 樓沒有燈：按 F 開手電筒。歸檔者怕光（被照到會變慢、受傷 ×1.5）', 6), 5000);
  }

  private async knock(): Promise<void> {
    if (this.talking) return;
    this.talking = true;
    sfx.hit();
    this.ui.subtitle('（叩、叩。）', '', 1.5);
    await wait(1400);
    this.ui.subtitle('……誰？你是人類吧？', '門後的聲音', 3);
    await wait(2400);
    this.ui.subtitle('眼睛沒有發光。好，進來。快點。', '門後的聲音', 3);
    await wait(1600);
    this.level.setDoorLocked('server', false);
    sfx.doorUnlock();
    this.talking = false;
    this.triggers.add('l3_door');
    this.updateObjective();
  }

  private async talk(): Promise<void> {
    const t = this.triggers;
    this.talking = true;
    if (!t.has('l3_met')) {
      const lines: Array<[string, number]> = [
        ['我是 IT 的阿哲。你是 12 樓的……小穎？你居然走到 7 樓了。', 3500],
        ['聽好，我只說一次。「小創」是用員工的資料訓練出來的。', 3500],
        ['每個想離職的人，都會被它學起來。學完了，人就不用走了——', 3500],
        ['外面那些「永久員工」，就是學完的樣子。', 3200],
        ['拿去。釘槍。比訂書機好用。', 2600],
      ];
      for (const [l, ms] of lines) {
        this.ui.subtitle(l, '阿哲', ms / 1000);
        await wait(ms);
      }
      this.giveWeapon('nailgun', 60, isTouch ? '取得：釘槍（按住連射）' : '取得：釘槍（按住左鍵連射）　數字鍵 4');
      t.add('l3_met');
      this.updateObjective();
      await wait(1500);
      this.ui.subtitle('電梯要「帳號停用」才搭得了。檔案室最深處有我的門禁卡，拿來給我。', '阿哲', 4.5);
      await wait(4500);
      this.ui.subtitle('……小心櫃子。它們在裡面。', '阿哲', 3);
      await wait(3200);
      this.ui.subtitle('還有，別上樓。控制室的小林……三天沒下來了。', '阿哲', 4);
    } else if (t.has('l3_card') && !t.has('l3_sig')) {
      this.ui.subtitle('拿到了？好。', '阿哲', 2);
      await wait(1800);
      sfx.beep();
      this.ui.subtitle('帳號「小穎」：停用。……小創現在認不出你了。暫時。', '阿哲', 4);
      await wait(2500);
      this.signatures = Math.max(this.signatures, 3);
      this.ui.stampFx('離職單：簽名 3／5');
      t.add('l3_sig');
      this.level.setDoorLocked('toStairs', false);
      sfx.doorUnlock();
      await wait(1800);
      this.ui.subtitle('4 樓是人資部。人資長在那裡。他打不死的——躲起來，別讓他看到你。', '阿哲', 5);
      await wait(5000);
      this.ui.subtitle('我？我留下來。總要有人關掉這些伺服器。……之後。', '阿哲', 4);
      this.saveCheckpoint('l3_sig', true);
    } else if (t.has('l3_sig')) {
      this.ui.subtitle('快走。電梯在檔案室東南邊。', '阿哲', 3);
    } else {
      this.ui.subtitle('門禁卡在檔案室最深處（西南角）。', '阿哲', 3);
    }
    this.talking = false;
    this.updateObjective();
  }

  private takeCard(): void {
    this.triggers.add('l3_card');
    this.cardProp.visible = false;
    sfx.pickup();
    this.ui.hint('取得：阿哲的門禁卡', 2.5);
    // 伏擊：緊急照明也熄了
    setTimeout(() => {
      sfx.blackout();
      this.setBlackout();
      this.swarmIds.forEach((id, i) => {
        const e = this.enemyById(id);
        this.summon(e, e.def.seatX, e.def.seatZ, 0.6 + i * 0.4);
      });
      this.ui.subtitle('（櫃子一個一個打開了。）', '', 3);
    }, 900);
    this.updateObjective();
  }

  protected updateObjective(): void {
    const t = this.triggers;
    if (!t.has('l3_clock_1')) this.ui.objective('打開手電筒，到走廊的打卡鐘打卡');
    else if (!t.has('l3_door')) this.ui.objective('機房裡好像有人。敲門');
    else if (!t.has('l3_met')) this.ui.objective('和機房裡的人說話');
    else if (!t.has('l3_card')) this.ui.objective('到檔案室最深處（西南角）拿門禁卡');
    else if (!t.has('l3_sig')) this.ui.objective('把門禁卡拿給阿哲');
    else this.ui.objective('到檔案室東南邊搭電梯下樓');
  }

  protected objectiveTarget(): { x: number; y: number; z: number } | null {
    const t = this.triggers;
    const m = (c: string, y = 1.8) => {
      const [x, z] = this.lv.mark(c);
      return { x, y, z };
    };
    if (!t.has('l3_clock_1')) return m('k', 2.1);
    if (!t.has('l3_door')) return { x: 29, y: 2.2, z: 10 };
    if (!t.has('l3_met')) return m('z', 2);
    if (!t.has('l3_card')) return m('i', 1.2);
    if (!t.has('l3_sig')) return m('z', 2);
    return m('x', 1.6);
  }

  protected override clockMinutes(id: string): number {
    return id === 'l3_clock_2' ? 131 : 102;
  }

  protected override onLoaded(): void {
    const t = this.triggers;
    if (t.has('l3_door')) this.level.setDoorLocked('server', false);
    if (t.has('l3_card')) {
      this.cardProp.visible = false;
      this.setBlackout();
      for (const id of this.swarmIds) {
        const e = this.enemyById(id);
        if (e.alive && !t.has('l3_sig')) e.ambush();
      }
    }
    if (t.has('l3_sig')) {
      this.signatures = Math.max(this.signatures, 3);
      this.level.setDoorLocked('toStairs', false);
    }
    if (this.flags.l3_catwalk_fell) this.dropCatwalk(true);
  }

  // ───────────────────── 樓上：控制室、會塌的走道 ─────────────────────
  /** 監視器：微微閃爍，偶爾有一台變成雜訊 */
  private updateScreens(dt: number): void {
    const s = this.lv.screens;
    const calm = settings.reduceFlicker;
    this.screenT -= dt;
    if (this.screenT <= 0) {
      this.screenT = 0.08;
      this.lv.staticTex.offset.set(Math.random(), Math.random());
      let sum = 0;
      for (const sc of s) {
        const k = calm ? 0.9 : 0.72 + Math.random() * 0.28;
        sc.mat.color.setScalar(k);
        sum += k;
      }
      this.cctvLight.intensity = 1.25 * (sum / s.length);
    }
    this.staticT -= dt;
    if (this.staticT > 0) return;
    if (this.staticOn >= 0) {
      s[this.staticOn].mat.map = s[this.staticOn].feed;
      this.staticOn = -1;
      this.staticT = 5 + Math.random() * 8;
    } else {
      this.staticOn = Math.floor(Math.random() * s.length);
      s[this.staticOn].mat.map = this.lv.staticTex;
      this.staticT = 0.4 + Math.random() * 0.8;
    }
  }

  /** 回程踩上中間那段：先晃一下，0.5 秒後整段掉下去 */
  private startCatwalk(): void {
    this.catwalkT = 0;
    sfx.creak();
    this.player.shake = Math.max(this.player.shake, 0.35);
    jolt(0.4);
    this.ui.subtitle('……！', '小穎', 1.2);
  }

  private dropCatwalk(restore = false): void {
    if (this.grates.length) return;
    this.flags.l3_catwalk_fell = true;
    const [x0, z0, x1, z1] = CATWALK_MID;
    const p = this.player;
    this.level.removeDeck(x0, z0, x1, z1);
    // 腳下真的空了才算一起掉下去（踩在隔壁那段的邊上就沒事）
    const on = !restore && p.y > 2.2 && this.level.groundAt(p.x, p.z, 0.3, p.y) < 1;
    // 站在上面的敵人一起掉下去
    for (const e of this.enemies)
      if (e.alive && e.y > 2 && e.x >= x0 && e.x < x1 + 1 && e.z >= z0 && e.z < z1 + 1) e.y = 0;
    const cx = (x0 + x1 + 1) / 2;
    const pieces: Array<{ w: number; d: number; z: number; rest: THREE.Euler; rail?: boolean }> = [
      { w: 2, d: 1, z: z0 + 0.5, rest: new THREE.Euler(0.22, 0.35, -0.1) },
      { w: 2, d: 1, z: z0 + 1.5, rest: new THREE.Euler(-0.32, -0.25, 0.16) },
      { w: 0.06, d: 2, z: z0 + 1, rest: new THREE.Euler(0.1, 0.5, 1.3), rail: true },
    ];
    for (const pc of pieces) {
      let mat: THREE.Material;
      if (pc.rail) mat = new THREE.MeshLambertMaterial({ color: 0xb8921f });
      else {
        const t = DECK_TEX.grate.clone();
        t.repeat.set(pc.w, pc.d);
        t.needsUpdate = true;
        mat = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide });
      }
      const m = new THREE.Mesh(new THREE.BoxGeometry(pc.w, pc.rail ? 0.06 : 0.1, pc.d), mat);
      const y0 = pc.rail ? 0.25 : 0.12;
      m.position.set(pc.rail ? x0 - 0.1 : cx, restore ? y0 : UP_Y - 0.12, pc.z);
      if (restore) m.rotation.copy(pc.rest);
      this.scene.add(m);
      this.grates.push({ m, vy: 0, y0, rest: pc.rest, t: restore ? 9 : -Math.random() * 0.12, landed: restore });
    }
    if (restore) return;
    sfx.cableSnap();
    p.shake = Math.max(p.shake, 0.6);
    jolt(1);
    this.makeNoise(cx, (z0 + z1 + 1) / 2, 14);
    if (on) this.fallHurt = 2.5;
  }

  private updateCatwalk(dt: number): void {
    const p = this.player;
    if (this.catwalkT >= 0 && !this.flags.l3_catwalk_fell) {
      this.catwalkT += dt;
      // 格柵往下沉、抖
      const m = this.lv.catwalkMesh;
      if (m) m.position.y = UP_Y - 0.125 - this.catwalkT * 0.06 + Math.sin(this.catwalkT * 60) * 0.01;
      if (this.catwalkT > 0.5) this.dropCatwalk();
    }
    for (const g of this.grates) {
      if (g.landed) continue;
      g.t += dt;
      if (g.t < 0) continue;
      g.vy -= 15 * dt;
      g.m.position.y += g.vy * dt;
      const k = Math.min(1, g.t / 0.55);
      g.m.rotation.set(g.rest.x * k, g.rest.y * k, g.rest.z * k);
      if (g.m.position.y <= g.y0) {
        g.m.position.y = g.y0;
        if (g.vy < -3) {
          g.vy = -g.vy * 0.22;
          if (g === this.grates[0]) {
            sfx.collapse(0.8);
            p.shake = Math.max(p.shake, 0.5);
            jolt(0.6);
          }
        } else {
          g.landed = true;
          g.m.rotation.copy(g.rest);
        }
      }
    }
    if (this.fallHurt > 0) this.fallHurt -= dt;
    if (this.fallHurt > 0 && !p.airborne && p.y < 0.3) {
      this.fallHurt = 0;
      this.hurtPlayer(10, '從機房的鐵格柵走道摔下去');
      p.shake = Math.max(p.shake, 0.7);
      setTimeout(() => this.ui.subtitle('……整段走道都塌了。', '小穎', 3), 900);
    }
  }


  private setBlackout(): void {
    this.blackout = true;
    this.emergency.forEach((l) => (l.intensity = 0));
    for (const b of this.beacons) b.mat.color.setHex(0x1a0806);
  }

  /** 走廊警示燈：像旋轉燈一樣一明一暗 */
  private updateBeacons(dt: number): void {
    if (this.blackout) return;
    this.beaconT += dt;
    const calm = settings.reduceFlicker;
    for (const b of this.beacons) {
      const s = Math.max(0, Math.sin(this.beaconT * (calm ? 1.2 : 2.6) + b.ph));
      const k = calm ? 0.6 + 0.4 * s : 0.15 + 0.85 * s * s;
      b.light.intensity = 0.25 + 1.1 * k;
      b.mat.color.setRGB(0.25 + 0.75 * k, 0.06 + 0.14 * k, 0.04 + 0.06 * k);
    }
  }

  /** 離機房越近，伺服器的嗡嗡聲越大 */
  private updateServerHum(): void {
    const p = this.player;
    const dx = Math.max(24 - p.x, 0, p.x - 35);
    const dz = Math.max(11 - p.z, 0, p.z - 21);
    const d = Math.hypot(dx, dz);
    sfx.humLevel(1 + 3 * Math.max(0, 1 - d / 8));
  }

  /** 檔案室：抽屜偶爾自己滑開，或櫃子裡傳出敲擊聲（在玩家身後、看不到的地方） */
  private updateDrawers(dt: number): void {
    for (const d of this.drawers) {
      if (d.t >= 1) continue;
      d.t = Math.min(1, d.t + dt / 0.35);
      const e = 1 - (1 - d.t) * (1 - d.t);
      d.g.position.set(d.face.x + d.face.fx * d.out * e, 0, d.face.z + d.face.fz * d.out * e);
    }
    const p = this.player;
    if (!this.triggers.has('l3_archive') || p.x > 23 || p.z < 10.5) return;
    this.drawerT -= dt;
    if (this.drawerT > 0) return;
    this.drawerT = 9 + Math.random() * 13;
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const cand = this.lv.cabinetFaces.filter((f) => {
      const dx = f.x - p.x;
      const dz = f.z - p.z;
      const dist = Math.hypot(dx, dz);
      return dist > 2.5 && dist < 8 && (dx * fwdX + dz * fwdZ) / dist < 0.3 && !this.usedFaces.has(f);
    });
    if (!cand.length) return;
    const f = cand[Math.floor(Math.random() * cand.length)];
    const vol = 1 - Math.hypot(f.x - p.x, f.z - p.z) / 10;
    if (this.drawers.length >= 12 || Math.random() < 0.35) {
      sfx.cabinetKnock(vol);
      return;
    }
    this.usedFaces.add(f);
    this.drawers.push({ g: this.makeDrawer(f), face: f, t: 0, out: 0.475 + 0.17 + Math.random() * 0.12 });
    sfx.drawer(vol);
  }

  private makeDrawer(f: CabinetFace): THREE.Group {
    const g = new THREE.Group();
    const row = Math.floor(Math.random() * 4);
    const y = row * 0.5 + 0.04;
    const along = f.fx ? [0.34, 0.8] : [0.8, 0.34];
    const body = new THREE.Mesh(new THREE.BoxGeometry(along[0], 0.42, along[1]), new THREE.MeshLambertMaterial({ color: 0x4c5356, map: tex.grain }));
    body.position.y = y + 0.21;
    const paper = new THREE.Mesh(new THREE.BoxGeometry(along[0] * 0.85, 0.06, along[1] * 0.85), new THREE.MeshLambertMaterial({ color: 0xe6e0cc, map: tex.grain }));
    paper.position.y = y + 0.44;
    paper.rotation.y = (Math.random() - 0.5) * 0.25;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(f.fx ? 0.03 : 0.24, 0.03, f.fx ? 0.24 : 0.03), new THREE.MeshLambertMaterial({ color: 0x9a9ea4 }));
    handle.position.set(f.fx * (along[0] / 2 + 0.015), y + 0.3, f.fz * (along[1] / 2 + 0.015));
    g.add(body, paper, handle);
    // 一開始藏在櫃子裡面
    g.position.set(f.x, 0, f.z);
    this.scene.add(g);
    return g;
  }

  protected override updateFloorEffects(dt: number): void {
    this.updateScreens(dt);
    this.updateCatwalk(dt);
    this.updateBeacons(dt);
    this.updateServerHum();
    this.updateDrawers(dt);
  }

  protected override updateFloor(): void {
    const p = this.player;
    const t = this.triggers;
    // 樓上：第一次走進控制室；走道盡頭的平台拿完東西，回程踩到中間那段就塌
    if (p.y > 2.4) {
      if (!t.has('l3_upstairs') && p.z > 17.6 && p.x < 32.5) {
        t.add('l3_upstairs');
        this.ui.subtitle('……他一直盯著螢幕。那幾台拍的是……機房？', '小穎', 4);
      }
      if (!this.flags.l3_catwalk_fell) {
        const [x0, z0, , z1] = CATWALK_MID;
        if (p.x > x0 - 0.3 && p.z < z0 - 0.4) this.catwalkArmed = true;
        if (this.catwalkArmed && this.catwalkT < 0 && p.x > x0 - 0.3 && p.z > z0 + 0.15 && p.z < z1 + 1) this.startCatwalk();
      }
    }
    if (!t.has('l3_archive') && p.z > 10.5 && p.x < 23) {
      t.add('l3_archive');
      this.ui.subtitle('……櫃子裡有聲音。', '小穎', 3);
    }
    if (t.has('l3_sig') && !t.has('l3_stairs') && p.x > 24 && p.z > 21.5) {
      t.add('l3_stairs');
      this.clearFloor();
    }
  }
}
