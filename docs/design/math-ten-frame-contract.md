# Design Doc：數學練習 L1～L7 升級與「十格魔法盒」互動教具介面契約

- **關聯 Issue**：`#56`（引擎與契約，Owner: Eng B）、`#57`（十格魔法盒教具與 UI，Owner: Eng A）、`#58`（E2E 回歸，Owner: Eng B）
- **關聯 PRD**：`docs/prd/20261231-zhuyin-self-read-and-math-ten-frame.md`（章節 F2、F3）
- **作者**：Engineer B (`eng-b4`)
- **狀態**：In Review（`design-review`，待 Eng A 確認後進入實作）
- **建立日期**：2026-12-31

---

## 1. 技術背景與設計目標

### 核心目標
1. 將數學練習引擎由 L1～L5 升級為 **L1～L7（方案 1）**，新增「**L2 認識 10 與『十幾』魔法**」與「**L5 跨十進位魔法**」，原 L2～L5 順延至 L3、L4、L6、L7。
2. 新增 4 種十進位概念題型（`pack-ten`、`ten-plus`、`make-ten`、`bridge-ten`），提供完整結構化資料契約讓 `#57`（`renderer.js` / `math.css` / `index.js` / `speech.js`）可獨立實作互動教具與動畫。
3. 為 L3（11～20 數感）與 L4（11～20 不進位加法）大於 10 的題目提供明確封箱結構欄位，讓 `#57` 預設渲染「封箱 `10` 盒＋散數」與「👀 打開盒子數數看」輔助鍵。
4. 升級 `js/math/adaptive.js` 支援 `MAX_LEVEL = 7`，並確保既有 `localStorage["audrey.progress.v2"].math`（L1～L5 進度、星星、歷史紀錄、弱項）**100% 無損相容**。
5. 確保在 `#56` 先合併進 `main`、`#57` 尚未合併的過渡期間，既有 `index.js` 與 `renderer.js` 不會拋出執行期錯誤或崩潰。

### 非目標（本契約不處理）
- 不包含跨十退位減法（如 `13 - 5`）、超過 20 的運算或乘除法。
- 不使用麥克風、錄音或語音辨識 API；所有提示與回饋嚴禁出現「錯」字。

---

## 2. 架構與模組邊界（Architecture & Ownership）

| 檔案 / 範圍 | Owner | 關聯 Issue | 職責說明 |
| :--- | :---: | :---: | :--- |
| `docs/design/math-ten-frame-contract.md` | **Eng B**（Eng A 審核） | #56 | 跨模組唯一資料與介面契約 |
| `js/math/generator.js` | **Eng B** | #56 | L1～L7 `LEVELS`、12 種題型產生器、回合配題與不重複保證 |
| `js/math/adaptive.js` | **Eng B** | #56 | `MAX_LEVEL = 7`、錯題弱項加權、連 3 回 ≥ 80% 升級、舊進度相容 |
| `tests/math_generator.test.mjs`、`tests/math_adaptive.test.mjs`、`tests/test_math_generator.html`、`tests/run_math_generator_check.py` | **Eng B** | #56 | 單元測試（含 L1～L7 各 1000 次隨機驗證） |
| `js/math/renderer.js`、`js/math/math.css`、`js/math/index.js`、`js/math/speech.js` | **Eng A** | #57 | 動態 L1～L7 選單、4 種十格魔法盒教具動畫、L3/L4 封箱視覺與快取升版 |
| `tests/e2e_math_ui.html`、`tests/e2e_math_adaptive.html` 等 E2E | **Eng B** | #58 | 全量 E2E 與雙解析度回歸驗證 |

---

## 3. 介面契約與資料模型（Interface Contracts & Schema）

### 3.1 `LEVELS` L1～L7 結構與公開常數（`js/math/generator.js`）

`js/math/generator.js` 額外導出 `MIN_LEVEL = 1`、`MAX_LEVEL = 7`、`LEVEL_ORDER = Object.freeze([1, 2, 3, 4, 5, 6, 7])` 與 `getAllLevels()`（依 `level` 遞增回傳 7 筆設定陣列），讓 `#57` `index.js` 移除硬編碼 `1..5`，直接動態渲染 L1～L7 等級卡片。

