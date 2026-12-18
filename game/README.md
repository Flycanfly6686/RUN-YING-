# 小穎塊陶：技術原型

像素風 2.5D 第一人稱辦公室恐怖射擊。TypeScript + Vite + Three.js。

## 執行

Windows：直接雙擊上一層資料夾的 `start.bat`（第一次會自動安裝套件）。

美術素材放在 `素材庫/`（封面圖由 `src/main.ts` 引用）。

```bash
npm install
npm run dev        # 開發伺服器（同網路的手機也能連）
npm run build      # 型別檢查＋輸出到 dist/
npm run preview    # 預覽 dist/
```

網址加上 `?debug` 會在 `window.__xyk` 開放測試用的介面。

## 操作

| 動作 | 桌機 | 手機 |
|---|---|---|
| 移動 | WASD | 左下搖桿 |
| 視角 | 滑鼠 | 右半螢幕滑動 |
| 攻擊／射擊 | 左鍵 | 攻擊（訂書機：準星對到敵人自動開火） |
| 換彈 | R | 換彈 |
| 切換武器 | Q／1／2 | 換武器 |
| 手電筒 | 右鍵 | 手電筒 |
| 互動／打卡 | E | 互動 |
| 處決 | F | 處決 |
| 閃避 | Shift | 閃避 |
| 跳躍 | 空白鍵 | 跳躍 |
| 暫停 | Esc | 右上 ❚❚ |

## 程式結構

| 檔案 | 內容 |
|---|---|
| `src/main.ts` | 進入點、狀態機、滑鼠鎖定、暫停 |
| `src/game.ts` | 12F 的劇情事件、戰鬥、處決、打卡、存讀檔 |
| `src/level.ts` | 地圖格子、建模、碰撞、尋路 |
| `src/player.ts` | 玩家移動、閃避、手電筒、武器數值 |
| `src/upgrades.ts` | 員工福利販賣機的品項與加班費 |
| `src/enemy.ts` | 永久員工 AI |
| `src/ui.ts` / `src/style.css` | 介面與 HUD |
| `src/save.ts` / `src/settings.ts` | 存檔、玩家檔案、設定 |
| `src/textures.ts` / `src/sprites.ts` | 程式繪製的像素貼圖與角色 |
| `src/audio.ts` | 程式產生的音效 |

設計文件在上一層資料夾。
