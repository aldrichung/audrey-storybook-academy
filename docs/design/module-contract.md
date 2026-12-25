# Design Doc：首頁模式選單、進度儲存與跨模組介面契約

- **關聯 Issue**：`#21`
- **關聯 PRD**：`docs/prd/20261225-math-practice-and-cognition-narrative.md`
- **作者**：Engineer A (`eng-a`)
- **狀態**：Approved（M0 介面契約定稿）

---

## 1. 技術背景與設計目標

### 核心目標
為「Audrey繪本學堂」建立 **M0 共用基礎層**，讓後續數學練習（F1）、概念小卡（F2）、看圖說故事（F3）能以獨立模組並行開發，不直接修改既有 3,300 行的 `app.js`：
1. **統一進度儲存（`js/progress.js`）**：提供 `window.AudreyProgress`，以 `audrey.progress.v2` 持久化各模組進度，並自動無損遷移舊版 `audrey_storybook_academy_progress_v1` 的繪本星星與完成徽章資料。
2. **首頁模式選單與插件式註冊（`js/home.js`）**：提供首頁四大模式入口（繪本課／數學練習／認識新事物／看圖說故事）與 `window.registerMode(...)` 註冊介面，完整管理 `mount` / `unmount` 生命週期。
3. **測試用 Stub 模式（`js/stub-mode.js`）**：提供標準化空模式工廠，供 Engineer B 與 QA 驗證模式註冊、進入、卸載與返回流程。
4. **既有繪本課零回歸**：`app.js` 僅做最小化接線，原有繪本閱讀、注音顯示、跟讀錄音、小遊戲、星星與徽章行為維持不變。

### 非目標（本階段不處理）
- 不實作數學出題引擎、概念小卡內容、看圖說故事階梯（分別屬於 M1/M2 Issue）。
- 不建立後端伺服器或跨裝置同步機制。
- 不修改 `concepts/`、`narrative/`、`scripts/validate_lessons.py` 或 `.github/workflows/`。

---

## 2. 架構與模組邊界（Architecture & Ownership）

為確保雙 Engineer 並行開發不產生 merge conflict，嚴格遵守以下檔案所有權邊界：

| 範圍 / 檔案 | Owner | 說明 |
| :--- | :--- | :--- |
| `js/progress.js` | **Eng A** | `window.AudreyProgress` 進度模組與 v1→v2 遷移 |
| `js/home.js` | **Eng A** | 首頁模式選單與 `window.registerMode` / `window.AudreyHome` |
| `js/stub-mode.js` | **Eng A** | 空 Stub 模式工廠與開發測試註冊器 |
| `js/math/*` | **Eng A** | 數學練習引擎與 UI（M1/M2） |
| `app.js`、`index.html`、`style.css` | **Eng A（僅 M0 最小修改）** | M0 後原則上不再大改 `app.js`；後續模組一律掛載至 `js/<module>/` |
| `js/concepts/*`、`concepts/` | **Eng B** | 概念小卡模組與資料（M1） |
| `js/narrative/*`、`narrative/` | **Eng B** | 看圖說故事模組與資料（M2） |
| `scripts/validate_content.py`、`.github/workflows/*` | **Eng B**（M0/M1 驗證擴充） | 新內容格式驗證與 CI 路徑白名單 |
| `docs/design/module-contract.md` | **Eng A 維護、Eng B 共同遵守** | 跨模組唯一介面契約來源 |

---

## 3. 介面契約與資料模型（Interface Contracts & Schema）

### 3.1 `window.AudreyProgress`（`js/progress.js`）

#### 常數
- `STORAGE_KEY`: `"audrey.progress.v2"`
- `LEGACY_STORAGE_KEY`: `"audrey_storybook_academy_progress_v1"`
- `SCHEMA_VERSION`: `2`

