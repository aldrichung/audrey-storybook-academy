# Design Doc：概念小卡（`concepts/`）與看圖說故事（`narrative/`）內容格式與驗證規範

- **關聯 Issue**：`#25`
- **關聯 PRD**：`docs/prd/20261225-math-practice-and-cognition-narrative.md`
- **作者**：Engineer B（`eng-b`）
- **狀態**：In Review

---

## 1. 技術背景與設計目標

### 核心目標
1. 為「Audrey繪本學堂」新增的兩大內容模組——**認識新事物（概念小卡 `concepts/`）** 與 **看圖說故事（5 階梯敘事 `narrative/`）**——定義清晰、嚴格且可驗證的靜態 JSON 資料格式（Schema）。
2. 提供零第三方依賴（僅使用 Python 標準函式庫）的驗證腳本 `scripts/validate_content.py`，在本地開發、每日排程 Agent 產出、PR 自動合併與 GitHub Pages 部署前執行一致的品質與安全把關。
3. 擴充 `.github/workflows/auto-merge-lessons.yml` 與 `.github/workflows/deploy-pages.yml`，使每日內容 PR 可安全納入 `concepts/` 與 `narrative/` 並正確部署至 GitHub Pages，同時維持既有 `lessons/` 流程零回歸。

### 非目標（不處理）
- 不修改既有的繪本課格式與 `scripts/validate_lessons.py`。
- 不實作概念小卡前端 UI（`js/concepts/*`）或看圖說故事前端 UI（`js/narrative/*`）。
- 不觸碰首頁選單、進度模組或共用前端檔（`app.js`、`index.html`、`style.css`、`js/progress.js`、`js/home.js`、`docs/design/module-contract.md`）。

---

## 2. 架構與模組邊界（Architecture & Ownership）

| 檔案／目錄 | 歸屬 | 說明 |
| :--- | :--- | :--- |
| `docs/design/content-format.md` | Eng B（Issue #25） | 本文件：內容格式、注音規則、授權白名單、圖片與 CI 規範 |
| `concepts/manifest.json`、`concepts/<id>/*` | Eng B（Issue #25） | 概念小卡索引、單一概念 JSON 與照片資源 |
| `narrative/manifest.json`、`narrative/<id>/*` | Eng B（Issue #25） | 看圖說故事索引、單一場景 JSON 與圖片資源 |
| `scripts/validate_content.py` | Eng B（Issue #25） | 零依賴 Python 內容驗證腳本 |
| `scripts/test_validate_content.py` | Eng B（Issue #25） | 驗證腳本與 CI 白名單自動化測試 |
| `.github/workflows/auto-merge-lessons.yml` | Eng B（Issue #25） | 接入 `validate_content.py` 並擴充路徑白名單至三內容目錄 |
| `.github/workflows/deploy-pages.yml` | Eng B（Issue #25） | 於 `build` job 接入 `validate_content.py` 並確保部署包含新目錄 |
| `app.js`、`index.html`、`style.css`、`js/progress.js`、`js/home.js`、`docs/design/module-contract.md` | Eng A（Issue #21） | Eng B 嚴禁修改 |

### 目錄結構

```text
concepts/
  manifest.json
  <concept-id>/
    concept.json
    assets/
      1.jpg        # 支援 .jpg / .jpeg / .png / .webp
      2.jpg

narrative/
  manifest.json
  <scene-id>/
    scene.json
    assets/
      scene.jpg    # 支援 .jpg / .jpeg / .png / .webp
```

---

## 3. 介面契約與資料模型（Interface Contracts & Schema）

### 3.1 通用規則

1. **編碼與 JSON 合法性**：所有 `.json` 檔案必須為合法 UTF-8 編碼 JSON。
2. **`id` 命名規則**：
   - 僅允許小寫英文字母、數字與連字號：`^[a-z0-9]+(?:-[a-z0-9]+)*$`（例如 `sunset`、`lake-picnic`）。
   - 在各自的 `manifest.json` 中必須唯一，不可重複。
   - 內層 `concept.json` / `scene.json` 的 `id` 必須與 `manifest.json` 項目一致，且與所屬目錄名稱一致。
3. **檔案路徑規則**：
   - `manifest.json` 中的 `dataFile`、`coverImage`、`image` 採**相對於 repo 根目錄**之路徑（例如 `concepts/sunset/concept.json`、`concepts/sunset/assets/1.png`），與 `lessons/manifest.json` 慣例一致。
   - `concept.json` 中的 `photos[].file` 與 `scene.json` 中的 `image` 採**相對於該項目資料夾（`concepts/<id>/` 或 `narrative/<id>/`）**之路徑（例如 `assets/1.png`、`assets/scene.png`）。
   - 所有路徑嚴禁使用絕對路徑或路徑穿越（`..`）。