每個等級物件皆包含以下唯讀欄位：
```ts
interface LevelConfig {
  level: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  code: string;               // "L1" .. "L7"
  title: string;              // 顯示於橫幅、頁首、家長進度頁
  shortDesc: string;          // 顯示於等級卡片副標
  icon: string;               // Emoji 圖示
  types: readonly QuestionType[];
  minDistinctTypes: number;   // L1/L2/L3/L4/L6/L7 為 2；L5 為 1（允許以 bridge-ten 為主）
  baseWeights: Readonly<Record<string, number>>;
}
```

#### L1～L7 對照表（完全對齊 PRD F2）

| `level` | `code` | `icon` | `title` | `shortDesc` | `types` | `minDistinctTypes` | `baseWeights` |
| :---: | :---: | :---: | :--- | :--- | :--- | :---: | :--- |
| 1 | `L1` | 🌱 | `L1・10 以內複習` | `10 以內點數、加法與減法` | `["count", "add", "subtract"]` | 2 | `{ count: 1, add: 1, subtract: 1 }` |
| 2 | `L2` | 📦 | `L2・認識 10 與「十幾」魔法` | `打包成 10、10 加幾不用數、湊十好朋友` | `["pack-ten", "ten-plus", "make-ten"]` | 2 | `{ "pack-ten": 1, "ten-plus": 1, "make-ten": 1 }` |
| 3 | `L3` | 🌿 | `L3・11～20 數感探險` | `11～20 封箱點數、順序、少了哪個數與比大小` | `["count", "number-order", "missing", "compare"]` | 2 | `{ count: 1, "number-order": 1, missing: 1, compare: 1 }` |
| 4 | `L4` | 🌷 | `L4・11～20 不進位加法` | `1 盒 10 加散數的不進位加法` | `["add", "missing", "choice"]` | 2 | `{ add: 3, missing: 1, choice: 1 }` |
| 5 | `L5` | 🚀 | `L5・跨十進位魔法` | `搬過去湊滿 10 的跨十進位加法` | `["bridge-ten", "ten-plus"]` | 1 | `{ "bridge-ten": 4, "ten-plus": 1 }` |
| 6 | `L6` | 🌻 | `L6・11～20 不退位減法` | `個位足夠減的 11～20 不退位減法` | `["subtract", "missing", "choice"]` | 2 | `{ subtract: 3, missing: 1, choice: 1 }` |
| 7 | `L7` | 🌟 | `L7・綜合小達人` | `加減混合、跨十進位、規律與整點半點時鐘` | `["add", "subtract", "pattern", "choice", "bridge-ten"]` | 2 | `{ add: 1.2, subtract: 1.2, pattern: 1, choice: 1, "bridge-ten": 1.2 }` |

#### `QUESTION_TYPES` 與 `TYPE_LABELS`
- `QUESTION_TYPES`（12 種）：既有 8 種（`count`、`add`、`subtract`、`compare`、`pattern`、`choice`、`missing`、`number-order`）＋ 新增 4 種（`pack-ten`、`ten-plus`、`make-ten`、`bridge-ten`）。
- 新增 `TYPE_LABELS`：
  - `"pack-ten"`: `"打包成十"`
  - `"ten-plus"`: `"10 加幾魔法"`
  - `"make-ten"`: `"十的好朋友"`
  - `"bridge-ten"`: `"搬過去湊十"`

---

### 3.2 4 種新題型完整 Payload 契約

所有題目皆遵守共通基底契約：
- 必填：`level`、`type`、`badge`、`prompt`、`speakPrompt`、`answer`、`options`（固定 3 筆，每筆 `label`/`value` 唯一、剛好 1 筆 `correct: true` 帶 `praise`、其餘 2 筆 `correct: false` 帶 `hint`）、`meta`。
- 數值限制：所有數值選項與 `answer` 皆滿足 `0 <= val <= 20`（無負數、不超過 20）。
- 語氣限制：`prompt`、`speakPrompt`、`praise`、`hint` 與所有教具語音文案**絕不含「錯」字**。

