# Audrey繪本學堂 — 每日自動生課規範（Antigravity Remote 專用）

本文件是給 **Antigravity Remote 雲端排程 Agent** 每天中午 12:00（台北時間 `Asia/Taipei`）自動生成新課程時的唯一標準作業指南。請嚴格遵守每一個步驟與格式檢查，確保生成的課程可以直接在「Audrey繪本學堂」網頁上完美運作。

---

## 1. 學習對象與每日產出目標

- **學習對象**：Audrey（5 歲快 6 歲的小女孩，大班～幼小銜接階段，台灣繁體中文與台灣教育部標準注音）。
- **每日產出**：每天生成 **2 堂全新、不重複的 4 頁彩色有聲繪本課**：
  1. **1 堂ㄅㄆㄇ注音繪本課**（`subject: "zhuyin"`）
  2. **1 堂趣味數學繪本課**（`subject: "math"`）
- **冪等性（防重複執行）**：
  - 先取得今天台北時間日期：`YYYY-MM-DD`（`TZ=Asia/Taipei date +%Y-%m-%d`）。
  - 檢查 `lessons/manifest.json`（以及 `gh pr list --state open --head lessons/YYYY-MM-DD`）：
    - 若今天已經同時存在 `zhuyin` 與 `math` 兩堂課，或今日分支 `lessons/YYYY-MM-DD` 已有開啟中的 PR，請回報「今日課程已存在」並直接結束，不要重複建立。
    - 若今天只缺其中一堂，只補齊缺少的那一堂。

---

## 2. 防重複主題與多元題材規範（最高原則）

開始構思前，**必須先完整讀取 `lessons/manifest.json`**，列出所有過去用過的：
- `theme`（主題）
- `mainCharacter`（主角名稱與動物／角色種類）
- `setting`（場景）
- `focusTags`（已練過的注音符號與數學主題）

### 嚴格禁止重複：
1. **主角不重複**：過去 30 堂課出現過的主角動物與名字不得重複（例如已經用過「小貓咪波波」、「小兔子蜜蜜」，之後就換小刺蝟、小海獺、小柴犬、小貓頭鷹、小無尾熊、小企鵝、小紅鶴、小水豚、小獨角獸、小蝴蝶精靈、小浣熊、小狐狸、小綿羊、小海豚、小長頸鹿等）。
2. **主題與場景不重複**：每一堂課必須是全新世界觀與生活情境。可從以下靈感庫輪流取材並持續發想新主題：
   - 彩虹烘焙坊、海底水族館探險、星空露營夜、森林蒸氣小火車、蝴蝶秘密花園、熱氣球環遊天空、雪地企鵝溜冰場、太空星星郵差、圖書館貓頭鷹值日生、夏日水果刨冰店、海邊撿貝殼尋寶、花店小幫手、雨天彩虹傘遊行、音樂會大合奏、玩具醫院小醫生、農場採橘子、魔法茶會、恐龍溫室花園、雲朵棉花糖工坊、月亮上的小船、動物園早餐時間、夜市撈金魚、溫泉水豚度假村、秋季楓葉手作課、小小建築師蓋樹屋、消防車出任務、郵輪海洋派對、馬戲團雜耍秀、蜜蜂採蜜地圖、螢火蟲夏夜散步。
3. **同一天的兩堂課（注音 vs 數學）也必須完全不同主題與主角！**

---

## 3. 教學內容設計標準（台灣 5～6 歲）

### A. ㄅㄆㄇ注音繪本課（`subject: "zhuyin"`）
- **循序涵蓋 37 個注音符號與拼音**：
  - 聲母（21）：ㄅ ㄆ ㄇ ㄈ ㄉ ㄊ ㄋ ㄌ ㄍ ㄎ ㄏ ㄐ ㄑ ㄒ ㄓ ㄔ ㄕ ㄖ ㄗ ㄘ ㄙ
  - 介音與韻母（16）：ㄧ ㄨ ㄩ ㄚ ㄛ ㄜ ㄝ ㄞ ㄟ ㄠ ㄡ ㄢ ㄣ ㄤ ㄥ ㄦ
  - 聲調辨識（一聲、二聲ˊ、三聲ˇ、四聲ˋ、輕聲˙）與生活詞彙拼讀。
- 檢視過去 10 堂 `zhuyin` 課程的 `focusTags`，**挑選尚未練過或最久沒練的 2～3 個注音符號**作為本課主角字音！
- 每堂課 4 頁，每頁 2 句溫柔可愛的生活短句（每句約 6～14 字），**4 個小任務應以 `bopomofo` / `choice` 為主**（至少 3 關是注音找聲母、找韻母、找聲調或找相同開頭音的詞，可穿插 1 關輕鬆點數或觀察題）。

### B. 趣味數學繪本課（`subject: "math"`）
- 適合 5～6 歲（大班～幼小銜接）的多元數感與邏輯能力，檢視過去 10 堂 `math` 課程的 `focusTags`，**輪流涵蓋不同面向**：
  - 10 以內與 20 以內點數（`count`）
  - 10 以內進階加法與 15 以內合成（`add`）
  - 10 以內生活減法（`subtract`）
  - 數量比多／比少／一樣多（`compare`）
  - 顏色、圖形或物品規律接龍 ABAB / AABB / ABC（`pattern`）
  - 圖形辨識、分類配對、整點／半點時鐘概念、空間位置（`choice`）
- 每堂課 4 頁，每頁一樣配有完整注音短句（幫助 Audrey 同時練習閱讀）＋ **4 關不同題型的趣味數學小任務**（不要 4 頁都是同一種題型）。

---

