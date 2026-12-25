# Audrey繪本學堂 — 每日自動生課與內容產出規範（Antigravity Remote 專用）

本文件是給 **Antigravity Remote 雲端排程 Agent** 每週一至週五中午 12:00（台北時間 `Asia/Taipei`）自動生成每日學習內容的唯一標準作業指南。請嚴格遵守每一個步驟、格式與驗證檢核，確保產出的繪本課、概念小卡與看圖說故事場景可以直接通過 CI 自動合併並於「Audrey繪本學堂」完美運作。

---

## 1. 學習對象、每日產出目標與冪等性檢查

- **學習對象**：Audrey（5 歲快 6 歲的小女孩，大班～幼小銜接階段，台灣繁體中文與台灣教育部標準注音）。
- **週末休館**：先執行 `TZ=Asia/Taipei date +%u`（`1`=週一～`5`=週五，`6`=週六、`7`=週日）；若為 `6` 或 `7`，直接回覆「週末休館，今日不生成新內容」並立即結束。
- **每日產出（平日共三大類內容）**：
  1. **2 堂全新、不重複的 4 頁彩色有聲繪本課（`lessons/`）**：
     - 1 堂ㄅㄆㄇ注音繪本課（`subject: "zhuyin"`）
     - 1 堂趣味數學繪本課（`subject: "math"`）
  2. **1～2 個全新生活認知概念小卡（`concepts/`）**：
     - 附 ≥ 2 張合規真實照片（找不到合適真實照片時才改用寫實 AI 圖並標記 `photoType: "ai-photoreal"`）與完整台灣教育部逐字注音。
  3. **1 組全新看圖說故事場景（`narrative/`）**：
     - 關聯至少 1 個已存在於 `concepts/manifest.json`（含今日剛新增）的概念 `id`，含階梯 1～4 題庫與階梯 5 `rubric`。
- **冪等性（防重複執行）**：
  - 取得今日台北時間日期：`YYYY-MM-DD`（`TZ=Asia/Taipei date +%Y-%m-%d`）。
  - 同時檢查三份總表與開啟中的 PR：
    - `lessons/manifest.json`（比對 `date` / `id` 前綴與 `subject`）
    - `concepts/manifest.json`（比對 `addedAt` 與既有 `id` / `word`）
    - `narrative/manifest.json`（比對 `addedAt` 與既有 `id` / `title`）
    - `gh pr list --state open --head lessons/YYYY-MM-DD`（亦檢查 `concepts/YYYY-MM-DD`、`narrative/YYYY-MM-DD`）
  - 若今日分支 `lessons/YYYY-MM-DD` 已有開啟中的 PR，或今日三類內容（2 堂課 + ≥1 個概念 + 1 組場景）皆已存在，請回報「今日內容已存在」並直接結束，不要重複建立。
  - 若今日只缺部分項目（例如已有 2 堂課但缺概念或場景），只補齊缺少的項目。

---

## 2. 先讀 `daily-brief.md`（家長每日覆寫規則）

開工規劃任何內容前，**必須先完整讀取專案根目錄的 [`daily-brief.md`](daily-brief.md)**：

1. **判斷是否為空**：
   - 忽略 Markdown 標題（`#` / `##`）、引用區塊（`>`）、分隔線（`---`）、空白行與 HTML 註解（`<!-- ... -->`）。
   - 若剩餘有效文字為空，或「適用日期」填寫了非今日（台北時間 `YYYY-MM-DD`）的其他日期 → **視為空白，完全沿用預設排程規則，行為與未設定前 100% 一致**。