#### 3.2.1 `pack-ten`（📦 裝滿一盒變 10！）
- **使用等級**：L2
- **數值規格**：`target ∈ [11..20]`（含穩定出現 `target === 20`，抽取機率約 15%～20%）；`tenBoxes = Math.floor(target / 10)`（`1` 或 `2`）；`ones = target % 10`（`0..9`）。
- **必填欄位**：`item`、`target`、`tenBoxes`、`ones`、`packTen`、`equation`、`answer`（等於 `target`）。
- **範例 Payload（`11..19`）**：
```jsonc
{
  "level": 2,
  "type": "pack-ten",
  "badge": "📦 裝滿一盒變 10！",
  "prompt": "把草莓裝進十格點心盒，裝滿 10 顆變一盒，全部有幾顆呢？",
  "speakPrompt": "把草莓裝進十格點心盒！裝滿十顆就會封箱變成一盒十喔，全部有幾顆呢？",
  "equation": "10 + 5 = ?",
  "item": { "emoji": "🍓", "name": "草莓", "unit": "顆" },
  "target": 15,
  "tenBoxes": 1,
  "ones": 5,
  "packTen": {
    "emoji": "🍓",
    "unit": "顆",
    "itemName": "草莓",
    "target": 15,
    "tenBoxes": 1,
    "ones": 5,
    "isTwenty": false,
    "mergedEquation": "10 + 5 = 15",
    "actionSpeech": "啪！裝滿一盒變成 10 囉！1 盒 10 加上 5 顆散數，合起來是多少呢？",
    "revealSpeech": "10 和 5 合體就是 15！"
  },
  "answer": 15,
  "meta": { "target": 15, "tenBoxes": 1, "ones": 5, "isTwenty": false },
  "options": [
    { "label": "15", "value": 15, "correct": true, "praise": "太棒了！1 盒 10 加 5 顆就是 15！" },
    { "label": "14", "value": 14, "correct": false, "hint": "先點「裝滿一盒 10！」，看看 1 盒 10 旁邊還有幾顆喔！" },
    { "label": "16", "value": 16, "correct": false, "hint": "數數看盒外的散數有幾顆，再和 10 合體看看喔！" }
  ]
}
```
- **範例 Payload（`target === 20` 特殊態）**：
  - `target: 20`、`tenBoxes: 2`、`ones: 0`、`equation: "10 + 10 = ?"`
  - `packTen.isTwenty: true`、`packTen.mergedEquation: "10 + 10 = 20"`、`packTen.actionSpeech: "啪！裝滿兩盒 10 囉！1 盒 10 加 1 盒 10，合起來是多少呢？"`、`packTen.revealSpeech: "10 加 10 就是 20！"`
- **`renderer.js` 教具對應**：
  - 初始呈現待裝物品與十格點心盒；點「📦 裝滿一盒 10！」或點物品入盒。
  - 滿 10 顆自動封箱標記 `10`（鎖定不可逐顆點數）並可呼叫 `speakMathText(q.packTen.actionSpeech)`。
  - `isTwenty === true` 時封成兩盒顯示 `10 + 10 = 20`（或 `10 + 10 = ?`，答對後補上 `20`）；`isTwenty === false` 時於封箱後觸發數字卡 `10` 與散數 `ones` 覆蓋 `0` 之位值合體動畫。

#### 3.2.2 `ten-plus`（⚡ 10 加幾不用數）
- **使用等級**：L2、L5
- **三種子模式（`variant`）**：
  - `"ten-plus-n"`：`left = 10`, `right = n ∈ [1..9]`, `needsSwap = false`, `tenBoxes = 1`, `ones = n`, `answer = 10 + n`（約 40%）
  - `"n-plus-ten"`：`left = n ∈ [1..9]`, `right = 10`, `needsSwap = true`, `tenBoxes = 1`, `ones = n`, `answer = 10 + n`（約 40%）
  - `"ten-plus-ten"`：`left = 10`, `right = 10`, `needsSwap = false`, `tenBoxes = 2`, `ones = 0`, `answer = 20`（約 20%）
