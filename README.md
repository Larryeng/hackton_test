# 專注小偷 Focus Thief

> 你越專心，他越接近金庫。

一款用「真實專注度」控制的潛行網頁遊戲。你在現實中讀書、寫程式，畫面裡的小偷就會悄悄潛入金庫；你一拿起手機、離開座位或太吵，警衛就會起疑。被發現的話，小偷會退回好幾步。

## 對應黑客松 Track

| Track | 在作品中的體現 |
|---|---|
| 0 網頁遊戲 | 側視角潛行遊戲，打開瀏覽器就能玩，電腦、平板、手機都支援 |
| 1 放大他人能力 | 串接 GitHub：專注期間每推一個 commit 就換到一支「開鎖器」，把寫程式和專注直接連在一起 |
| 2 影像 | MediaPipe 物件偵測，在瀏覽器本地辨識「人在不在座位上」與「手上有沒有手機」 |
| 3 聲音 | 麥克風環境音分析，再依警衛懷疑度即時生成配樂 (Web Audio 合成，不需要任何音檔) |
| 4 融入生活 | 一場行動就是一個番茄鐘；累積金幣、連續天數，讓專注變成每天想打開的遊戲 |

## 三種模式

- **鏡頭模式** (電腦或平板)：鏡頭偵測看手機、離開座位，麥克風偵測噪音。
- **手機蓋下模式** (手機)：把手機螢幕朝下放在桌上。拿起手機或切到別的 App 就會被發現。
- **示範模式**：不開鏡頭，按住按鈕或鍵盤 `P` / `A` / `N` 模擬分心，`C` 模擬 commit，`L` 使用開鎖器。適合 Demo。

## 快速開始

需要 Node.js 18 以上。

```bash
npm install
npm run dev
```

打開 http://localhost:5173 就能玩。

### 用手機測試

手機的鏡頭、麥克風、方向感測器都**必須在 HTTPS 下**才能使用：

- **區網測試**：`npm run dev:https`，手機連同一個 Wi-Fi，打開終端機顯示的 `https://192.168.x.x:5173`。瀏覽器會警告憑證不受信任，選「繼續前往」即可。
- **大會平台的部署網址**本身就是 HTTPS，部署後任何裝置都能直接開。

## API key 與安全性

這個專案的 key 只會出現在**伺服器端**，前端程式碼完全拿不到。