---

### 3.2 台灣教育部標準逐字注音（`chars`）規範

沿用 `scripts/validate_lessons.py` 與 `COURSE_GENERATOR.md` 的注音規則，並於 `validate_content.py` 採嚴格驗證：

- **資料結構**：`Array<{ "c": string, "z": string }>`
- **允許注音字元集**：
  - 聲母／介音／韻母（37 個）：`ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦ`
  - 聲調（4 個）：二聲 `ˊ`、三聲 `ˇ`、四聲 `ˋ`、輕聲 `˙`（一聲無記號）
- **嚴格驗證條件**：
  1. `chars` 必須為非空陣列，每個元素為物件，含非空字串 `c` 與字串 `z`。
  2. 所有 `c` 依序串接後，必須與對應原文欄位**一字不差**（`"".join(item["c"] for item in chars) == text`）。
  3. **標點符號與空白**（Unicode 類別 `P*`、`Z*`、`S*`，如 `，。！？、；：「」『』（）…`）的 `z` **必須為空字串 `""`**。
  4. **中文國字**（CJK Unified Ideographs）的 `z` **不可為空字串**，必須僅包含上述允許字元，至少包含 1 個注音符號，最多 1 個聲調；輕聲 `˙` 必須置於開頭（如 `"˙ㄉㄜ"`），二／三／四聲 `ˊˇˋ` 必須置於結尾（如 `"ㄒㄧˋ"`）。

#### `concept.json` 強制逐字注音對照表

| 原文字段 | 對應注音陣列欄位 | 條件 |
| :--- | :--- | :--- |
| `word` | `chars` | **必填** |
| `definition` | `definitionChars` | **必填** |
| `contrast[].note` | `contrast[].noteChars` | **必填** |
| `useSentences[].text` | `useSentences[].chars` | **必填** |
| `photos[].caption` | `photos[].captionChars` | `category == "emotion"` 時**必填**；其他分類選填（若提供則驗證） |

> `scene.json` 若提供選填注音欄位（`titleChars`、`q1[].promptChars`、`sentenceChoice[].chars`），驗證腳本亦會套用相同嚴格注音檢查。

---

### 3.3 圖片格式、體積、尺寸與授權白名單

#### 圖片技術上限（適用 `concept.json` 所有照片與 `scene.json` 場景圖）
- **支援格式**：JPEG（`.jpg` / `.jpeg`）、PNG（`.png`）、WebP（`.webp`），透過純 Python 解析實際檔案二進位標頭驗證，拒絕副檔名偽造或損毀檔。
- **檔案大小上限**：`≤ 300 KB`（`307,200` bytes）。
- **圖片寬度上限**：`≤ 1200 px`（且寬、高皆必須 `> 0`）。

#### 授權白名單（`photos[].license`）
僅允許商業友善、可安全嵌入靜態教學網站的授權字串（區分標準格式，精確比對）：

| 授權類型 | 允許值 |
| :--- | :--- |
| CC0 | `CC0`、`CC0 1.0` |
| CC BY | `CC BY`、`CC BY 2.0`、`CC BY 2.5`、`CC BY 3.0`、`CC BY 4.0` |
| CC BY-SA | `CC BY-SA`、`CC BY-SA 2.0`、`CC BY-SA 2.5`、`CC BY-SA 3.0`、`CC BY-SA 4.0` |
| 公有領域 | `公有領域` |
| 家長自拍／自製 | `家長自行提供` |

> **明確拒絕**：`CC BY-NC`、`CC BY-ND`、`CC BY-NC-SA`、`All Rights Reserved`、`Copyright`、`Unknown` 或空字串。

#### `sourceUrl` 規則
- 所有照片皆**必填非空 `sourceUrl`**。
- 當 `license` 為公開授權（`CC0*`、`CC BY*`、`CC BY-SA*`、`公有領域`）時，`sourceUrl` 必須為 `http://` 或 `https://` 開頭之有效網址。
- 當 `license` 為 `家長自行提供` 時，`sourceUrl` 允許 `http://`、`https://`、`local://` 或 `parent://` 開頭之識別 URI。

#### `photoType` 規則
- 選填，預設 `"real"`；僅允許 `"real"`（真實照片）或 `"ai-photoreal"`（找不到合適真實照片時，使用 AI 生成之寫實照片風，前端需標示來源）。

---

### 3.4 `concepts/manifest.json` Schema