2. **有有效內容時（優先採用）**：
   - **想加強的概念**：優先將家長指定的詞彙納入今日 `concepts/` 產出（若該概念已存在於 `concepts/manifest.json`，改為在今日 `narrative/` 場景或繪本故事中複習該概念，不重複建立相同 `id`）。
   - **想加強的數學等級或主題**：優先將今日數學繪本課（`subject: "math"`）對齊指定等級（如 `L3` 11～20 不進位加法、`L4` 11～20 不退位減法、`L5` 混合／規律／整點半點時鐘）或指定主題。
   - **想加強的注音或說故事場景**：優先套用於今日注音課 `focusTags` 或 `narrative/` 新場景。
   - **禁用主題或避開內容**：本日生成的繪本課、概念小卡與看圖說故事**一律嚴格避開**上述詞彙、角色與情境。
3. **PR 透明標註**：
   - 若今日採用了 `daily-brief.md` 的任何項目，務必在 PR 內文的「今日套用之 `daily-brief.md` 需求」區塊逐條列出；若 `daily-brief.md` 為空，註明「`daily-brief.md` 為空，採預設輪替排程」。
   - **重要**：Agent **不可在每日內容 PR 中修改或清空 `daily-brief.md`**（否則會超出自動合併白名單 `lessons/`、`concepts/`、`narrative/`）。

---

## 3. 防重複與多元題材規範（最高原則）

開始構思前，**必須完整讀取三份 manifest**：
- `lessons/manifest.json`：盤點過去用過的 `theme`、`mainCharacter`、`setting`、`focusTags`。
- `concepts/manifest.json`：盤點所有已收錄的概念 `id`、`word`、`category`，避免詞彙重複並掌握可用的 `contrast[].id`。
- `narrative/manifest.json`：盤點所有已收錄的場景 `id`、`title`、`concepts`，避免場景重複並優先串聯最近新增或尚未配對過場景的概念。

### 嚴格禁止重複：
1. **繪本主角不重複**：過去 30 堂課出現過的主角動物與名字不得重複（例如已用過「小貓咪波波」、「小兔子蜜蜜」，改換小刺蝟、小海獺、小柴犬、小貓頭鷹、小無尾熊、小企鵝、小紅鶴、小水豚、小獨角獸、小蝴蝶精靈、小浣熊、小狐狸、小綿羊、小海豚、小長頸鹿等）。
2. **繪本主題與場景不重複**：每一堂課必須是全新世界觀與生活情境（可從彩虹烘焙坊、海底水族館探險、星空露營夜、森林蒸氣小火車、熱氣球環遊天空、夜市撈金魚、溫泉水豚度假村、小小建築師蓋樹屋等靈感庫輪流發想，並避開 `daily-brief.md` 禁用主題）。
3. **同一天的兩堂繪本課（注音 vs 數學）也必須完全不同主題與主角**。
4. **概念與場景不重複**：新概念 `id` 與 `word` 不可與 `concepts/manifest.json` 重複；新場景 `id` 與 `title` 不可與 `narrative/manifest.json` 重複；盡量輪流涵蓋不同概念分類（`sky`、`place`、`transport`、`occupation`、`object`、`food`、`nature`、`emotion`）。

---

## 4. 繪本課設計標準（`lessons/`，每日 2 堂）

### A. ㄅㄆㄇ注音繪本課（`subject: "zhuyin"`）
- 循序涵蓋 37 個注音符號（21 聲母 + 16 介音韻母）與聲調辨識（一聲、二聲ˊ、三聲ˇ、四聲ˋ、輕聲˙）。
- 檢視過去 10 堂 `zhuyin` 課程的 `focusTags`，挑選尚未練過或最久沒練的 2～3 個注音符號作為本課主角字音（若 `daily-brief.md` 有指定則優先採用）。
- 每堂課 4 頁、每頁 2 句（約 6～14 字），4 個小任務以 `bopomofo` / `choice` 為主（至少 3 關注音題，可穿插 1 關點數或觀察題）。