1. 複製範本：`cp .env.example .env` (Windows：`copy .env.example .env`)
2. 到[參賽者專區](https://haquaso.vito1317.com/portal/vcode) →「AI 編程與 API」→「產生 API 金鑰」，把 `vck-` 開頭的金鑰填進 `.env` 的 `HAQUASO_AI_API_KEY`。
   - 沒填也能玩，結算戰報會改用內建模板。
   - 官方 API 每隊同時只能跑 1 個請求 (和 vcode 共用)；忙碌或逾時會自動改用模板，不影響遊戲。
   - `GITHUB_TOKEN` 選填，只有私人 repo 或想提高速率上限時才需要。

### 三層防護，避免 key 被傳上 GitHub

1. **`.gitignore`** 排除 `.env`、`.env.*` (只保留 `.env.example`)、私鑰檔與 `.vercel/`。
2. **pre-commit 檢查**：`npm install` 時會自動把 git hooks 指向 `.githooks/`。之後每次 commit 都會掃描暫存檔案，只要發現 `.env` 或看起來像 API key 的字串 (官方 vck- 金鑰、Anthropic、OpenAI、GitHub、Google、AWS、私鑰)，就會擋下這次 commit。
   - 如果是先 `npm install` 才 `git init`，請再跑一次 `npm install` 來啟用。
   - 手動檢查整個專案：`npm run check-secrets -- --all`
3. **伺服器端讀取**：key 只在 `api/` 與 `server.js` 裡透過 `process.env` 讀取，前端一律呼叫自家後端。**不要把 key 取成 `VITE_` 開頭**，Vite 會把 `VITE_` 變數打包進前端，任何人打開網頁都看得到 (pre-commit 檢查也會擋這種寫法)。

如果你不小心已經把 key commit 上去了：**立刻到該服務的後台撤銷 (revoke) 那把 key 並重新產生**。光是刪掉檔案沒用，key 仍然留在 git 歷史紀錄裡。

## 繳交與部署 (大會平台)

repo 已連結大會平台的自動同步：**每次 push 到 `main`，平台就會自動建立一個新的繳交版本**，以截止前最後一版為準。所以 push 前請先在本機確認可以玩。

push 前的檢查清單：

1. `npm run build`：更新 `dist/`，平台會用它產生網站預覽 (`dist/` 有意上傳，不在 `.gitignore` 裡)。
2. `npm run preview`：用正式伺服器在 http://localhost:3000 實際玩一次。
3. 確認 `.env` 沒有被加入 (`git status` 看不到它)，pre-commit 也會再檢查一次。

平台提供兩種執行方式，這個專案都支援：

| 方式 | 會用到什麼 | AI 戰報 |
|---|---|---|
| 網站預覽 (靜態) | `dist/index.html` | 沒有後端，自動改用內建模板 |
| 隔離部署 (Node.js 22) | `npm start` → `server.js`，監聽 `0.0.0.0:$PORT` | 平台自動注入 `HAQUASO_AI_API_KEY`，使用官方 AI |

注意：隔離部署的沙箱預設沒有對外網路，GitHub commit 道具在那裡可能無法使用，遊戲會顯示提示並照常進行。

## 專案結構

```
├─ index.html              三個畫面：首頁、遊戲、結算
├─ src/
│  ├─ main.js              畫面流程、感測器整合、HUD
│  ├─ game/engine.js       遊戲規則：懷疑值、進度、被抓懲罰、金幣
│  ├─ game/render.js       Canvas 繪製 (全程式繪圖，無圖片素材)
│  ├─ audio/music.js       程序化配樂與音效
│  ├─ sensors/camera.js    鏡頭：人與手機偵測 (MediaPipe，本地執行)
│  ├─ sensors/mic.js       麥克風：環境音量與噪音判定
│  ├─ sensors/phone.js     手機：螢幕朝下偵測、切換 App 偵測、螢幕常亮
│  ├─ storage.js           戰績 (localStorage)
│  └─ api.js               呼叫自家 /api
├─ server.js              正式伺服器：提供 dist/ 並執行 api/ (npm start)
├─ api/                    伺服器端函式，唯一會讀取 key 的地方
│  ├─ _ai.js               呼叫官方 AI API (OpenAI 相容，gemma-4)
│  ├─ heist-report.js      AI 行動戰報
│  └─ github-commits.js    查詢專注期間的 commit 數
├─ scripts/check-secrets.mjs   密鑰掃描
├─ .githooks/pre-commit        commit 前自動掃描
├─ .env.example                環境變數範本 (可以上傳)
└─ .env                        你的 key (已被 .gitignore 排除，絕對不上傳)
```

## 遊戲規則

- 專注時進度條前進，懷疑度每秒下降。
- 分心時進度暫停，懷疑度上升：看手機 +24/秒、切 App +30/秒、離座 +10/秒 (離開超過 6 秒才開始算)、噪音 +8/秒。
- 懷疑度到 50 時，小偷會躲起來；到 100 就被發現，退回 10% 進度 (最多 60 秒)。
- 開鎖器：懷疑度立刻 -40。
- 金幣：每專注 1 分鐘 10 枚，成功打開金庫再加 50%，每個 commit +15，每被抓一次 -5。

## 隱私

鏡頭畫面和麥克風聲音都只在你的瀏覽器裡即時分析，不錄影、不錄音、不上傳。傳到伺服器的只有結算時的數字 (專注秒數、被抓次數等)，用來產生戰報。