```json
{
  "version": 1,
  "updatedAt": "2026-12-25T12:00:00+08:00",
  "concepts": [
    {
      "id": "sunset",
      "word": "夕陽",
      "category": "sky",
      "coverImage": "concepts/sunset/assets/1.png",
      "dataFile": "concepts/sunset/concept.json",
      "addedAt": "2026-12-25"
    }
  ]
}
```

| 欄位 | 型別 | 必填 | 說明 |
| :--- | :--- | :---: | :--- |
| `version` | integer | 建議 | 格式版本號，目前為 `1` |
| `updatedAt` | string | 必填 | 最後更新時間（台北時間 ISO-8601） |
| `concepts` | array | 必填 | 概念清單（每筆 `id` 唯一） |
| `concepts[].id` | string | 必填 | 概念唯一識別碼（slug） |
| `concepts[].word` | string | 必填 | 詞彙名稱（須與 `concept.json` 一致） |
| `concepts[].category` | string | 必填 | 分類白名單：`sky`、`place`、`transport`、`occupation`、`object`、`food`、`nature`、`emotion` |
| `concepts[].coverImage` | string | 必填 | 封面圖相對路徑（自 repo 根目錄），圖檔須存在且符合圖片上限 |
| `concepts[].dataFile` | string | 必填 | `concept.json` 相對路徑（自 repo 根目錄），須存在 |
| `concepts[].addedAt` | string | 建議 | 加入日期 `YYYY-MM-DD` |

---

### 3.5 `concepts/<id>/concept.json` Schema

```json
{
  "id": "sunset",
  "word": "夕陽",
  "chars": [
    { "c": "夕", "z": "ㄒㄧˋ" },
    { "c": "陽", "z": "ㄧㄤˊ" }
  ],
  "category": "sky",
  "definition": "傍晚太陽慢慢下山，天空變橘紅色。",
  "definitionChars": [
    { "c": "傍", "z": "ㄅㄤˋ" }
  ],
  "photos": [
    {
      "file": "assets/1.png",
      "caption": "海邊橘紅色的夕陽。",
      "captionChars": [
        { "c": "海", "z": "ㄏㄞˇ" }
      ],
      "credit": "Audrey繪本學堂內建範例圖",
      "license": "CC0 1.0",
      "sourceUrl": "https://aldrichung.github.io/audrey-storybook-academy/",
      "photoType": "real"
    }
  ],
  "contrast": [
    {
      "id": "sunrise",
      "note": "早上太陽從東方升起。",
      "noteChars": [
        { "c": "早", "z": "ㄗㄠˇ" }
      ]
    }
  ],
  "useSentences": [
    {
      "text": "傍晚天空有美麗的夕陽。",
      "chars": [
        { "c": "傍", "z": "ㄅㄤˋ" }
      ],
      "correct": true,
      "praise": "答對了！夕陽就是傍晚下山的太陽喔！"
    },
    {
      "text": "我把夕陽放進書包裡。",
      "chars": [
        { "c": "我", "z": "ㄨㄛˇ" }
      ],
      "correct": false,
      "hint": "夕陽在遠遠的天空上，裝不進書包裡喔！"
    }
  ]
}
```

| 欄位 | 型別 | 必填 | 驗證規則 |
| :--- | :--- | :---: | :--- |
| `id` | string | 必填 | 與 manifest `id` 及目錄名稱一致 |
| `word` | string | 必填 | 非空字串，與 manifest `word` 一致 |
| `chars` | array | 必填 | 對應 `word` 的嚴格逐字注音 |
| `category` | string | 必填 | 合法分類白名單，與 manifest `category` 一致 |
| `definition` | string | 必填 | 兒童化一句說明（非空字串） |
| `definitionChars` | array | 必填 | 對應 `definition` 的嚴格逐字注音 |
| `photos` | array | 必填 | 長度 `≥ 2`；每張必填 `file`、`credit`、`license`（白名單）、`sourceUrl`；圖檔存在、≤ 300 KB、寬 ≤ 1200 px；若 `category == "emotion"` 則 `caption` 與 `captionChars` 亦必填 |
| `contrast` | array | 必填 | 長度 `≥ 1`；每項 `id` 不得等於自身且必須存在於 `concepts/manifest.json`；每項必填 `note` 與 `noteChars`（嚴格逐字注音） |
| `useSentences` | array | 必填 | 長度 `≥ 2`（建議 3 句）；每項必填 `text`、`chars`（嚴格逐字注音）、`correct`（布林值）；**剛好 1 項 `correct: true`** |

---

### 3.6 `narrative/manifest.json` Schema