- **必填欄位**：`item`、`variant`、`left`、`right`、`needsSwap`、`tenBoxes`、`ones`、`tenPlus`、`equation`、`answer`。
- **範例 Payload（`n + 10` 交換子模式）**：
```jsonc
{
  "level": 2,
  "type": "ten-plus",
  "badge": "⚡ 10 加幾不用數",
  "prompt": "5 顆蘋果加上 1 盒封好的 10 顆，不用從頭數，合起來有幾顆？",
  "speakPrompt": "不用一顆一顆數喔！5 加 10 可以用交換小魔法變成 10 加 5，合起來是多少呢？",
  "equation": "5 + 10 = ?",
  "item": { "emoji": "🍎", "name": "蘋果", "unit": "顆" },
  "variant": "n-plus-ten",
  "left": 5,
  "right": 10,
  "needsSwap": true,
  "tenBoxes": 1,
  "ones": 5,
  "tenPlus": {
    "emoji": "🍎",
    "unit": "顆",
    "itemName": "蘋果",
    "variant": "n-plus-ten",
    "left": 5,
    "right": 10,
    "needsSwap": true,
    "tenBoxes": 1,
    "ones": 5,
    "swappedEquation": "10 + 5 = ?",
    "boxLabel": "1 盒 10 + 5 顆",
    "swapSpeech": "交換小魔法！5 加 10 換成 10 加 5，答案一樣喔！",
    "peekSpeech": "偷偷看一眼，這盒裡面真的有 10 顆喔！"
  },
  "answer": 15,
  "meta": {
    "operation": "add",
    "variant": "n-plus-ten",
    "left": 5,
    "right": 10,
    "needsSwap": true,
    "tenBoxes": 1,
    "ones": 5,
    "sum": 15
  },
  "options": [ /* 3 個數值選項，範圍 10..20 */ ]
}
```
- **其他子模式差異**：
  - `"ten-plus-n"`：`needsSwap: false`、`tenBoxes: 1`、`swappedEquation: null`、`boxLabel: "1 盒 10 + ${n} ${unit}"`。
  - `"ten-plus-ten"`：`needsSwap: false`、`tenBoxes: 2`、`ones: 0`、`swappedEquation: null`、`boxLabel: "1 盒 + 1 盒 = 2 盒"`、`answer: 20`。
- **`renderer.js` 教具對應**：
  - 預設以封箱魔法盒呈現 `10`（不讓逐顆點數），附「👀 偷看盒子裡」短暫透視（可念 `tenPlus.peekSpeech`）。
  - 當 `q.needsSwap === true` 時顯示「🔄 交換小魔法」按鈕，點擊後將 `10` 魔法盒移至左方、算式切換為 `q.tenPlus.swappedEquation` 並觸發合體與語音 `q.tenPlus.swapSpeech`。
  - 當 `q.tenBoxes === 2` 時呈現兩盒封箱 `10` 並標註 `q.tenPlus.boxLabel`（`"1 盒 + 1 盒 = 2 盒"`）。

#### 3.2.3 `make-ten`（🎯 差幾顆裝滿 10？）
- **使用等級**：L2
- **數值規格**：`filledCount`（`a`）`∈ [1..9]`；`emptyCount = 10 - a ∈ [1..9]`；`answer = emptyCount`；選項值皆在 `1..9`。
- **必填欄位**：`item`、`filledCount`、`emptyCount`、`makeTen`、`equation`、`answer`。
- **範例 Payload**：
```jsonc
{
  "level": 2,
  "type": "make-ten",
  "badge": "🎯 十的好朋友",
  "prompt": "盒子裡已經有 7 顆草莓，再放幾顆就能裝滿 10 顆呢？",
  "speakPrompt": "找找十的好朋友！盒子裡已經有 7 顆草莓，看看發光的空格，再放幾顆就能裝滿 10 顆呢？",
  "equation": "7 + ? = 10",
  "item": { "emoji": "🍓", "name": "草莓", "unit": "顆" },
  "filledCount": 7,
  "emptyCount": 3,
  "makeTen": {
    "emoji": "🍓",
    "unit": "顆",
    "itemName": "草莓",
    "filledCount": 7,
    "emptyCount": 3,
    "target": 10,
    "completeEquation": "7 + 3 = 10",
    "completeSpeech": "太棒了！7 和 3 是十的好朋友，啪！裝滿一盒變成 10 囉！"
  },
  "answer": 3,
  "meta": { "filledCount": 7, "emptyCount": 3, "a": 7, "target": 10 },
  "options": [ /* 3 個數值選項，範圍 1..9 */ ]
}
```
- **`renderer.js` 教具對應**：
  - 顯示十格盒：`filledCount` 格放 `emoji`，剩餘 `emptyCount` 格套用發光閃爍樣式引導目測。
  - **答對動畫接點**：答對時由 `index.js` 呼叫 `visualApi.onCorrect()`（或 `visualApi.revealAnswer(q.answer, { isCorrect: true })`），觸發剩餘空格自動補滿並「啪！」封箱變 `10` 之動畫，算式更新為 `q.makeTen.completeEquation`。