#### Data Model（`audrey.progress.v2`）
```jsonc
{
  "version": 2,
  "migratedFromV1": true,
  "lessons": {
    "2026-12-18-math-example": {
      "stars": 12,
      "totalStars": 12,
      "completed": true,
      "lastPlayed": "2026-12-18T12:00:00.000Z"
    }
  },
  "badges": {},
  "math": {
    "level": 1,
    "history": [],
    "weakTypes": {},
    "streakPassCount": 0
  },
  "concepts": {
    "sunset": {
      "state": "matched",
      "lastSeen": "2026-12-25"
    }
  },
  "narrative": {
    "lake-picnic": {
      "step": 4,
      "passes": 1
    }
  },
  "settings": {
    "autoLevelUp": true
  }
}
```

#### API Signatures
| 方法 | 參數 | 回傳值 | 行為與邊界規範 |
| :--- | :--- | :--- | :--- |
| `get(path, defaultValue)` | `path?: string \| string[]`、`defaultValue?: any` | 深拷貝值或 `defaultValue` | `path` 省略或為空字串時回傳整份狀態深拷貝。支援點記法（如 `"math.level"`）與陣列路徑（如 `["lessons", "id.with.dot"]`）。找不到節點回傳 `defaultValue`。 |
| `set(path, value)` | `path: string \| string[]`、`value: any` | 寫入值的深拷貝 | 自動補齊缺少的中間物件；寫入後立即序列化存進 `localStorage["audrey.progress.v2"]`。空路徑或包含 `__proto__`/`constructor`/`prototype` 時拋出 `Error`。 |
| `update(path, fn)` | `path: string \| string[]`、`fn: (current) => next` | 更新後值的深拷貝 | 將目前路徑的深拷貝值傳入 `fn`，並將回傳值以 `set(path, next)` 寫回與持久化。若 `fn` 不是函式則拋出 `TypeError`。 |
| `export(options)` | `options?: { includeSecrets?: boolean, asJson?: boolean }` | 進度快照物件（或 JSON 字串） | 預設 `includeSecrets: false`，自動移除 `settings.geminiKey` 等機敏鍵值以避免匯出外洩；傳 `asJson: true` 時回傳縮排 2 空白的 JSON 字串。 |
| `migrateLegacy()` | 無 | `{ migrated: boolean, lessonCount: number, badgeCount: number }` | 從 `audrey_storybook_academy_progress_v1` 合併舊資料到 `v2.lessons`（與可能存在的舊 `badges`）。合併時保留較高 `stars`、`completed` 做 OR、取較新 `lastPlayed`。不會刪除舊 key，確保可安全回滾。 |
| `reload()` | 無 | 完整狀態深拷貝 | 重新自 `localStorage` 載入並視需要執行遷移，便於跨分頁同步或測試重置。 |
| `subscribe(listener)` | `listener: (event) => void` | `() => void`（取消訂閱） | 每次 `set` / `update` 成功後通知 `{ path, value, state }`。 |
| `createStore(storage)` | `storage?: Storage` | 獨立 store 實例 | 供單元測試注入 mock `Storage`，不影響瀏覽器真實 `localStorage`。 |

#### 錯誤處理策略
- `localStorage` 若遭隱私模式禁用、配額超限（`QuotaExceededError`）或內容 JSON 損毀：內部以記憶體狀態安全運作，不中斷介面流程，並在解析失敗時自動以預設 v2 骨架復原。
- 所有回傳物件皆經深拷貝，避免外部模組誤改內部狀態而未觸發持久化。
- 防禦原型鏈污染：凡路徑區段為 `__proto__`、`constructor`、`prototype` 一律拒絕。

---

### 3.2 `window.registerMode` & `window.AudreyHome`（`js/home.js`）

#### 模式註冊簽章
全域提供 `window.registerMode(definition)`（同 `window.AudreyHome.registerMode(definition)`）：

```js
window.registerMode({
  id: "concepts",                 // 必填：唯一識別碼（非空字串）
  title: "認識新事物",             // 必填：顯示於首頁卡片與頂部列之標題
  icon: "🌍",                     // 選填：Emoji 或短圖示文字（預設 "✨"）
  description: "真實照片概念小卡",  // 選填：首頁卡片副標題
  theme: "sky",                   // 選填："pink" | "mint" | "sky" | "lavender" | "sun" | "coral"
  order: 30,                      // 選填：首頁卡片排序權重
  mount(container, ctx) {         // 必填：進入模式時呼叫，於 container 渲染畫面
    // container 為專屬 DOM 容器（#modeHost），每次進入前皆會清空
  },
  unmount() {                     // 必填：離開模式時呼叫，清理事件、計時器、音訊資源
  }
});
```

