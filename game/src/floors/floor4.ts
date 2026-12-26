// 4F 人資部：人資長自由巡邏獵捕（打不死、抓到＝被慰留）。碳粉匣、置物櫃、人資部印章（劇情文件 §3.4）
import * as THREE from 'three';
import { Game, type GameCallbacks, type Checkpoint } from '../game';
import { Level4 } from '../levels/level4';
import { HRChief } from '../enemies';
import { Operator, Mannequin } from '../horrors';
import type { Input } from '../input';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { tex } from '../textures';
import { SHOP_4F } from '../upgrades';
import { isTouch } from '../input';
import type { ElevatorCar } from '../elevatorCar';
import type { TripJam } from './trip';

const CHECKPOINTS: Record<string, Checkpoint> = {
  l4_start: { x: 2.5, z: 2.5, yaw: Math.PI },
  l4_clock_1: { x: 5.5, z: 8.2, yaw: 0 },
  l4_clock_2: { x: 3.2, z: 25.5, yaw: Math.PI / 2 },
};

/** 人資長的巡邏路線（繞整層一圈） */
const ROUTE: Array<[number, number]> = [
  [28.5, 7.5], [20.5, 8.5], [12.5, 7.5], [4.5, 8.5], [3.5, 14.5], [3.5, 21.5], [11.5, 21.5], [19.5, 21.5],
  [27.5, 21.5], [33.5, 20.5], [32.5, 12.5], [24.5, 11.5], [16.5, 11.5], [8.5, 16.5], [22.5, 15.5], [31.5, 8.5],
];

const SEARCH_LINES = ['我知道你在這附近……', '小穎，我們談談就好。', '出來吧。條件都可以談。', '你的位子，我們一直幫你留著。'];

export class Floor4 extends Game {
  readonly floor = 4;
  readonly floorName = '4F 人資部';
  readonly signatureName = '人資部（核准章）';
  protected readonly checkpoints = CHECKPOINTS;
  protected readonly noteIds = ['10', '11', '12'];
  protected readonly startCheckpoint = 'l4_start';
  protected override shopItems = SHOP_4F;
  protected override darkAmbient = 0x4a4030;
  protected override fogColor = 0x0a0806;
  readonly lv: Level4;
  readonly hr: HRChief;
  private tonerProp: THREE.Mesh;
  private stampProp: THREE.Mesh;
  private searchLine = 0;
  private alertOn = false;
  private heartT = 0;
  /** 最後電梯卡住：人資長衝過來的演出 */
  private jam: { t: number; car: ElevatorCar; tx: number; tz: number; go: boolean; ready: boolean; said: number } | null = null;
  /** 香氛機冒出來的霧 */
  private mist: Array<{ s: THREE.Sprite; x: number; z: number; y0: number; t: number; life: number }> = [];