#### 3.2.4 `bridge-ten`（🚀 搬過去湊十）
- **使用等級**：L5（為主）、L7（混合挑戰）
- **嚴格數值規格**：
  - `leftCount`（`a`）`∈ [6..9]`
  - `rightCount`（`b`）`∈ [2..9]`
  - `11 <= leftCount + rightCount <= 18`
  - `needToTen = 10 - leftCount`（`1..4`）
  - `remainder = rightCount - needToTen`（`1..8`，保證 `needToTen + remainder === rightCount`）
  - `answer = leftCount + rightCount`（`11..18`）；選項值皆在 `11..20`。
- **必填欄位**：`item`、`leftCount`、`rightCount`、`needToTen`、`remainder`、`bridgeTen`、`equation`、`answer`。
- **範例 Payload**：
```jsonc
{
  "level": 5,
  "type": "bridge-ten",
  "badge": "🚀 搬過去湊十",
  "prompt": "左盒有 8 顆橘子，右邊有 5 顆，搬過去湊滿 10 顆，合起來有幾顆呢？",
  "speakPrompt": "用湊十魔法算算看！8 加 5，把右邊的橘子搬過去補滿 10 顆，合起來是多少呢？",
  "equation": "8 + 5 = ?",
  "item": { "emoji": "🍊", "name": "橘子", "unit": "顆" },
  "leftCount": 8,
  "rightCount": 5,
  "needToTen": 2,
  "remainder": 3,
  "bridgeTen": {
    "emoji": "🍊",
    "unit": "顆",
    "itemName": "橘子",
    "leftCount": 8,
    "rightCount": 5,
    "needToTen": 2,
    "remainder": 3,
    "originalEquation": "8 + 5 = ?",
    "bridgedEquation": "8 + 5 ➔ 10 + 3 = ?",
    "bridgeSpeech": "太棒了！搬 2 顆過去把 8 補滿變成 10，右邊剩下 3 顆，10 加 3 是多少呢？"
  },
  "answer": 13,
  "meta": {
    "operation": "bridge-ten",
    "augend": 8,
    "addend": 5,
    "leftCount": 8,
    "rightCount": 5,
    "needToTen": 2,
    "remainder": 3,
    "sum": 13
  },
  "options": [ /* 3 個數值選項，範圍 11..20 */ ]
}
```
- **`renderer.js` 教具對應**：
  - 左十格盒呈現 `leftCount` 顆＋`needToTen` 個發光空格；右邊呈現 `rightCount` 顆。
  - 點右邊物品或點「✨ 搬過去湊滿 10！」按鈕（動畫期間鎖定防連點），將 `needToTen` 顆飛入左盒封箱變 `10`，右邊剩 `remainder` 顆。
  - 算式橫幅同步轉為 `q.bridgeTen.bridgedEquation`（`8 + 5 ➔ 10 + 3 = ?`），並可播放 `q.bridgeTen.bridgeSpeech`。

---

### 3.3 L3 / L4（與大於 10 數量）封箱視覺結構欄位

為支援 `#57` 將 L3（數感）與 L4（不進位加法）大於 10 的數量預設升級為「封箱 `10` 盒＋散數」＋「👀 打開盒子數數看」，`generator.js` 在既有 `groups`、`compareGroups` 與 L4 `choice` 題型中補充以下向下相容欄位：