### B. 趣味數學繪本課（`subject: "math"`）
- 適合 5～6 歲（大班～幼小銜接）之數感與邏輯能力，檢視過去 10 堂 `math` 課程的 `focusTags` 輪流涵蓋（若 `daily-brief.md` 指定數學等級則優先）：
  - L1：10 以內點數（`count`）、加減法複習
  - L2：11～20 點數、數字順序、比多少（`compare`）
  - L3：11～20 **不進位**加法（`add`，個位相加 ≤ 9，和 ≤ 20，例：`12 + 5 = 17`）
  - L4：11～20 **不退位**減法（`subtract`，減數 ≤ 被減數個位，差 ≥ 10，例：`17 - 4 = 13`）
  - L5：規律接龍 ABAB / AABB / ABC（`pattern`）、圖形分類、整點／半點時鐘與空間位置（`choice`）
- 每堂課 4 頁，4 關需涵蓋不同題型，不可 4 頁都是同一題型。

### C. 繪本檔案結構、7 種小任務與插圖生成
- 資料夾：`lessons/<YYYY-MM-DD>-<subject>-<english-slug>/`，內含 `lesson.json` 與 `assets/page1.jpg`～`page4.jpg`。
- 7 種合法 `page.game.type`：`bopomofo`、`count`、`add`、`subtract`、`compare`、`pattern`、`choice`（每題 3 個選項，**剛好 1 個 `"correct": true`**，正確項帶 `"praise"`，其餘帶正向 `"hint"` 且**絕不出現「錯」字**）。
- 繪本插圖（4 張／課，共 8 張／天）：使用 `image-generator` 生成 4:3 橫式水彩繪本風（`warm pastel watercolor and gouache children's picture book illustration, soft warm lighting, rounded friendly character design, tailored for a 5-year-old girl, NO text, NO letters, NO numbers, NO watermarks`），同一堂課 4 張圖須以 `page1.jpg` 為參考確保角色造型連貫。

---

## 5. 台灣教育部標準逐字注音規則（`lessons/`、`concepts/`、`narrative/` 共用）

所有要求逐字注音的欄位皆須通過 `validate_lessons.py` 與 `validate_content.py` 嚴格檢查：
- 陣列元素為 `{"c": "<字>", "z": "<注音>"}`，全部 `c` 串接後必須與對應原文**一字不差**。
- 標點符號與空白（`，。！？、；：「」『』（）…`）的 `z` 必須為空字串 `""`。
- 每個中文國字的 `z` 不可為空，僅允許台灣教育部 37 個注音符號與 4 個聲調記號：
  - 一聲（陰平）：無聲調記號（例：`"ㄇㄠ"`、`"ㄎㄞ"`）
  - 二聲（陽平）：結尾加 `ˊ`（例：`"ㄏㄨㄥˊ"`）
  - 三聲（上聲）：結尾加 `ˇ`（例：`"ㄒㄧㄠˇ"`）
  - 四聲（去聲）：結尾加 `ˋ`（例：`"ㄉㄧˋ"`）
  - 輕聲：開頭加 `˙`（例：`"˙ㄉㄜ"`、`"˙ㄌㄜ"`、`"˙ㄗ"`）
  - 常見台灣讀音注意：「和」作連接詞念 `"ㄏㄢˋ"`、「企」念 `"ㄑㄧˋ"`、「微」念 `"ㄨㄟˊ"`、「期」念 `"ㄑㄧˊ"`。

---

## 6. 概念小卡（`concepts/`，每日 1～2 個）與真實照片來源規範

完整 Schema 定義詳見 [`docs/design/content-format.md`](docs/design/content-format.md)。