```json
{
  "version": 1,
  "updatedAt": "2026-12-25T12:00:00+08:00",
  "scenes": [
    {
      "id": "sunset-beach-walk",
      "title": "海邊看夕陽",
      "image": "narrative/sunset-beach-walk/assets/scene.png",
      "dataFile": "narrative/sunset-beach-walk/scene.json",
      "concepts": ["sunset"],
      "addedAt": "2026-12-25"
    }
  ]
}
```

| 欄位 | 型別 | 必填 | 說明 |
| :--- | :--- | :---: | :--- |
| `version` | integer | 建議 | 格式版本號，目前為 `1` |
| `updatedAt` | string | 必填 | 最後更新時間（台北時間 ISO-8601） |
| `scenes` | array | 必填 | 場景清單（每筆 `id` 唯一） |
| `scenes[].id` | string | 必填 | 場景唯一識別碼（slug） |
| `scenes[].title` | string | 必填 | 場景標題 |
| `scenes[].image` | string | 必填 | 場景圖相對路徑（自 repo 根目錄），須存在且符合圖片上限 |
| `scenes[].dataFile` | string | 必填 | `scene.json` 相對路徑（自 repo 根目錄），須存在 |
| `scenes[].concepts` | array | 必填 | 關聯概念 `id` 陣列，每項必須存在於 `concepts/manifest.json` |
| `scenes[].addedAt` | string | 建議 | 加入日期 `YYYY-MM-DD` |

---

### 3.7 `narrative/<id>/scene.json` Schema

```json
{
  "id": "sunset-beach-walk",
  "title": "海邊看夕陽",
  "titleChars": [
    { "c": "海", "z": "ㄏㄞˇ" }
  ],
  "image": "assets/scene.png",
  "imageCredit": "Audrey繪本學堂內建範例圖",
  "imageLicense": "家長自行提供",
  "imageSourceUrl": "local://parent-provided/sunset-beach-walk",
  "concepts": ["sunset"],
  "q1": [
    {
      "prompt": "天空現在是什麼顏色？",
      "options": [
        { "t": "橘紅色", "correct": true },
        { "t": "全黑色", "correct": false },
        { "t": "亮綠色", "correct": false }
      ]
    }
  ],
  "sentenceChoice": [
    { "t": "小朋友在海邊看夕陽。", "correct": true },
    { "t": "小狗在公園睡午覺。", "correct": false },
    { "t": "小朋友在廚房煮晚餐。", "correct": false }
  ],
  "blocks": {
    "who": ["小朋友", "小貓咪", "郵差叔叔"],
    "where": ["在海邊", "在公園", "在學校"],
    "what": ["看夕陽", "踢足球", "畫圖畫"],
    "answer": {
      "who": "小朋友",
      "where": "在海邊",
      "what": "看夕陽"
    }
  },
  "rubric": {
    "who": ["小朋友", "小孩", "女孩", "男孩", "孩子"],
    "where": ["海邊", "沙灘", "海岸"],
    "what": ["看夕陽", "看太陽", "散步", "看風景"],
    "sceneDescription": "傍晚橘紅色的天空下，小朋友在海邊沙灘上看夕陽。"
  }
}
```

| 欄位 | 型別 | 必填 | 驗證規則 |
| :--- | :--- | :---: | :--- |
| `id` | string | 必填 | 與 manifest `id` 及目錄名稱一致 |
| `title` | string | 必填 | 場景標題（非空字串）；若提供 `titleChars` 則驗證逐字注音 |
| `image` | string | 必填 | 相對於 `narrative/<id>/` 之圖檔路徑，檔案存在、格式合法、≤ 300 KB、寬 ≤ 1200 px |
| `imageCredit` / `imageLicense` / `imageSourceUrl` | string | 建議 | 標註場景圖來源與授權；若提供 `imageLicense` 必須符合授權白名單 |
| `concepts` | array | 必填 | 字串陣列（允許空陣列或非空），每個元素必須存在於 `concepts/manifest.json` |
| `q1` | array | 必填 | 階梯 1 選擇題，長度 `≥ 1`；每題須含非空 `prompt` 與 `options`（長度 `≥ 2`），每項含非空 `t` 與布林 `correct`，**剛好 1 個 `correct: true`** |
| `sentenceChoice` | array | 必填 | 階梯 2 選句題，長度 `≥ 2`（建議 3 句）；每項含非空 `t` 與布林 `correct`，**剛好 1 個 `correct: true`** |
| `blocks` | object | 必填 | 階梯 3 積木排序與階梯 4 填空詞庫；必含 `who`、`where`、`what`（各為非空字串陣列，建議 ≥ 2 項且不重複）與 `answer`（含 `who`、`where`、`what`，且各自必存在於對應陣列中） |
| `rubric` | object | 必填 | 階梯 5 Gemini 評分基準；必含 `who`、`where`、`what`（各為非空字串陣列，每項為非空關鍵詞／同義詞），選填 `sceneDescription` |