```ts
interface ItemGroup {
  emoji: string;
  count: number;       // 既有必填
  tenBoxes: number;    // 新增：Math.floor(count / 10)（count <= 10 時：10 為 1 或 L1 為 0，見下說明）
  ones: number;        // 新增：count - tenBoxes * 10
  sealedTen: boolean;  // 新增：true 代表此群組（count > 10）預設以「封箱 10 盒 + 散數」呈現
}
```
- 規則：
  - **L1（10 以內複習）**：所有群組 `sealedTen: false`、`tenBoxes: 0`、`ones: count`，維持逐顆點數。
  - **L3 `count`（11～20）**：`question.sealedTenFrame = true`；`groups[0]` 帶 `tenBoxes = Math.floor(count / 10)`（11～19 為 `1`，20 為 `2`）、`ones = count % 10`、`sealedTen = true`。
  - **L3 `compare`（11～20 兩盤）**：`question.sealedTenFrame = true`；`compareGroups[0..1]` 各自帶 `tenBoxes`、`ones`、`sealedTen: true`。
  - **L4 `add` & L7 `add`（不進位加法 `a + b`，`a ∈ [11..18]`）**：`question.sealedTenFrame = true`；
    - `groups[0]`：`{ emoji, count: a, tenBoxes: 1, ones: a % 10, sealedTen: true }`
    - `groups[1]`：`{ emoji, count: b, tenBoxes: 0, ones: b, sealedTen: false }`
  - **L4 `choice`（生活不進位加法挑戰）**：保留既有 `visualItems: [item.emoji, "${augend} + ${addend} = ?"]`，並**額外補上 `sealedTenFrame: true` 與 `groups`**（同 L4 `add` 結構），讓 `#57` 可視需要渲染「1 盒封箱 `10` ＋散數」視覺輔助，同時不破壞既有 `visualItems` 契約。
- **`renderer.js` 判斷原則**：只要 `grp.sealedTen === true`（且 `grp.tenBoxes >= 1`），預設呈現 `grp.tenBoxes` 盒封箱 `10` ＋ `grp.ones` 顆可點散數，並提供「👀 打開盒子數數看」切換按鈕展開確認裡面的 10 顆。

---

### 3.4 `renderer.js` ↔ `index.js` 控制介面擴充契約

```ts
interface VisualController {
  revealAnswer(displayValue: string | number, options?: { isCorrect?: boolean }): void;
  onCorrect?(): void;              // 答對時觸發教具慶祝動畫（如 make-ten 補滿封箱變 10）
  onWrongAttempt?(attempt: number): void; // 答錯重試時可高亮／微震動教具引導按鈕
  destroy?(): void;                // 切題或卸載時清除動畫 timer，避免記憶體／語音殘留
}
```
- **非阻塞原則**：所有教具按鈕皆為選用引導，使用者不點任何教具按鈕仍可直接點選答案過關。
- **防連點原則**：`pack-ten` 封箱、`ten-plus` 交換／偷看、`bridge-ten` 搬移等動畫期間需以布林狀態鎖防止重複觸發或顆數錯亂。

---

### 3.5 `adaptive.js` `MAX_LEVEL = 7` 與舊進度無損相容契約

- `MAX_LEVEL = 7`、`MIN_LEVEL = 1`、`LEVEL_UP_STREAK_REQUIRED = 3`、`LEVEL_UP_ACCURACY_THRESHOLD = 80`。
- `clampLevel(val)`：接受整數 `1..7`；超出範圍或非整數回退至 `1`。
- **舊 `audrey.progress.v2` 無損相容**：
  - 既有資料的 `math.level`（`1..5`）、`totalStars`、`roundsCompleted`、`lastPlayed`、`history`（最多保留 50 筆）、`weakTypes`、`streakPassCount` 經 `normalizeMathState()` 完整保留、**絕不歸零或刪除**。
  - 若舊 `weakTypes` 含 `missing`/`compare` 等題型鍵值，當使用者於新 L2（不含這些題型）出題時，`generator.js` 會安全忽略不屬於該等級的鍵值而不報錯；進入 L3 時自動恢復加權。
  - 連勝升級：`level 1 → 2 → 3 → 4 → 5 → 6 → 7`，連續 3 回正確率 ≥ 80%（且 `settings.autoLevelUp !== false`）即回傳 `{ fromLevel, toLevel, fromCode, toCode, toTitle, streak }`；到達 `level === 7` 時 `getLevelUpSuggestion()` 固定回傳 `null`。
  - `getWeakTypeSummary()` 透過 `TYPE_LABELS` 正確輸出全部 12 種題型（含 4 種新題型）之繁體中文名稱。

---

### 3.6 回合配題與防重複規則（`generateRound`）