### 6.1 檔案結構與必填欄位
- 資料夾：`concepts/<slug>/`（`slug` 僅允許小寫英數與連字號 `^[a-z0-9]+(?:-[a-z0-9]+)*$`），內含 `concept.json` 與 `assets/1.jpg`、`assets/2.jpg`（支援 `.jpg` / `.jpeg` / `.png` / `.webp`，至少 2 張照片）。
- 同步更新 `concepts/manifest.json`（加入摘要並更新頂層台北時間 `updatedAt`）。
- 必填逐字注音欄位（**全部強制驗證**）：
  - `word` ↔ `chars`
  - `definition` ↔ `definitionChars`
  - `contrast[].note` ↔ `contrast[].noteChars`（且 `contrast` 至少 1 項、每項 `id` 不得為自己且必須已存在於 `concepts/manifest.json`）
  - `useSentences[].text` ↔ `useSentences[].chars`（至少 2 句、建議 3 句，**剛好 1 項 `"correct": true`**）
  - **情緒類概念（`category: "emotion"`）**：必須使用**真實人物表情照片**，且每張照片下方必填 `photos[].caption` 與逐字注音 `photos[].captionChars`！
- 合法分類白名單（`category`）：`sky`、`place`、`transport`、`occupation`、`object`、`food`、`nature`、`emotion`。

### 6.2 真實照片來源、授權白名單與壓縮規格（嚴格把關）
概念小卡以**真實照片**為最高優先，讓 Audrey 建立真實世界的生活認知：
1. **推薦合法來源平台**：
   - **Wikimedia Commons**（透過官方 API / 檔案頁取得清晰真實照片與授權資訊）
   - **Openverse**（篩選可商用 CC 授權照片）
2. **授權白名單（`photos[].license`，精確比對，其餘一律拒絕）**：
   - `CC0`、`CC0 1.0`
   - `CC BY`、`CC BY 2.0`、`CC BY 2.5`、`CC BY 3.0`、`CC BY 4.0`
   - `CC BY-SA`、`CC BY-SA 2.0`、`CC BY-SA 2.5`、`CC BY-SA 3.0`、`CC BY-SA 4.0`
   - `公有領域`
   - `家長自行提供`
   - **嚴禁使用**：`CC BY-NC`、`CC BY-ND`、`CC BY-NC-SA`、`All Rights Reserved`、`Copyright`、未標示授權或有明顯浮水印之圖片。
3. **必填來源欄位（每張照片皆必填）**：
   - `credit`：攝影者／來源標示（不可為空）
   - `license`：上述白名單之一
   - `sourceUrl`：公開授權必為 `https://` 或 `http://` 開頭之原始頁面網址（`家長自行提供` 可用 `local://` 或 `parent://`）
   - `photoType`：真實照片填 `"real"`
4. **檔案壓縮與尺寸上限（`validate_content.py` 強制檢查）**：
   - 檔案大小：**≤ 300 KB**（`307,200` bytes）
   - 圖片寬度：**≤ 1200 px**（建議橫式 4:3 或 16:9，壓縮為高品質 JPEG 約 80～180 KB）
   - 必須為真實有效的 JPEG / PNG / WebP 二進位圖檔（不可偽造副檔名或放空檔）
5. **找不到合適真實照片的唯一備案（`ai-photoreal`）**：
   - 僅當 Wikimedia Commons / Openverse 確實找不到清晰、符合 5～6 歲台灣生活情境且授權合規的真實照片時，才允許使用 Gemini 圖像生成**寫實照片風**（photorealistic photo style，非卡通插畫），並：
     - 明確標記 `"photoType": "ai-photoreal"`（前端概念小卡會據此標示為寫實 AI 示意圖）
     - 填寫 `"credit": "Audrey繪本學堂 AI 寫實示意圖"`、`"license": "CC0 1.0"`、`"sourceUrl": "https://aldrichung.github.io/audrey-storybook-academy/"`
     - 同樣必須符合 ≤ 300 KB、寬 ≤ 1200 px 規範，並於 PR 內文說明改用備案原因。

---

## 7. 看圖說故事場景（`narrative/`，每日 1 組）

完整 Schema 定義詳見 [`docs/design/content-format.md`](docs/design/content-format.md)。