#### `mount(container, ctx)` 傳入的 `ctx` 物件
```js
{
  modeId: "concepts",
  progress: window.AudreyProgress,
  exit: () => window.AudreyHome.exitMode(),
  goHome: () => window.AudreyHome.exitMode(),
  openMode: (targetModeId) => window.AudreyHome.openMode(targetModeId),
}
```
> 註：實作方若只宣告 `mount(container)` 單一參數亦可完全相容運作。

#### 內建四大模式槽位
首頁預設呈現四大模式卡片（1024×768 橫向平板下為一列 4 欄）：

| 順序 | `id` | 標題 | 圖示 | 預設行為 |
| :---: | :--- | :--- | :---: | :--- |
| 10 | `storybook` | 繪本課 | 📖 | 預設啟用，顯示既有繪本書架與每日雙課 |
| 20 | `math` | 數學練習 | 🧮 | 預留槽位，待 M1 由 Eng A 呼叫 `registerMode({ id: "math", ... })` 接管 |
| 30 | `concepts` | 認識新事物 | 🌍 | 預留槽位，待 M1 由 Eng B 呼叫 `registerMode({ id: "concepts", ... })` 接管 |
| 40 | `narrative` | 看圖說故事 | 🖼️ | 預留槽位，待 M2 由 Eng B 呼叫 `registerMode({ id: "narrative", ... })` 接管 |

任何其他 `id`（例如測試用 `"stub"` 或 `"stub-concepts"`）呼叫 `registerMode()` 後，會即時在首頁模式選單出現對應卡片按鈕。

#### `window.AudreyHome` 公開方法
- `init(options)`：由 `app.js` 啟動時呼叫一次，綁定首頁容器與切換回調（`onEnterModeScreen`、`onExitModeScreen`、`onSelectStorybook`）。
- `registerMode(def)`：註冊或覆蓋指定 `id` 的模式並重新渲染首頁選單；參數不合法時拋出 `Error`。
- `unregisterMode(id)`：移除自訂模式（若該模式正在執行中，先呼叫 `unmount()` 再回首頁）。
- `getModes()`：回傳已排序之模式中繼資料陣列（不含內部狀態參考）。
- `getActiveModeId()`：回傳目前開啟中的外部模式 `id`（於繪本首頁時為 `"storybook"`）。
- `openMode(id)`：進入指定模式；若先前已有其他外部模式開啟中，會**先呼叫舊模式的 `unmount()`** 再清空容器並呼叫新模式的 `mount(container, ctx)`。
- `exitMode()`：卸載目前外部模式（呼叫 `unmount()`、清空 `#modeHost`），切回首頁繪本書架畫面。
- `ensureUnmounted()`：由 `app.js` 的 `showScreen` 呼叫，確保使用者點選頂部 Logo 或「回書架」等非模式按鈕離開時，也保證執行 `unmount()`。

#### 生命週期時序圖
```mermaid
sequenceDiagram
    participant User as 使用者
    participant Home as AudreyHome (js/home.js)
    participant App as app.js
    participant Mode as 註冊模式 (如 stub / math / concepts)

    User->>Home: 點擊首頁模式按鈕 (id)
    Home->>App: onEnterModeScreen() -> showScreen("mode")
    Home->>Home: 清空 #modeHost 並更新頂部標題
    Home->>Mode: mount(modeHost, ctx)
    Note over Mode: 渲染介面、綁定事件、讀寫 AudreyProgress
    User->>Home: 點擊「回首頁」或頂部 Logo
    Home->>Mode: unmount()
    Note over Mode: 停止計時器/語音、釋放資源
    Home->>Home: 清空 #modeHost
    Home->>App: onExitModeScreen() -> goHome()
```

---

### 3.3 Stub 模式使用範例（`js/stub-mode.js`）

Engineer B 可直接在模組或測試頁中測試註冊與進出生命週期：