## 4. 檔案結構與 JSON 格式規範

為每堂課建立資料夾：`lessons/<YYYY-MM-DD>-<subject>-<english-slug>/`
例如：
- `lessons/2026-12-18-zhuyin-otter-bakery/`
- `lessons/2026-12-18-math-owl-train/`

資料夾內包含：
- `lesson.json`
- `assets/page1.jpg`
- `assets/page2.jpg`
- `assets/page3.jpg`
- `assets/page4.jpg`

### 台灣注音標記規則（`chars` 陣列）
- `sentence.chars` 串接起來的 `c` 必須**與 `sentence.text` 完全一模一樣**（不可多字、不可少字、不可改標點）。
- 標點符號（`，`、`。`、`！`、`？`、`、`、`「`、`」`）的 `"z"` 必須是空字串 `""`。
- 每個國字的 `"z"` 採用**台灣教育部標準注音**：
  - 一聲（陰平）：無聲調記號，例如 `"ㄇㄠ"`、`"ㄎㄞ"`
  - 二聲（陽平）：結尾加 `ˊ`，例如 `"ㄏㄨㄥˊ"`
  - 三聲（上聲）：結尾加 `ˇ`，例如 `"ㄒㄧㄠˇ"`
  - 四聲（去聲）：結尾加 `ˋ`，例如 `"ㄉㄧˋ"`
  - 輕聲：開頭加 `˙`，例如 `"˙ㄉㄜ"`、`"˙ㄌㄜ"`、`"˙ㄗ"`
  - 常見台灣讀音注意：「和」作連接詞念 `"ㄏㄢˋ"`、「企」念 `"ㄑㄧˋ"`、「微」念 `"ㄨㄟˊ"`、「期」念 `"ㄑㄧˊ"`。

### 支援的 7 種互動小任務（`page.game`）
每頁 `game` 都必備：`type`, `badge`, `prompt`, `speakPrompt`, `options`（3 個選項，**剛好 1 個 `"correct": true`**，正確項帶 `"praise"`，錯誤項帶溫柔鼓勵的 `"hint"`）。

1. **`bopomofo`**（注音找一找）：可選 `visualItems: ["🐱", "ㄇ"]`
2. **`count`**（點數）：`groups: [{ "emoji": "🌸", "count": 6 }]`（`count` 介於 1～20）
3. **`add`**（加法）：`groups: [{ "emoji": "🥧", "count": 4 }, { "emoji": "🥧", "count": 3 }]`
4. **`subtract`**（減法）：`totalEmoji: "🍑"`, `totalCount: 8`, `takeAwayCount: 2`（`totalCount > takeAwayCount >= 1`）
5. **`compare`**（比多少）：`compareGroups: [{ "label": "左邊盤子", "emoji": "🍓", "count": 5 }, { "label": "右邊盤子", "emoji": "🍓", "count": 3 }]`
6. **`pattern`**（規律接龍）：`sequence: ["🩷", "💛", "🩷", "💛", "?"]`
7. **`choice`**（圖形／時鐘／認知選擇）：可選 `visualItems: ["🕒"]`

### 繪本插圖生成規範（4 張／課，共 8 張／天）
- 使用 `image-generator` 為每堂課生成 4 張 4:3 橫式彩色兒童繪本插圖，存入該課 `assets/page1.jpg` ～ `page4.jpg`（若生圖輸出為 `.png`，請轉存或直接於 `lesson.json` 與 `manifest.json` 對應正確副檔名，建議統一 `.jpg` 減小容量）。
- 風格要求：`warm pastel watercolor and gouache children's picture book illustration, soft warm lighting, rounded friendly character design, tailored for a 5-year-old girl, NO text, NO letters, NO numbers, NO watermarks`。
- **角色連貫性**：同一堂課的 4 張圖必須描述完全一致的主角外型與服裝配色。

---

## 5. 更新 `lessons/manifest.json`、驗證、推送與自動上架

1. 將兩堂新課的摘要物件加入 `lessons/manifest.json` 的 `lessons` 陣列，並更新頂層 `updatedAt` 為台北時間 ISO-8601 字串（例如 `"2026-12-18T12:00:00+08:00"`）。
2. **務必執行驗證腳本**，確認零錯誤才能提交：
   ```bash
   python3 scripts/validate_lessons.py
   ```
   （在 Windows 本機可執行 `powershell -ExecutionPolicy Bypass -File scripts/validate-lessons.ps1`）
3. **建立 `lessons/YYYY-MM-DD` 分支、只提交 `lessons/` 檔案並建立 PR**（切勿修改 `lessons/` 以外的檔案，以符合自動合併白名單）：
   ```bash
   git checkout -b lessons/YYYY-MM-DD
   git add lessons/
   git commit -m "feat(lessons): add YYYY-MM-DD zhuyin & math lessons"
   git push -u origin lessons/YYYY-MM-DD
   gh pr create --base main --head lessons/YYYY-MM-DD \
     --title "feat(lessons): add YYYY-MM-DD zhuyin & math lessons" \
     --body "新增 YYYY-MM-DD ㄅㄆㄇ注音課與趣味數學課，已通過 validate_lessons.py 驗證。"
   ```
   - PR 建立後，GitHub Actions（`.github/workflows/auto-merge-lessons.yml`）會自動檢查只變動 `lessons/` 且 `validate_lessons.py` 零錯誤，隨即自動 squash merge 至 `main`、刪除分支，並自動觸發 `.github/workflows/deploy-pages.yml` 更新 GitHub Pages。
4. 完成後簡短回報今天生成的兩堂課名稱、主題、練習重點、驗證結果與 PR 連結。
