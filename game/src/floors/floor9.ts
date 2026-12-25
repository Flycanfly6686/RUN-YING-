// 9F 會議室層：碎紙機、業務、玻璃後的人資長、會議室 D 的「會議」、頭目林經理（劇情文件 §3.2）
import * as THREE from 'three';
import { Game, type GameCallbacks, type Checkpoint, wait } from '../game';
import { Level9, X, Z, isCorridor9 } from '../levels/level9';
import { settings } from '../settings';
import { WALL_H } from '../level';
import type { Enemy } from '../enemy';
import { Sales, HRChief } from '../enemies';
import { Printer, Operator, Mannequin } from '../horrors';
import { LinBoss } from '../boss';
import type { Input } from '../input';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { tex } from '../textures';
import { SHOP_9F } from '../upgrades';
import { isTouch } from '../input';

const CHECKPOINTS: Record<string, Checkpoint> = {
  l2_start: { x: X(31.5), z: 5.5, yaw: Math.PI },
  l2_clock_1: { x: X(33) + 0.5, z: 12.2, yaw: 0 },
  l2_clock_2: { x: X(15.5), z: 12.2, yaw: 0 },
  l2_boss: { x: X(12.5), z: 7.5, yaw: Math.PI / 2 },
};

export class Floor9 extends Game {
  readonly floor = 2;
  readonly floorName = '9F 會議室層';
  readonly signatureName = '林經理（部門經理）';
  protected readonly checkpoints = CHECKPOINTS;
  protected readonly noteIds = ['04', '05', '06'];
  protected readonly startCheckpoint = 'l2_start';
  protected override shopItems = SHOP_9F;
  protected override darkAmbient = 0x3a4658;
  protected override fogColor = 0x04060b;
  readonly lv: Level9;
  readonly boss: LinBoss;
  readonly hr: HRChief;
  private shredderProp: THREE.Mesh;
  private inviteProp: THREE.Mesh;
  private dIds: string[] = [];
  private hrT = 0;
  private bossAdds: Enemy[] = [];
  private addSeq = 0;
  private projLight = new THREE.PointLight(0xfff0c0, 0, 12, 1.3);
  /** 走廊的舊日光燈：偏暗，偶爾閃一閃（壞掉的幾盞閃得比較勤） */
  private lamps: Array<{ mat: THREE.MeshBasicMaterial; light: THREE.PointLight | null; base: number; next: number; flick: number; step: number; on: boolean; broken: boolean; x: number; z: number }> = [];