  constructor(ui: UI, input: Input, cb: GameCallbacks) {
    super(ui, input, cb, new Level4());
    // 突然倒塌：開放辦公區東側。聲音很大，人資長會過來查看
    this.collapses.add({ id: 'office', kind: 'rubble', regions: [[29, 15, 30, 16]], zones: [[27, 11, 34, 12]], noise: true, line: '……這麼大聲，人資長一定聽到了。' });
    const lv = (this.lv = this.level as Level4);
    for (const [x, z, c, i] of [
      [3, 3, 0x4dff88, 1.2],
      [10, 3, 0xffe0b0, 1.0],
      [18, 3, 0xffe0b0, 1.2],
      [28, 3, 0xffc890, 1.5],
      [8, 15, 0xffe0b0, 1.0],
      [24, 15, 0xffe0b0, 1.0],
      [17, 8, 0xffe0b0, 0.9],
      [5, 26, 0xffd9a0, 1.3],
      [31, 26, 0x4dff88, 1.4],
    ] as Array<[number, number, number, number]>) {
      const l = new THREE.PointLight(c, i, 9, 1.4);
      l.position.set(x, 2.4, z);
      this.scene.add(l);
    }
    lv.clockAt(...lv.mark('k'));
    lv.clockAt(...lv.mark('l'));
    lv.exitAt(30.5, 22.5);
    lv.marks.c.forEach(([x, z], i) => this.addEnemy({ id: `l4_c${i}`, seatX: x, seatZ: z, dir: i % 2 ? -1 : 1, outfit: (i + 2) % 5, aggro: 3, leash: true }));
    // 接線生：對著北牆小聲講電話。她一叫，人資長就聽得到
    this.addCustomEnemy(new Operator({ id: 'l4_op0', seatX: 20.5, seatZ: 1.5, aggro: 6, dir: -1 }));
    // 人資部的「今日之星」立牌：走廊東端
    const star = this.addCustomEnemy(new Mannequin({ id: 'l4_star0', seatX: 33.5, seatZ: 8.5, aggro: 9 }));
    star.faceX = -1;
    star.faceZ = 0;
    const [hx, hz] = lv.mark('h');
    this.hr = this.addCustomEnemy(new HRChief('l4_hr', hx, hz));
    this.hr.mesh.visible = false;
    this.hr.waypoints = ROUTE;
    this.hr.onSpot = () => {
      sfx.scare();
      this.ui.subtitle('找到你了，小穎。', '人資長', 2.5);
    };
    this.hr.onLose = () => this.ui.subtitle('……跑去哪了呢？', '人資長', 2.5);
    // 打不死，但打夠多下會暈倒十幾秒
    let hurtSaid = 0;
    this.hr.onHurt = (left) => {
      if (this.playTime - hurtSaid < 6) return;
      hurtSaid = this.playTime;
      this.ui.hint(left > 0.5 ? '人資長打不死……但他晃了一下' : '再幾下——他快站不穩了', 2.2);
    };
    this.hr.onDown = () => {
      this.player.shake = Math.max(this.player.shake, 0.3);
      this.ui.subtitle('……這、這不符合程序……', '人資長', 2.5);
      this.ui.hint('人資長暈倒了！趁現在快走（他十幾秒後就會爬起來）', 4);
    };
    this.hr.onUp = () => {
      sfx.scare();
      this.ui.subtitle('……我們剛剛談到哪了？', '人資長', 3);
    };
    // 腳步聲：分左右、隔牆變悶，16 公尺外聽不到
    this.hr.onStep = (running) => {
      const p = this.player;
      const dx = this.hr.x - p.x;
      const dz = this.hr.z - p.z;
      const d = Math.hypot(dx, dz);
      const vol = 1 - d / 16;
      if (vol <= 0) return;
      const pan = d > 0.1 ? (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / d : 0;
      const wall = !this.level.lineOfSight(p.x, p.z, this.hr.x, this.hr.z);
      sfx.footstep(vol * (wall ? 0.6 : 1), pan * 0.8, wall, running);
    };
    this.hr.onSearchNear = () => {
      sfx.heartbeat();
      this.ui.subtitle(SEARCH_LINES[this.searchLine++ % SEARCH_LINES.length], '人資長', 3);
    };

    const [tx, tz] = lv.mark('t');
    this.tonerProp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.16), new THREE.MeshLambertMaterial({ map: tex.tonerPickup }));
    this.tonerProp.position.set(tx, 0.07, tz);
    this.scene.add(this.tonerProp);
    const [ix, iz] = lv.mark('i');
    this.stampProp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.16), new THREE.MeshLambertMaterial({ map: tex.stamp }));
    this.stampProp.position.set(ix, 0.85, iz - 0.7);
    this.scene.add(this.stampProp);
    for (const c of ['o', 'r', 'q']) {
      const [x, z] = lv.mark(c);
      this.addProp(tex.note, x, c === 'r' ? 0.78 : 0.02, z + (c === 'r' ? 0.7 : 0), 0.2);
    }
    this.addPickup('l4_toner_1', 'toner', 20.5, 10.5, true);
    this.addPickup('l4_toner_2', 'toner', 2.5, 21.5, true);
    this.addPickup('l4_toner_3', 'toner', 33.5, 21.5, true);
    this.addPickup('l4_med_1', 'medkit', ...lv.mark('a'), true);
    this.addPickup('l4_battery_1', 'battery', 15.5, 3.5, true);
    this.addPickup('l4_nails_1', 'nails', 11.5, 3.5, true);
    this.addPickup('l4_armor_1', 'armor', 33.5, 10.5, true);
    // 藏身處留下來的補給
    this.addPickup('l4_vent_armor', 'armor', 15.6, 24.4, true);
    this.addPickup('l4_vent_med', 'medkit', 18.4, 26.8, true);
    this.addPickup('l4_vent_nails', 'nails', 16.8, 27.5, true);
    this.addLockers(lv.lockers);
    this.buildDiffusers();
    this.level.setDoorLocked('toStairs', true);
    this.buildInteractables();
  }

  /** 香氛機：桌上的小白瓶，一直冒出淡紫色的霧（「有香氛的味道」） */
  private buildDiffusers(): void {
    const body = new THREE.MeshLambertMaterial({ color: 0xece8f0 });
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a6040, map: tex.grain });
    const glow = new THREE.MeshBasicMaterial({ color: 0xb8a0ff });
    for (const [x, y, z] of [
      [18.3, 0.75, 3.65], // 面談室
      [31.4, 0.75, 2.4], // 人資長辦公室
      [2.0, 0, 5.4], // 一進門的地方
      [16.5, 0, 7.2], // 走廊
      [4.3, 0.75, 12.4], // 辦公區
      [23.6, 0.75, 18.4],
    ] as Array<[number, number, number]>) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.16), wood);
      base.position.set(x, y + 0.02, z);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), body);
      b.position.set(x, y + 0.12, z);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.02, 0.125), glow);
      led.position.set(x, y + 0.07, z);
      this.scene.add(base, b, led);
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.smoke, color: 0xd8ccff, transparent: true, opacity: 0, depthWrite: false }));
        this.scene.add(s);
        this.mist.push({ s, x, z, y0: y + 0.22, t: i / 5, life: 2.6 });
      }
    }
  }

  protected override updateFloorEffects(dt: number): void {
    for (const m of this.mist) {
      m.t = (m.t + dt / m.life) % 1;
      const k = m.t;
      const sway = Math.sin((k + m.x) * 6) * 0.06 * k;
      m.s.position.set(m.x + sway, m.y0 + k * 0.9, m.z + sway * 0.5);
      const sc = 0.12 + k * 0.45;
      m.s.scale.set(sc, sc, sc);
      (m.s.material as THREE.SpriteMaterial).opacity = 0.3 * Math.sin(k * Math.PI);
    }
  }

  private at(c: string): { x: number; z: number } {
    const [x, z] = this.lv.mark(c);
    return { x, z };
  }

  private buildInteractables(): void {
    const t = this.triggers;
    this.add({ id: 'clock1', ...this.at('k'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l4_clock_1') });
    this.add({ id: 'clock2', ...this.at('l'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l4_clock_2') });
    this.add({ id: 'vending', ...this.at('m'), r: 2.5, label: () => '員工福利販賣機', act: () => this.openShop() });
    // 通風管後面的藏身處：筆電上留著的日記
    this.add({
      id: 'hideout_log', x: 18.85, z: 24.9, r: 1.4,
      label: () => '看 筆電上的文字檔',
      act: () => this.openNote('躲在這裡的人', '前人資專員（署名被刪掉了）',
        '第 1 天：面談的時候我說我想離職。他笑了。我從通風管爬進來。<br>' +
        '第 30 天：他們不會彎腰。他們不會蹲。所以他們進不來這裡。<br>' +
        '第 112 天：泡麵吃完了。晚上爬出去，販賣機還會掉東西給我。<br>' +
        '第 207 天：今天聽到他在外面叫我的名字，用我媽的聲音。<br><br>' +
        '<b>給下一個爬進來的人：櫃子裡的東西拿去用。蹲低一點，他就比較看不到你。</b>'),
    });
    this.add({
      id: 'toner', ...this.at('t'), r: 1.5,
      label: () => (t.has('l4_toner') ? null : '拿起 碳粉匣'),
      act: () => this.takeToner(),
    });
    this.add({
      id: 'stamp', ...this.at('i'), r: 1.5,
      label: () => (t.has('l4_stamp') ? null : '拿起 人資部核准章'),
      act: () => this.takeStamp(),
    });
    this.add({
      id: 'note_10', ...this.at('o'), r: 1.4,
      label: () => (this.flags.note_found_10 ? null : '閱讀 文具室的領用單'),
      act: () => this.collectNote('note_10', '文具領用單', '人資部',
        '品項：碳粉匣 ×3<br>用途：<s>列印離職單</s>　<b>（離職單已停止列印）</b><br><br>背面用鉛筆寫著：<br>「丟出去會冒黑煙。他在煙裡什麼都看不到。」<br>「但是爆炸的聲音，他聽得到。」'),
    });
    this.add({
      id: 'note_11', ...this.at('r'), r: 1.6,
      label: () => (this.flags.note_found_11 ? null : '閱讀 面談紀錄'),
      act: () => this.collectNote('note_11', '離職面談紀錄', '人資長',
        '面談對象：（第 214 位）<br>離職原因：家庭因素<br>處理方式：同理、肯定、提出條件<br>結果：<b>同意留任</b><br><br>面談對象：（第 215 位）<br>離職原因：想休息<br>處理方式：同理、肯定、提出條件<br>結果：<b>同意留任</b><br><br>（之後的 400 多頁，都一樣。）'),
    });
    this.add({
      id: 'note_12', ...this.at('q'), r: 1.4,
      label: () => (this.flags.note_found_12 ? null : '閱讀 人資長桌上的名單'),
      act: () => this.collectNote('note_12', '「待慰留」名單', '人資長',
        '・小穎（12F）——<b>優先處理</b><br><br>名單最下面有一行手寫：<br>「如果她真的走到 1 樓，就讓我親自跟她談。<br>她會留下來的。大家都會。」'),
    });
    this.add({
      id: 'stairs_door', x: 30.5, z: 22.4, r: 1.6,
      label: () => (this.level.lockedDoors.has('toStairs') ? '電梯廳' : null),
      act: () => this.ui.subtitle('「需要人資部核准」', '門禁面板'),
    });
    this.add({
      id: 'stairs', ...this.at('x'), r: 2.4,
      label: () => (t.has('l4_stamp') ? '搭電梯（2F）' : null),
      act: () => this.clearFloor(),
    });
  }

  /**
   * 最後的電梯：門關到一半卡住 → 人資長從走廊另一頭衝過來 →
   * 他快碰到門的那一刻，門「砰」地關上（純粹嚇人，不會被抓）
   */
  protected override tripJam(car: ElevatorCar): TripJam {
    return {
      start: () => this.startJam(car),
      ready: () => !!this.jam?.ready,
      closed: () => {
        this.jam = null;
        this.ui.alert(null);
        sfx.doorBang(4);
        setTimeout(() => this.ui.subtitle('……沒關係。我們在 1 樓見。', '人資長（門外）', 3.5), 900);
      },
      maxT: 9,
    };
  }

  private startJam(car: ElevatorCar): void {
    const hr = this.hr;
    const lv = this.level;
    // 門口外面一步
    const door = car.frame.toWorld(0, 0.75);
    const field = lv.distanceField(door.x, door.z);
    const steps = (x: number, z: number) => (lv.inside(Math.floor(x), Math.floor(z)) ? field[lv.idx(Math.floor(x), Math.floor(z))] : -1);
    // 人資長從哪裡衝過來：本來就在附近（20 步內）就從原地；不然找一個 9～15 步遠的地方
    const cur = steps(hr.x, hr.z);
    if (!(hr.mesh.visible && cur >= 0 && cur <= 20)) {
      // 優先找門口看不到的地方（轉角後面）：他會從轉角衝出來；找不到才用看得到的
      let best: [number, number] | null = null;
      let bestScore = -Infinity;
      for (let z = 0; z < lv.CELLS / lv.W; z++)
        for (let x = 0; x < lv.W; x++) {
          const d = field[lv.idx(x, z)];
          if (d < 9 || d > 15) continue;
          const cx = x + 0.5;
          const cz = z + 0.5;
          const seen = lv.lineOfSight(cx, cz, door.x, door.z);
          const score = (seen ? -100 : 0) - Math.abs(d - 12);
          if (score > bestScore) {
            bestScore = score;
            best = [cx, cz];
          }
        }
      if (best) {
        hr.x = best[0];
        hr.z = best[1];
      }
    }
    hr.mesh.visible = true;
    hr.hrMode = 'watch';
    this.jam = { t: 0, car, tx: door.x, tz: door.z, go: false, ready: false, said: 0 };
    this.ui.subtitle('……卡住了？', '小穎', 1.6);
  }

  private updateJam(dt: number): void {
    const j = this.jam;
    if (!j) return;
    j.t += dt;
    const hr = this.hr;
    if (!j.go && j.t > 0.9) {
      j.go = true;
      const len = Math.max(4, Math.hypot(hr.x - j.tx, hr.z - j.tz));
      hr.rushSpeed = Math.min(5.5, Math.max(3.8, len / 3.4));
      hr.rushTo(j.tx, j.tz, this.level);
      sfx.heartbeat();
      this.ui.alert('人資長正在追你');
      this.ui.subtitle('小穎——等一下——！我們還沒談完——', '人資長', 2.6);
    }
    // 快碰到門的那一刻（或保險：跑太久）：放行，門砰地關上
    if (j.go && !j.ready && (Math.hypot(hr.x - j.tx, hr.z - j.tz) < 1.7 || j.t > 7.5)) j.ready = true;
  }

  protected override onFloorStart(): void {
    this.ui.floorCard('4F', '人資部');
    setTimeout(() => this.ui.subtitle('……4 樓。人資部。有香氛的味道。', '小穎', 4), 1500);
    setTimeout(() => this.ui.hint('人資長打不死：被他碰到就會被「慰留」。躲進置物櫃，或用碳粉匣的黑煙擋住他的視線', 7), 5500);
  }

  private takeToner(): void {
    this.triggers.add('l4_toner');
    this.tonerProp.visible = false;
    this.giveWeapon('toner', 3, isTouch ? '取得：碳粉匣 ×3（丟出去會爆炸並冒黑煙）' : '取得：碳粉匣 ×3（左鍵丟出，會爆炸並冒黑煙）　數字鍵 5');
    setTimeout(() => this.ui.hint('爆炸聲會把人資長引過去：可以丟到遠處引開他', 5), 5500);
    this.updateObjective();
  }

  private takeStamp(): void {
    this.triggers.add('l4_stamp');
    this.stampProp.visible = false;
    sfx.pickup();
    this.signatures = Math.max(this.signatures, 4);
    this.ui.stampFx('離職單：簽名 4／5');
    this.level.setDoorLocked('toStairs', false);
    setTimeout(() => {
      sfx.notify();
      this.ui.toast('人資部', '小穎，那個印章不能亂蓋喔。我們馬上過去。', 5);
    }, 1200);
    // 人資長馬上回來
    if (this.hr.hrMode === 'patrol' || this.hr.hrMode === 'search') this.hr.hear(this.player.x, this.player.z, 99);
    this.updateObjective();
  }

  private startHunt(): void {
    this.triggers.add('l4_hunt');
    this.hr.mesh.visible = true;
    this.hr.x = 28.5;
    this.hr.z = 6.8;
    this.hr.startPatrol();
    sfx.doorUnlock();
    sfx.heartbeat();
    this.ui.subtitle('小穎？你在 4 樓吧。我們談談就好。', '人資長（廣播）', 4);
    this.updateObjective();
  }

  protected updateObjective(): void {
    const t = this.triggers;
    if (!t.has('l4_clock_1')) this.ui.objective('到走廊的打卡鐘打卡');
    else if (!t.has('l4_toner')) this.ui.objective('文具室裡有碳粉匣');
    else if (!t.has('l4_stamp')) this.ui.objective('到人資長辦公室拿「核准章」（別被人資長看到）');
    else this.ui.objective('到人資部東南角搭電梯下樓');
  }

  protected objectiveTarget(): { x: number; y: number; z: number } | null {
    const t = this.triggers;
    const m = (c: string, y = 1.8) => {
      const [x, z] = this.lv.mark(c);
      return { x, y, z };
    };
    if (!t.has('l4_clock_1')) return m('k', 2.1);
    if (!t.has('l4_toner')) return m('t', 1.2);
    if (!t.has('l4_stamp')) return m('i', 1.6);
    return m('x', 1.6);
  }

  protected override clockMinutes(id: string): number {
    return id === 'l4_clock_2' ? 186 : 160;
  }

  protected override onLoaded(): void {
    const t = this.triggers;
    if (t.has('l4_toner')) this.tonerProp.visible = false;
    if (t.has('l4_stamp')) {
      this.stampProp.visible = false;
      this.signatures = Math.max(this.signatures, 4);
      this.level.setDoorLocked('toStairs', false);
    }
    // 讀檔後：人資長從辦公室重新開始巡邏
    if (t.has('l4_hunt')) {
      this.hr.mesh.visible = true;
      this.hr.x = 28.5;
      this.hr.z = 6.8;
      this.hr.startPatrol();
    }
  }

  protected override updateFloor(dt: number): void {
    this.updateJam(dt);
    const p = this.player;
    const t = this.triggers;
    // 人資長越近，心跳越快越大聲
    if (t.has('l4_hunt') && this.hr.mesh.visible) {
      const d = this.hr.distTo(p);
      this.heartT -= dt;
      if (d < 9 && this.heartT <= 0) {
        this.heartT = 0.42 + (d / 9) * 0.9;
        sfx.heartbeatSoft(1 - d / 11);
      }
    }
    if (!t.has('l4_hunt') && t.has('l4_toner') && (p.z > 9.5 || p.x > 22)) this.startHunt();
    // 被追的時候畫面邊緣變紅
    const chased = this.hr.hrMode === 'chase' || this.hr.hrMode === 'rush';
    if (chased !== this.alertOn) {
      this.alertOn = chased;
      this.ui.alert(chased ? '人資長正在追你' : null);
    }
    if (t.has('l4_stamp') && !t.has('l4_stairs') && p.x > 26.5 && p.z > 23.5) {
      t.add('l4_stairs');
      this.ui.alert(null);
      this.clearFloor();
    }
  }
}