- 一般等級（L1、L2、L3、L4、L6、L7）：每回 5 題，**保證至少 2 種不同題型**（含 `weakTypes` 加權時亦然）。
- **L5（跨十進位魔法）**：
  - 標準回合（無 `weakTypes`）預設產出 4 題 `bridge-ten` + 1 題 `ten-plus`。
  - 若有 `weakTypes` 加權 `bridge-ten`，允許全回皆為 `bridge-ten`（因 `minDistinctTypes = 1`）；若加權 `ten-plus`，則提升 `ten-plus` 至 ≥ 2 題並保留 `bridge-ten`。
  - **嚴格不連出相同算式**：`generateRound` 檢查 `equation`（以及 `bridge-ten` 的 `(leftCount, rightCount)` 鍵值），確保相鄰兩題絕不出現完全相同算式，且盡可能整回 5 題不重複。

---

## 4. 關鍵流程與相容性權衡

1. **過渡期零崩潰設計（#56 合入後、#57 合入前）**：
   - 既有 `js/math/index.js` 仍只渲染 `1..5`，`LEVELS[1..5]` 皆存在且具完整 `icon`/`code`/`title`/`shortDesc`。
   - 既有 `js/math/renderer.js` 對尚未實作的新 `type`（`pack-ten`、`ten-plus`、`make-ten`、`bridge-ten`）安全略過並回傳 `{ revealAnswer() {} }`，不影響題幹、選項作答、語音朗讀與結算流程。
   - L3/L4 `groups` 僅新增欄位（`tenBoxes`/`ones`/`sealedTen`），不更改既有 `emoji`/`count` 結構。
2. **教具語音不劇透原則**：
   - 操作教具按鈕時的 `actionSpeech` / `swapSpeech` / `bridgeSpeech` 僅引導孩子看見「10 + 幾」，不直接說出最終答案數字；真正答對後才由 `praise` / `revealSpeech` / `completeSpeech` 揭曉強化記憶。
3. **頂層與巢狀欄位雙露**：
   - PRD 明文點名的檢驗欄位（`needsSwap`、`tenBoxes`、`leftCount`、`rightCount`、`needToTen`、`remainder`）同時放於題目頂層、專屬教具物件（`tenPlus` / `bridgeTen`）與 `meta`，降低測試與 UI 串接誤讀風險。

---

## 5. 測試與回滾策略

- **單元測試（#56）**：
  - `tests/math_generator.test.mjs`（GitHub Actions `node --test`）＋ `tests/test_math_generator.html` / `tests/run_math_generator_check.py`（本機 Headless Chrome）：
    - L1～L7 各隨機產生 1000 題零違規（3 唯一選項、1 正解、無負數、值 ≤ 20、全文字零「錯」字）。
    - L2 `pack-ten` 1000 題涵蓋 11～20 含 `20`；`ten-plus` 1000 題涵蓋 `10+n`、`n+10`（`needsSwap: true`）、`10+10`（`tenBoxes: 2`）；`make-ten` 涵蓋 `1..9`。
    - L4 不進位（個位和 ≤ 9 且和 ≤ 20）、L6 不退位（個位足夠減且差 ≥ 10）。
    - L5 `bridge-ten` 1000 題嚴格滿足 `6 ≤ a ≤ 9`、`2 ≤ b ≤ 9`、`11 ≤ a+b ≤ 18`、`needToTen + remainder === b`，且 L5 回合不連續重複相同算式。
    - L7 覆蓋 `add`/`subtract`/`pattern`/`choice`/`bridge-ten` 全部 5 種題型與 3 種規律／整點半點時鐘。
    - `weakTypes` 加權於 L1～L7 正常提升目標題型出現頻率。
  - `tests/math_adaptive.test.mjs`：`MAX_LEVEL === 7`、舊 L1～L5 進度無損保留、新題型弱項追蹤、連續 3 回 ≥ 80% 升至 L7、L7 不再建議升級。
- **E2E 回歸（#58）**：待 `#55` 與 `#57` 皆合併後，更新並執行全量 E2E 與 1024×768 / 390×844 雙版面檢查。
- **回滾方式**：所有引擎變更集中於 `js/math/generator.js`、`js/math/adaptive.js` 及測試檔，且不破壞 `audrey.progress.v2` schema，可單獨 revert PR 無副作用。