  constructor(ui: UI, input: Input, cb: GameCallbacks) {
    super(ui, input, cb, new Level9());
    // 突然倒塌：東側走廊（碎石，留一格能過）、南側走廊（整片塌到半空，要蹲著鑽；走廊是一圈，敵人會繞路）
    this.collapses.add({ id: 'east', kind: 'rubble', regions: [[35, 22, 36, 23]], zones: [[34, 17, 36, 19], [34, 26, 36, 28]], line: '……這棟樓在晃。' });
    this.collapses.add({ id: 'south', kind: 'low', regions: [[16, 27, 18, 29]], zones: [[11, 27, 13, 29], [21, 27, 23, 29]], line: '上面……！' });
    const lv = (this.lv = this.level as Level9);
    // 照明：玻璃會議室、茶水間、出口燈（走廊改成會閃的日光燈，見 buildCorridorLamps）
    const lights: Array<[number, number, number, number]> = [
      [17.5, 15.5, 0xcfe0ff, 1.3],
      [30, 30, 0xffd9a0, 1.4],
      [4.5, 5, 0x4dff88, 1.6],
    ];
    for (const [x0, z0, c, i] of lights) {
      const x = X(x0);
      const z = Z(z0);
      const l = new THREE.PointLight(c, i, 9, 1.4);
      l.position.set(x, 2.5, z);
      this.scene.add(l);
    }
    this.projLight.position.set(X(17.5), 2.2, 3);
    this.buildCorridorLamps();
    this.scene.add(this.projLight);
    lv.clockAt(...lv.mark('k'));
    lv.clockAt(...lv.mark('l'));
    lv.exitAt(X(4.5), 9.5);
    // 大會議室的投影幕（北牆）
    lv.onWall(new THREE.MeshLambertMaterial({ map: tex.projection, emissive: 0xffffff, emissiveMap: tex.projection, emissiveIntensity: 0.7 }), 5, 2.8, X(17.9), 1.5, 1.6);
    // 會議室 C 的白板（筆記⑤）
    lv.onWall(tex.whiteboard, 1.6, 1, ...lv.mark('r'), 1.5);

    // 敵人
    lv.marks.c.forEach(([x, z], i) => this.addEnemy({ id: `l2_c${i}`, seatX: x, seatZ: z, dir: i % 2 ? -1 : 1, outfit: i % 5, aggro: 3.5, leash: true }));
    lv.marks.e.forEach(([x, z], i) => this.addCustomEnemy(new Sales({ id: `l2_s${i}`, seatX: x, seatZ: z, dir: 1, aggro: 7, leash: false })));
    // 新的永久員工：南走廊西端的印表機頭、會議室 B 角落講電話的接線生、東側走廊底的「今日之星」
    const prn = this.addCustomEnemy(new Printer({ id: 'l2_prn0', seatX: 2.5, seatZ: 28.5, aggro: 10 }));
    prn.faceX = 1;
    prn.faceZ = 0;
    const op = this.addCustomEnemy(new Operator({ id: 'l2_op0', seatX: 6.5, seatZ: 25.5, aggro: 6 }));
    op.faceX = -1;
    op.faceZ = 0;
    this.addCustomEnemy(new Mannequin({ id: 'l2_star0', seatX: 35.5, seatZ: 25.5, aggro: 9, dir: -1 }));
    const [fx, fz] = lv.mark('f');
    this.addEnemy({ id: 'l2_file_amb', seatX: fx, seatZ: fz, dir: 1, outfit: 3, aggro: 0, leash: false }, true);
    // 會議室 D：拿了邀請函才出現
    lv.marks.d.forEach(([x, z], i) => {
      const id = `l2_d${i}`;
      this.dIds.push(id);
      if (i % 2) this.addEnemy({ id, seatX: x, seatZ: z, dir: 1, outfit: i, aggro: 0, leash: false }, true);
      else this.addCustomEnemy(new Sales({ id, seatX: x, seatZ: z, dir: 1, aggro: 0, leash: false })).mesh.visible = false;
    });
    // 人資長：玻璃後面
    const [wx, wz] = lv.mark('w');
    this.hr = this.addCustomEnemy(new HRChief('l2_hr', wx, wz));
    this.hr.mesh.visible = false;
    // 林經理
    const [bx, bz] = lv.mark('b');
    this.boss = this.addCustomEnemy(new LinBoss(bx, bz, X(10.5), X(24.5), 1));
    this.scene.add(this.boss.fx);
    this.boss.onEvent = (ev) => this.onBossEvent(ev);

    // 道具
    const [hx, hz] = lv.mark('h');
    this.shredderProp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.4), new THREE.MeshLambertMaterial({ map: tex.plastic, color: 0x9aa0a8 }));
    this.shredderProp.position.set(hx, 0.3, hz);
    this.scene.add(this.shredderProp);
    const [ix, iz] = lv.mark('i');
    this.inviteProp = this.addProp(tex.card, ix, 0.02, iz, 0.25);
    this.addProp(tex.note, ...this.xz('o'), 0.2);
    this.addProp(tex.note, ...this.xz('q'), 0.2);
    this.addPickup('l2_ammo_a', 'ammo', ...lv.mark('a'), true);
    this.addPickup('l2_ammo_n', 'ammo', X(25.5), 11.6, true);
    this.addPickup('l2_med_e', 'medkit', X(34), Z(23.5), true);
    this.addPickup('l2_paper_f', 'paper', X(24.5), Z(17.2), true);
    this.addPickup('l2_paper_p', 'paper', X(27.5), Z(31.4), true);
    this.addPickup('l2_battery_c', 'battery', X(4.6), Z(24.4), true);
    this.addPickup('l2_armor_d', 'armor', X(18.6), Z(24.4), true);
    this.addPickup('l2_paper_b1', 'paper', X(11.5), 8.5, true);
    this.addPickup('l2_med_b', 'medkit', X(23.5), 8.5, true);

    this.level.setDoorLocked('toBoss', true);
    this.level.setDoorLocked('toStairs', true);
    this.buildInteractables();
    this.addStash('l2_stash', this.lv.stashNotes[0], '躲在牆裡的業務', '業務部（名片上的名字被塗掉了）',
      '季末前我爬進來。他們以為我去拜訪客戶了。<br>' +
      '林經理每天在會議室裡對著空椅子做簡報。我在牆裡都聽得到。<br>' +
      '今天他念到我的名字，說我的業績「還有成長空間」。然後全場鼓掌。<br>' +
      '會議室裡明明沒有人。<br><br><b>他們不會蹲。走廊那邊有一段天花板塌了，從底下鑽過去，他們就追不上。</b>',
      [['armor', 9.6, 32.4], ['nails', 14.2, 33.4], ['medkit', 10.8, 33.5]]);
  }

  private buildCorridorLamps(): void {
    const spots: Array<[number, number, boolean]> = [];
    // 北、南走廊（3 格寬，燈在中線）
    for (const z of [12.5, 28.5]) for (const x of [3, 8, 13, 18, 23, 28, 33]) spots.push([x, z, x % 10 === 3]);
    // 西、東走廊
    for (const x of [2.5, 35.5]) for (const z of [16.5, 20.5, 24.5]) spots.push([x, z, z === 20.5]);
    const broken = new Set([2, 9, 17]);
    spots.forEach(([x, z, withLight], i) => {
      if (!isCorridor9(Math.floor(x), Math.floor(z))) return;
      const mat = new THREE.MeshBasicMaterial({ map: tex.ceilingLight, color: 0x8a93a0 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), mat);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, WALL_H - 0.02, z);
      this.scene.add(m);
      let light: THREE.PointLight | null = null;
      if (withLight) {
        light = new THREE.PointLight(0xc8d6ff, 1.15, 8, 1.5);
        light.position.set(x, WALL_H - 0.3, z);
        this.scene.add(light);
      }
      const b = broken.has(i);
      this.lamps.push({ mat, light, base: 1.15, next: b ? 1 + Math.random() * 3 : 6 + Math.random() * 24, flick: 0, step: 0, on: true, broken: b, x, z });
    });
  }

  private updateLamps(dt: number): void {
    const calm = settings.reduceFlicker;
    const p = this.player;
    for (const l of this.lamps) {
      if (calm) {
        if (!l.on) this.setLamp(l, true);
        continue;
      }
      if (l.flick > 0) {
        l.flick -= dt;
        l.step -= dt;
        if (l.step <= 0) {
          l.step = 0.03 + Math.random() * 0.09;
          this.setLamp(l, l.flick <= 0 ? true : !l.on);
          if (!l.on && Math.hypot(p.x - l.x, p.z - l.z) < 7) sfx.lampBuzz();
        }
        continue;
      }
      l.next -= dt;
      if (l.next <= 0) {
        l.flick = l.broken ? 0.4 + Math.random() * 1.2 : 0.15 + Math.random() * 0.5;
        l.next = l.broken ? 1.5 + Math.random() * 4 : 6 + Math.random() * 16;
        l.step = 0;
      }
    }
  }

  private setLamp(l: Floor9['lamps'][number], on: boolean): void {
    l.on = on;
    l.mat.color.setHex(on ? 0x8a93a0 : 0x1c2026);
    if (l.light) l.light.intensity = on ? l.base : l.base * 0.08;
  }

  /** 標記位置（地上道具的高度另外給） */
  private xz(c: string): [number, number, number] {
    const [x, z] = this.lv.mark(c);
    return [x, 0.02, z];
  }

  private buildInteractables(): void {
    const lv = this.lv;
    const t = this.triggers;
    this.add({ id: 'clock1', ...this.at('k'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l2_clock_1') });
    this.add({ id: 'clock2', ...this.at('l'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l2_clock_2') });
    this.add({ id: 'vending', ...this.at('m'), r: 2.5, label: () => '員工福利販賣機', act: () => this.openShop() });
    // 近戰武器：會議室角落
    this.placeWeapon('umbrella', X(11.5), Z(14.5));
    this.add({
      id: 'shredder', ...this.at('h'), r: 1.5,
      label: () => (t.has('l2_shredder') ? null : '拿起碎紙機'),
      act: () => this.takeShredder(),
    });
    this.add({
      id: 'invite', ...this.at('i'), r: 1.5,
      label: () => (t.has('l2_invite') ? null : '撿起 會議邀請'),
      act: () => this.takeInvite(),
    });
    this.add({
      id: 'door_boss', x: X(18), z: 11.4, r: 1.6,
      label: () => (this.level.lockedDoors.has('toBoss') && !t.has('l2_boss_intro') ? '大會議室' : null),
      act: () => {
        if (!t.has('l2_invite')) return this.ui.subtitle('「會議進行中：留才策略 Q4（主持人：林經理）。與會者請持邀請函入場。」', '門牌', 4);
        if (!t.has('l2_clock_2')) return this.ui.subtitle('（門旁的打卡鐘亮著。先打卡吧。）', '小穎', 3);
        this.level.setDoorLocked('toBoss', false);
        sfx.doorUnlock();
        this.ui.subtitle('（邀請函在感應器上「嗶」了一聲。）', '', 3);
        this.updateObjective();
      },
    });
    this.add({
      id: 'door_stairs', x: X(9.5), z: 5, r: 1.6,
      label: () => (this.level.lockedDoors.has('toStairs') ? '電梯廳' : null),
      act: () => this.ui.subtitle('「需要部門經理簽核」', '門禁面板'),
    });
    this.add({
      id: 'note_04', ...this.at('o'), r: 1.4,
      label: () => (this.flags.note_found_04 ? null : '閱讀 碎紙機旁的紙條'),
      act: () => this.collectNote('note_04', '碎紙機旁的紙條', '業務部 阿凱',
        '我把我的辭呈放進碎紙機三次。<br>每次拿出來，它都是完整的。<br>上面多了一行字：<b>「再考慮看看。」</b><br><br>碎紙機很好用。拿去吧。它對人比較有效。'),
    });
    this.add({
      id: 'note_05', ...this.at('r'), r: 1.6,
      label: () => (this.flags.note_found_05 ? '白板' : '閱讀 白板'),
      act: () => {
        if (this.flags.note_found_05) return this.ui.subtitle('（「留才策略 Q4」的腦力激盪。每一條都被圈起來了。）', '小穎');
        this.collectNote('note_05', '白板：留才策略 Q4 腦力激盪', '不明',
          '・離職申請改為「季度審核」<br>・電梯改由 AI 調度<br>・人資長常駐各樓層<br>・<b>員工的座位不會空下來</b><br><br>角落有一行很小的字：<br>「會議室的走廊是圓的。不要一直繞。往南走。」');
      },
    });
    this.add({
      id: 'note_06', ...this.at('q'), r: 1.4,
      label: () => (this.flags.note_found_06 ? null : '閱讀 冰箱上的便條'),
      act: () => this.collectNote('note_06', '冰箱上的便條', '9F 行政',
        '人資長會隔著玻璃看你。<br>不要跟他對到眼太久。<br><br>他現在還不會追你。<br><b>到了 4 樓就會了。</b>'),
    });
    this.add({
      id: 'stairs', x: X(4.5), z: 4.5, r: 2.6,
      label: () => (t.has('l2_boss_down') ? '搭電梯（7F）' : null),
      act: () => this.clearFloor(),
    });
    void lv;
  }

  private at(c: string): { x: number; z: number } {
    const [x, z] = this.lv.mark(c);
    return { x, z };
  }

  // ───────────────────── 事件 ─────────────────────
  protected override onFloorStart(): void {
    this.ui.floorCard('9F', '會議室層');
    setTimeout(() => this.ui.subtitle('……9 樓。會議室的燈全都關著。', '小穎', 4), 1500);
    setTimeout(() => {
      sfx.notify();
      this.ui.toast('小創', '提醒您：今晚 19:00 有一場會議「留才策略 Q4」。您是唯一的與會者。', 6);
    }, 5000);
  }

  private takeShredder(): void {
    this.triggers.add('l2_shredder');
    this.shredderProp.visible = false;
    this.giveWeapon('shredder', 12, isTouch ? '取得：碎紙霰彈槍（霰彈：近距離威力大）' : '取得：碎紙霰彈槍（霰彈：近距離威力大）　數字鍵 3 切換');
    // 文件室伏擊
    const amb = this.enemyById('l2_file_amb');
    setTimeout(() => {
      this.summon(amb, amb.x, amb.z, 0);
      sfx.scare();
    }, 1200);
    this.updateObjective();
  }

  private takeInvite(): void {
    this.triggers.add('l2_invite');
    this.inviteProp.visible = false;
    sfx.paper();
    this.ui.subtitle('會議邀請：留才策略 Q4。與會者：小穎。地點：大會議室。', '邀請函', 4);
    // 會議開始：門鎖上、召喚
    this.level.setDoorLocked('toD', true);
    setTimeout(() => {
      sfx.chime();
      this.ui.subtitle('會議開始。請勿提前離席。', '小創（廣播）', 4);
      this.dIds.forEach((id, i) => {
        const e = this.enemyById(id);
        this.summon(e, e.def.seatX, e.def.seatZ, 0.8 + i * 0.35);
      });
      this.triggers.add('l2_meeting');
      this.updateObjective();
    }, 1200);
  }

  private dLeft(): number {
    return this.dIds.filter((id) => this.enemyById(id).alive).length;
  }

  protected updateObjective(): void {
    const t = this.triggers;
    if (!t.has('l2_clock_1')) this.ui.objective('到走廊上的打卡鐘打卡');
    else if (!t.has('l2_shredder')) this.ui.objective('大會議室鎖著。到東側的文件室找找');
    else if (!t.has('l2_invite')) this.ui.objective('找到大會議室的會議邀請（南側的會議室 D）');
    else if (!t.has('l2_meeting_done')) this.ui.objective(t.has('l2_meeting') ? `會議中：撐過去（還剩 ${this.dLeft()} 人）` : '……');
    else if (!t.has('l2_clock_2')) this.ui.objective('回到大會議室門口打卡');
    else if (!t.has('l2_boss_intro')) this.ui.objective('用邀請函進入大會議室');
    else if (!t.has('l2_boss_down')) this.ui.objective('拿到林經理的簽名（躲在會議桌後面！）');
    else this.ui.objective('到大會議室西側搭電梯下樓');
  }

  protected objectiveTarget(): { x: number; y: number; z: number } | null {
    const t = this.triggers;
    const m = (c: string, y = 1.8) => {
      const [x, z] = this.lv.mark(c);
      return { x, y, z };
    };
    if (!t.has('l2_clock_1')) return m('k', 2.1);
    if (!t.has('l2_shredder')) return m('h', 1.4);
    if (!t.has('l2_invite')) return m('i', 1.2);
    if (!t.has('l2_meeting_done')) return null;
    if (!t.has('l2_clock_2')) return m('l', 2.1);
    if (!t.has('l2_boss_intro')) return { x: X(18), y: 2.4, z: 10.5 };
    if (!t.has('l2_boss_down')) return null;
    return m('x', 1.6);
  }

  protected override clockMinutes(id: string): number {
    return id === 'l2_clock_2' ? 74 : 58;
  }

  protected override onLoaded(): void {
    const t = this.triggers;
    if (t.has('l2_shredder')) this.shredderProp.visible = false;
    if (t.has('l2_invite')) this.inviteProp.visible = false;
    if (t.has('l2_meeting') && !t.has('l2_meeting_done')) {
      for (const id of this.dIds) {
        const e = this.enemyById(id);
        if (e.alive) e.ambush();
      }
      this.level.setDoorLocked('toD', true);
    }
    if (t.has('l2_boss_down')) {
      this.boss.remove();
      this.signatures = Math.max(this.signatures, 2);
      this.level.setDoorLocked('toBoss', false);
      this.level.setDoorLocked('toStairs', false);
    } else if (t.has('l2_clock_2') && t.has('l2_invite')) this.level.setDoorLocked('toBoss', false);
    const amb = this.enemyById('l2_file_amb');
    if (t.has('l2_shredder') && amb.alive) amb.ambush();
  }

  // ───────────────────── 頭目 ─────────────────────
  private async startBoss(): Promise<void> {
    this.triggers.add('l2_boss_intro');
    this.bumpAttempt('l2_boss_try');
    this.level.setDoorLocked('toBoss', true);
    this.cutscene = true;
    const p = this.player;
    p.frozen = true;
    p.yaw = Math.atan2(-(this.boss.x - p.x), -(this.boss.z - p.z));
    p.pitch = 0.05;
    this.projLight.intensity = 2;
    sfx.doorUnlock();
    this.updateObjective();
    await this.bossEntrance(this.boss, '業務部　簡報永遠講不完');
    if (this.dead) return;
    this.ui.subtitle('請坐。今天的議程只有一項——', '林經理', 3);
    await wait(2600);
    this.ui.subtitle('你的離職。我們先來看一下簡報。', '林經理', 3);
    await wait(2400);
    if (this.dead) return;
    p.frozen = false;
    this.cutscene = false;
    this.boss.active = true;
    this.boss.hostile = true;
    this.ui.bossBar(this.boss.title, 1);
    this.ui.hint('投影光束會掃過整個房間：躲在會議桌後面！', 5);
  }

  private onBossEvent(ev: string): void {
    if (ev === 'phase2') {
      this.ui.subtitle('業務部，進來報告一下。', '林經理', 3);
      this.callAdds();
    } else if (ev === 'call') this.callAdds();
    else if (ev === 'phase3') {
      this.ui.subtitle('下一張。下一張。下一張。', '林經理', 3);
      this.player.shake = 0.5;
    }
  }

  private callAdds(): void {
    const spots: Array<[number, number]> = [
      [X(12.5), 8.5],
      [X(22.5), 8.5],
    ];
    const alive = this.bossAdds.filter((e) => e.alive).length;
    for (let i = alive; i < 2; i++) {
      const [x, z] = spots[(this.addSeq + i) % 2];
      const e = this.addCustomEnemy(new Sales({ id: `l2_badd_${this.addSeq++}`, seatX: x, seatZ: z, dir: 1, aggro: 0, leash: false }));
      e.mesh.visible = false;
      e.glowEyes = true;
      this.summon(e, x, z, i * 0.4);
      this.bossAdds.push(e);
    }
  }

  protected override onEnemyDown(e: Enemy): void {
    if (e === this.boss) void this.bossDefeated();
    if (this.triggers.has('l2_meeting') && !this.triggers.has('l2_meeting_done') && this.dLeft() === 0) {
      this.triggers.add('l2_meeting_done');
      this.level.setDoorLocked('toD', false);
      sfx.doorUnlock();
      setTimeout(() => this.ui.subtitle('會議結束。感謝各位的參與。', '小創（廣播）', 3), 600);
      this.updateObjective();
    }
  }

  private async bossDefeated(): Promise<void> {
    this.triggers.add('l2_boss_down');
    this.ui.bossBar(null);
    sfx.execute();
    this.slowmo = 1.2;
    this.projLight.intensity = 0.4;
    for (const a of this.bossAdds) if (a.alive) a.kill();
    this.addPickup('l2_boss_paper', 'paper', this.boss.x + 0.6, this.boss.z + 1, false);
    this.addPickup('l2_boss_ammo', 'ammo', this.boss.x - 0.6, this.boss.z + 1, false);
    this.addPickup('l2_boss_med', 'medkit', this.boss.x, this.boss.z + 1.6, false);
    await wait(1200);
    this.signatures = Math.max(this.signatures, 2);
    sfx.beep();
    this.ui.stampFx('離職單：簽名 2／5');
    await wait(1500);
    sfx.notify();
    this.ui.subtitle('簡報結束！感謝您的參與。離職流程：進度 2／5。', '小創', 5);
    this.level.setDoorLocked('toStairs', false);
    sfx.doorUnlock();
    this.saveCheckpoint('l2_boss', true);
    this.updateObjective();
  }

  // ───────────────────── 每幀 ─────────────────────
  protected override updateFloor(dt: number): void {
    const p = this.player;
    const t = this.triggers;
    this.updateLamps(dt);
    // 人資長隔著玻璃看著你（拿到碎紙機之後，第一次走過北走廊）
    if (!t.has('l2_hr_watch') && t.has('l2_shredder') && p.z > 10.5 && p.z < Z(13) && p.x > X(12) && p.x < X(23)) {
      t.add('l2_hr_watch');
      this.hr.mesh.visible = true;
      this.hr.hrMode = 'watch';
      this.hrT = 5;
      sfx.heartbeat();
      setTimeout(() => sfx.heartbeat(), 600);
    }
    if (this.hrT > 0) {
      this.hrT -= dt;
      if (this.hrT <= 0) {
        this.hr.remove();
        sfx.glitch();
        this.ui.toast('人資部', '小穎，我們一直都看著你喔。', 5);
      }
    }
    // 走廊繞圈的錯覺
    if (!t.has('l2_loop') && t.has('l2_clock_1') && p.x < X(3) && p.z > Z(20)) {
      t.add('l2_loop');
      this.ui.subtitle('……這條走廊，剛剛是不是走過了？', '小穎', 3);
    }
    if (!t.has('l2_boss_intro') && t.has('l2_invite') && p.z < 9.3 && p.x > X(9) && p.x < X(27)) void this.startBoss();
    if (this.boss.active && this.boss.alive) this.ui.bossBar(this.boss.title, this.boss.frac);
    if (t.has('l2_boss_down') && p.x < X(7.5) && p.z < 9.5 && !t.has('l2_stairs')) {
      t.add('l2_stairs');
      this.clearFloor();
    }
  }
}