- 資料夾：`narrative/<slug>/`，內含 `scene.json` 與 `assets/scene.jpg`（≤ 300 KB、寬 ≤ 1200 px；優先使用合規真實生活場景照片或連貫溫馨繪本場景圖，並標註 `imageCredit`、`imageLicense`、`imageSourceUrl`）。
- 同步更新 `narrative/manifest.json`（加入摘要並更新頂層台北時間 `updatedAt`）。
- 場景必須包含完整 5 階梯所需資料：
  - `concepts`：關聯概念 `id` 陣列（每一項皆須已存在於 `concepts/manifest.json`，建議優先關聯今日新產出的概念）
  - `titleChars`：建議附上場景標題逐字注音
  - `q1`（階梯 1）：至少 1～2 題觀察選擇題，每題 3 選項、剛好 1 個 `"correct": true`
  - `sentenceChoice`（階梯 2）：3 句選 1 句最符合圖片的完整句，剛好 1 個 `"correct": true`
  - `blocks`（階梯 3 積木排序 & 階梯 4 詞庫填空）：`who`、`where`、`what` 各含 3 個不重複詞彙與對應 `answer`（`answer` 三值必存在於各自陣列）
  - `rubric`（階梯 5 Gemini 自由說評分）：`who`、`where`、`what` 各附多組 5～6 歲幼兒口語同義關鍵詞陣列，並附清晰的 `sceneDescription`

---

## 8. 驗證、建立 PR 與安全自動上架流程

1. **務必依序執行兩支驗證腳本**，兩者皆須零錯誤才能提交：
   ```bash
   python3 scripts/validate_lessons.py
   python3 scripts/validate_content.py
   ```
   （Windows 本機亦可使用 `python -B scripts/validate_lessons.py` 與 `python -B scripts/validate_content.py`）
2. **嚴格遵守自動合併路徑白名單**：
   - `.github/workflows/auto-merge-lessons.yml` 僅允許變更檔案 **100% 位於 `lessons/`、`concepts/`、`narrative/`** 三個目錄內。
   - **切勿修改** `daily-brief.md`、`COURSE_GENERATOR.md`、`app.js`、`index.html`、`style.css`、`js/*`、`scripts/*` 或 `.github/*`，否則自動合併會基於安全原則拒絕！
3. **切分支、提交、推送與建立 PR**（分支前綴須為 `lessons/`、`concepts/` 或 `narrative/`，每日綜合內容統一使用 `lessons/YYYY-MM-DD`）：
   ```bash
   git checkout -b lessons/YYYY-MM-DD
   git add lessons/ concepts/ narrative/
   git commit -m "feat(daily): add YYYY-MM-DD lessons, concepts & narrative scene"
   git push -u origin lessons/YYYY-MM-DD
   gh pr create --base main --head lessons/YYYY-MM-DD \
     --title "feat(daily): add YYYY-MM-DD lessons, concepts & narrative" \
     --body "## 今日產出摘要\n- 繪本課：...\n- 概念小卡：...\n- 看圖說故事：...\n\n## 今日套用之 daily-brief.md 需求\n- （列出套用項目，或註明 daily-brief.md 為空、採預設排程）\n\n## 照片來源與授權\n- （列出每張新照片之來源與授權）\n\n## 驗證結果\n- \`python3 scripts/validate_lessons.py\`：通過\n- \`python3 scripts/validate_content.py\`：通過"
   ```
4. PR 建立後，`.github/workflows/auto-merge-lessons.yml` 會自動執行雙重驗證、確認三目錄路徑白名單與同源非草稿條件、自動 squash merge 回 `main` 並刪除分支，接著自動觸發 `.github/workflows/deploy-pages.yml` 更新 GitHub Pages。
5. 完成後簡短回報今日產出的 2 堂繪本課、1～2 個概念、1 組看圖說故事場景、是否套用 `daily-brief.md`、照片授權摘要、驗證結果與 PR 連結。