---

## 4. 關鍵流程與權衡（Key Flows & Trade-offs）

### 4.1 零第三方依賴設計
- GitHub Actions 預設 `ubuntu-latest` 執行 `python3` 不需額外 `pip install`。
- `scripts/validate_content.py` 透過 `struct` 直接解析 PNG (`IHDR`)、JPEG (`SOF0`–`SOF15`) 與 WebP (`VP8 `/`VP8L`/`VP8X`) 標頭以取得寬高，兼顧零依賴、快速執行與格式防偽。

### 4.2 `contrast` 雙向存在性與範例設計
- 由於驗證器強制 `contrast[].id` 必須實際存在於 `concepts/manifest.json` 與對應目錄中，任何單一孤立概念無法通過檢查。
- 因此本專案初始範例提供一組互為對照的概念（`sunset` ↔ `sunrise`）與 1 個關聯 `sunset` 的範例場景（`sunset-beach-walk`），開箱即通過全套驗證。

### 4.3 CI 安全閘門與白名單擴充
1. **`.github/workflows/auto-merge-lessons.yml`**：
   - 於自動合併前依序執行 `python3 scripts/validate_lessons.py` 與 `python3 scripts/validate_content.py`。
   - 路徑白名單由僅限 `lessons/*` 擴充為僅限 `lessons/*`、`concepts/*`、`narrative/*`；只要 PR 含任何此三目錄以外的檔案，即拒絕自動合併。
   - 保留同源檢查（`head.repo.full_name == github.repository`）、非草稿檢查與內容分支前綴閘門（`lessons/`、`concepts/`、`narrative/`），避免一般程式或設定修改 PR 誤觸自動合併。
2. **`.github/workflows/deploy-pages.yml`**：
   - 於 `build` job 依序執行 `python3 scripts/validate_lessons.py` 與 `python3 scripts/validate_content.py`。
   - 確認 `concepts/manifest.json` 與 `narrative/manifest.json` 存在，並透過 `actions/upload-pages-artifact@v3`（`path: "."`）完整發布 `lessons/`、`concepts/` 與 `narrative/`。

---

## 5. 測試與回滾策略（Test & Rollback Plan）

### 單元與整合測試範圍（`scripts/test_validate_content.py`）
- **正向測資**：
  - 專案實際 `concepts/` 與 `narrative/` 範例資料零錯誤通過。
  - PNG、JPEG、WebP 圖片尺寸解析與 300 KB / 1200 px 邊界值（恰好 300 KB 與 1200 px 應通過）。
  - 所有授權白名單（`CC0`、`CC BY 4.0`、`CC BY-SA 4.0`、`公有領域`、`家長自行提供`）通過。
  - 情緒類概念附 `captionChars` 通過。
- **負面測資（必須全部攔截）**：
  - 缺授權欄位（`credit`、`license`、`sourceUrl` 任一缺失或為空）。
  - 非白名單授權（如 `CC BY-NC 4.0`、`All Rights Reserved`）。
  - 照片不足 2 張、圖檔遺失、路徑穿越（`../`）、損毀假圖檔。
  - 圖片體積超限（> 300 KB）與寬度超限（> 1200 px）。
  - `useSentences`、`q1`、`sentenceChoice` 出現 0 個或 ≥ 2 個 `correct: true`。
  - `word`、`definition`、`contrast[].note`、`useSentences[].text` 任一處缺少逐字注音、串接不符、標點 `z` 非空、國字 `z` 為空、或含非標準注音字元／不合規聲調。
  - 情緒類概念缺少 `captionChars`。
  - `contrast` 為空、指向自己、或指向不存在的概念 `id`。
  - `scene.json` 的 `concepts` 指向不存在的概念、`blocks.answer` 不在詞庫中、`rubric` 缺少三要素。
- **CI 白名單測試**：
  - 驗證只改 `concepts/`、只改 `narrative/`、或混合三內容目錄之檔案清單可通過白名單。
  - 驗證夾帶 `app.js`、`scripts/validate_content.py` 或 `.github/workflows/*` 之檔案清單被拒絕。
  - 檢查 `.github/workflows/auto-merge-lessons.yml` 與 `.github/workflows/deploy-pages.yml` 已接入 `validate_content.py`。

### 回滾方式
- 本次變更皆為新增內容格式、驗證腳本與 CI 設定，未修改任何既有前端邏輯或既有課程資料；若需回滾，直接 revert 本 PR 即可完全恢復原狀。