```js
// 方式一：使用內建 stub 工廠快速驗證
const stub = window.AudreyStubMode.registerStubMode({
  id: "stub-demo",
  title: "測試模式 Stub",
  icon: "🧪",
});
// 進入與返回後可檢查 stub.stats.mountCount / stub.stats.unmountCount

// 方式二：直接依契約註冊自己的模組
window.registerMode({
  id: "concepts",
  title: "認識新事物",
  icon: "🌍",
  mount(container, ctx) {
    const el = document.createElement("div");
    el.textContent = "概念小卡載入成功！";
    container.appendChild(el);
  },
  unmount() {
    // 清理事件與音訊
  },
});
```
> 瀏覽器網址加上 `?stub=1` 時，`js/stub-mode.js` 會自動註冊一個測試用 Stub 模式按鈕於首頁，方便手動或 QA 查驗。

---

## 4. 關鍵流程與權衡（Key Flows & Trade-offs）

1. **經典 Script 載入順序 vs ES Modules 混用**：
   - `index.html` 以傳統 `<script>` 依序載入 `js/progress.js` → `js/home.js` → `js/stub-mode.js` → `app.js`，維持零建置工具（No bundler）、相容本機與 GitHub Pages。
   - 後續 M1/M2 的 `js/math/*`、`js/concepts/*`、`js/narrative/*` 可採原生 ES Module（`<script type="module">`），直接存取 `window.AudreyProgress` 與 `window.registerMode`，兩邊無縫互通。
2. **向後相容與零資料遺失遷移**：
   - `app.js` 讀取進度優先走 `window.AudreyProgress.get("lessons")`，寫入時走 `window.AudreyProgress.set(["lessons", lessonId], record)`，並保留 `audrey_storybook_academy_progress_v1` 不刪除。
   - 即使舊使用者剛更新版本，第一次開啟頁面即自動將所有歷史繪本星星與完成狀態無縫搬移到 `audrey.progress.v2`。
3. **1024×768 平板觸控版面**：
   - 模式選單在 ≥ 901px（含 1024×768 橫向平板）採 4 欄等寬卡片，按鈕點擊區大且不產生水平捲軸；≤ 900px 自動折為 2 欄，≤ 520px 折為 1 欄。

---

## 5. 測試與回滾策略（Test & Rollback Plan）

### 自動化測試範圍
- **測試套件**：`tests/test_m0_modules.html` + `tests/run_m0_tests.py`（以真實 Chromium Headless 載入本機靜態伺服器執行端到端驗證與 1024×768 版面檢查）：
  1. `AudreyProgress`：`get`/`set`/`update`/`export`、巢狀路徑與陣列路徑、原型鏈污染防禦、損毀 JSON 復原、API Key 匯出遮罩、**v1→v2 舊資料（星星、完成狀態、徽章）無損遷移與不覆蓋已存在 v2 較高分數**。
  2. `registerMode` & `AudreyHome`：參數驗證、四大預設模式呈現、註冊 stub 模式後首頁動態出現按鈕、進入呼叫 `mount(container, ctx)`、返回呼叫 `unmount()`、連續切換模式時正確先 `unmount` 舊模式再 `mount` 新模式、點頂部 Logo 也觸發 `unmount`。
  3. 既有繪本課回歸：載入真實 `lessons/manifest.json`、星星與完成數顯示正確、點擊繪本進入封面/故事頁/回書架流程無誤。
  4. 1024×768 平板版面：無水平溢位（`scrollWidth <= innerWidth`）、四張模式卡皆在視窗寬度內且觸控尺寸 ≥ 48×48px。
- **課程驗證**：執行 `python scripts/validate_lessons.py` 確認零錯誤。

### 回滾方式
- 所有變更集中於新檔案（`js/progress.js`、`js/home.js`、`js/stub-mode.js`、`docs/design/module-contract.md`、`tests/`）及 `index.html`/`style.css`/`app.js` 的最小接線。
- 因遷移不刪除 `audrey_storybook_academy_progress_v1`，若需回滾只需 revert 本 PR，舊版程式碼仍可正常讀取原有繪本進度。
