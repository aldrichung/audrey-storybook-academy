# PRD:數學練習模式 + 認知加強（概念小卡）+ 敘事加強（看圖說故事）

- 狀態:Draft(待使用者確認)
- 日期:2026-12-25
- 使用者:Audrey(5 歲快 6 歲,台灣大班～幼小銜接),家長(Aldrich)
- 平台:純靜態 SPA(`index.html` / `app.js` / `style.css`)+ GitHub Pages + 每日排程 Agent

## 1. 背景與目標

現有系統每日產出 1 堂注音課與 1 堂數學繪本課(每課 4 頁、4 題、含跟讀錄音)。Audrey 目前三個需求:

| 編號 | 痛點 | 目標 |
|---|---|---|
| M | 數學量太少,且不需練發音 | 獨立數學練習,一回 5 題,10 以內已熟 → 擴充到 11~20「不進位」加減 |
| Q1 | 給圖無法自己陳述,但給選項就答得很好(辨認強、提取弱) | 以「鷹架階梯」逐步撤除輔助,最終能看圖自己說出完整句 |
| Q2 | 對日常事物認知不足(夕陽、農舍、湖泊…) | 以「概念小卡 + 真實照片」建立年齡適當的生活認知詞彙 |

成功指標(家長可在進度頁觀察):
- 數學:連續 3 回正確率 ≥ 80% 自動升級難度。
- 敘事:同一張圖由階梯 1 走到階梯 5,自由說「誰/哪裡/做什麼」三要素達標。
- 認知:概念狀態 `看過 → 會配對 → 會使用` 的累積數。

## 2. 已確認決策(來自訪談)

1. 數學為「獨立練習模式」,不含繪本頁與跟讀;5 題一回。
2. 數學範圍:10 以內(已熟)→ 11~20 **不進位**加減(如 12+5、17−4;結果不跨 10 的進退位)。
3. 自由說由 **Gemini 辨識與評分**,讓 Audrey 能自己練習;家長按鈕作為備援。
4. 認知圖片以**真實照片**為主,內容以 5~6 歲該認識的事物為主,**不限自然**(場所、交通、職業、生活用品、食物、天氣、情緒等)。
5. 內容保留**每日排程 Agent** 產出,且家長可每日覆寫方向。

## 3. 範圍

### In Scope
- 首頁「模式選單」:繪本課 / 數學練習 / 認識新事物 / 看圖說故事。
- 數學練習模式(F1)。
- 概念小卡(F2)。
- 看圖說故事 5 階梯(F3)含 Gemini 評分。
- 進度儲存(localStorage)與家長進度頁。
- 資料格式、驗證腳本、每日生課規範擴充(F4)。
- 初始種子內容 30 個概念 + 10 組看圖說故事。

### Out of Scope(本期不做)
- 後端伺服器、帳號系統、跨裝置進度同步。
- 進位/退位加減、20 以上、乘除、應用題文字敘述。
- 注音課改版、繪本匯入器改版。
- 語音合成換成雲端 TTS(沿用 Web Speech zh-TW)。
- 多位小朋友的檔案切換。

## 4. 功能規格

### F1 數學練習模式
**流程**:首頁 → 數學練習 → 選難度(自動推薦,家長可手動改)→ 5 題 → 結算(星星、答對數、鼓勵語)→ 再來一回。

**難度等級**(程式即時隨機出題,不需 AI):

| 等級 | 內容 |
|---|---|
| L1 | 10 以內點數、加法、減法(複習) |
| L2 | 11~20 點數、數字順序、少了哪個數、比大小 |
| L3 | 11~20 **不進位**加法(例:12+5=17;個位相加 ≤ 9) |
| L4 | 11~20 **不退位**減法(例:17−4=13;個位足夠減) |
| L5 | 混合:加減、規律 ABAB/AABB/ABC、整點/半點時鐘 |

**題型**:重用既有 `count` / `add` / `subtract` / `compare` / `pattern` / `choice`,新增 `missing`(少了哪個數)與 `number-order`(排數字)。每題 3 選項、剛好 1 正解。

**Acceptance Criteria**
- 每回固定 5 題,題型不得 5 題皆相同(L1 以外至少 2 種題型)。
- L3 所有題目:被加數 11~19、加數 ≥ 1,且個位和 ≤ 9,和 ≤ 20;L4 所有題目:被減數 11~19,減數 ≤ 其個位數,差 ≥ 10。以 1000 次隨機產生單元測試驗證零違規。
- 選項不重複、不含負數、不超過 20(L2~L4)。
- 答錯顯示溫柔提示並可重試;重試 2 次仍錯則顯示正解並進入下一題,該題標為「錯題」。
- 完全沒有錄音/跟讀/麥克風權限請求。
- 題目可朗讀(沿用 Web Speech),但非必須。
- 錯題題型被記錄;下一回該題型權重提高(出現率至少 +1 題,5 題上限不變)。
- 連續 3 回正確率 ≥ 80% 自動建議升一級(家長可關閉自動升級)。

### F2 概念小卡(認識新事物)
**內容單位**:一張概念卡 = 一個詞(如夕陽、農舍、湖泊、郵局、消防員、斑馬線)。

**學習四步**:
1. **認識**:2~4 張**真實照片** + 兒童化一句說明 + 朗讀(例:夕陽 = 傍晚太陽慢慢下山,天空變橘紅色)。
2. **比一比**:與易混淆概念對照(湖泊 vs 海洋 vs 池塘),選出正確照片。
3. **配對 / 找一找**:詞與圖配對;在一張場景照中點出目標。
4. **用一用**:選出正確使用該詞的句子(接到 F3 的詞彙)。

**分類**(種子 30 個,示例):天空與天氣(夕陽、彩虹、閃電)、地點(湖泊、農舍、燈塔、郵局、醫院、消防局)、交通(渡輪、救護車、纜車)、職業(消防員、郵差、農夫)、生活物品與食物、情緒。

**Acceptance Criteria**
- `concepts/<id>/concept.json` 通過驗證:有 `word`、`definition`、`contrast[].note`、`useSentences[].text`,**以上所有文字欄位皆須有逐字台灣教育部標準注音 `chars`**(串接後與原文一字不差,標點 `z` 為空字串,沿用 `validate_lessons.py` 規則);介面所有說明文字顯示注音。另有 ≥ 2 張 `photos`(每張含 `file`、`credit`、`license`、`sourceUrl`)、≥ 1 個 `contrast`(對照概念 id 存在)。
- 授權僅限 CC0 / CC BY / CC BY-SA / 公有領域 / 家長自行提供;介面頁尾可顯示作者與授權。
- 四步皆可完成;狀態寫入進度(`seen` → `matched` → `used`)。
- 情緒類概念使用人物表情照片,照片下方顯示文字敘述(含注音)。- 照片 ≤ 300 KB、寬 ≤ 1200px,壓縮規則寫入驗證。
- 概念進度頁顯示每個概念的狀態,「不熟」超過 7 天自動排入複習。

### F3 看圖說故事(5 階梯)
**核心概念**:Audrey 辨識強、提取弱。同一張圖依序撤除輔助。

| 階梯 | 任務 | 判分 |
|---|---|---|
| 1 | 選擇題(顏色、數量、誰、在哪) | 自動 |
| 2 | 三句選一句最符合圖片的句子 | 自動 |
| 3 | 句子積木排序:`誰`(色塊 A)+`在哪裡`(色塊 B)+`做什麼`(色塊 C) | 自動 |
| 4 | 填空:「___在___做___」從詞庫選 | 自動 |
| 5 | 自由說:顯示提示卡(誰?在哪?做什麼?)→ 錄音 → Gemini 評分 | Gemini + 家長備援 |

**進階規則**:階梯 5 連續 2 次達標後,提示卡改為「只顯示問號」,再達標則隱藏;未達標退回階梯 4。

**Gemini 評分(階梯 5)**
- 輸入:錄音音檔 + 該圖的 `rubric`(誰、哪裡、做什麼、可接受同義詞、參考圖描述)。
- 輸出(結構化 JSON):`who` / `where` / `what` 是否說到(布林)、`fullSentence`(是否完整句)、`transcript`、給 Audrey 的一句口語鼓勵與一句提示。
- 達標:三要素中至少 2 個 + 完整句。
- 回饋語氣:正向,不顯示「錯」字;未說到的要素以提示卡閃爍提示。
- **API Key 策略**:專案為純靜態站,Key 不可寫入 repo。第一期採「家長在設定頁輸入自己的 Gemini API Key,存在該裝置 localStorage,並在 Google AI Studio 限制 HTTP referrer 為 `https://aldrichung.github.io/*` 與設定每日配額」。(見 §7 風險)
- 失敗(無 Key、離線、API 錯誤、逾時 15 秒):自動退回「家長按鈕」模式(有說到 / 需要提示),不阻塞練習。
- 音檔只用於評分;預設不上傳到 repo,僅暫存本機以供回放。

**Acceptance Criteria**
- 同一個 `scene`(圖 + 題庫)可跑完 1~5 階梯,階梯進度寫入進度。
- 階梯 1~4 零網路依賴、完全離線可玩。
- 階梯 3 色塊三色固定,錯誤順序提示「想一想:先說誰?」。
- Gemini 回傳不合法 JSON 時重試 1 次,仍失敗走家長備援。
- 評分單元測試以 mock 回應覆蓋:達標、未達標、不合法 JSON、逾時。
- 設定頁可測試 Key 並顯示結果;Key 不出現在任何 console 或 URL。

### F4 資料格式、驗證與每日排程
- 新增資料夾 `concepts/`、`narrative/`、`concepts/manifest.json`、`narrative/manifest.json`。
- 擴充 `scripts/validate_lessons.py`(或新增 `validate_content.py`,並接入兩支 workflow):驗證 JSON、圖檔存在、授權欄位、注音串接、`correct` 唯一、對照概念存在。
- `auto-merge-lessons.yml` 路徑白名單擴充為 `lessons/`、`concepts/`、`narrative/`。
- `COURSE_GENERATOR.md` 新增:每日除 2 堂課外,另產出「1~2 個新概念 + 1 組看圖說故事場景」;依 `daily-brief.md` 覆寫。
- **每日彈性**:repo 根目錄 `daily-brief.md`(家長可編輯,選填):指定今日想加強的概念、想練的數學等級、禁用主題。Agent 先讀此檔,有內容就優先採用,並於 PR 內標註。
- **照片來源**:Agent 從 Wikimedia Commons / Openverse 等可商用授權來源下載,寫入 `credit`/`license`/`sourceUrl`;找不到合適真實照片時,使用 Gemini 圖像生成的「寫實照片風」,且 `photoType: "ai-photoreal"` 並於介面標示。

## 5. 資料模型草案

```jsonc
// concepts/<id>/concept.json
{
  "id": "sunset", "word": "夕陽",
  "chars": [{"c":"夕","z":"ㄒㄧˋ"},{"c":"陽","z":"ㄧㄤˊ"}],
  "category": "sky", "definition": "傍晚太陽慢慢下山,天空變橘紅色。",
  "definitionChars": [{"c":"傍","z":"ㄅㄤˋ"}],  // 必填,整句逐字注音
  "photos": [{"file":"assets/1.jpg","caption":"海邊的夕陽","credit":"…","license":"CC BY 4.0","sourceUrl":"…","photoType":"real"}],
  "contrast": [{"id":"sunrise","note":"早上太陽升起"}],
  "useSentences": [{"text":"傍晚天空有美麗的夕陽。","correct":true}]
}
// narrative/<id>/scene.json
{
  "id":"lake-picnic","image":"assets/scene.jpg","concepts":["lake"],
  "q1":[{"prompt":"有幾個人?","options":[{"t":"三個","correct":true}]}],
  "sentenceChoice":[],
  "blocks":{"who":["小朋友","媽媽"],"where":["在湖邊","在公園"],"what":["野餐","釣魚"],"answer":{"who":"小朋友","where":"在湖邊","what":"野餐"}},
  "rubric":{"who":["小朋友","小孩"],"where":["湖邊","湖"],"what":["野餐","吃東西"]}
}
// localStorage: audrey.progress.v2
{ "math":{"level":3,"history":[],"weakTypes":{"add":2}},
  "concepts":{"sunset":{"state":"matched","lastSeen":"2026-12-25"}},
  "narrative":{"lake-picnic":{"step":4,"passes":1}},
  "settings":{"geminiKey":"(local only)","autoLevelUp":true} }
```

## 6. 里程碑與並行切分

| 里程碑 | 內容 |
|---|---|
| M0 | 首頁模式選單 + 進度儲存模組(Issue 1)— **介面契約先定,兩位 Engineer 可用 stub 並行** |
| M1 | Engineer A:數學引擎 + UI;Engineer B:資料格式/驗證 + 概念小卡 |
| M2 | Engineer B:說故事階梯 1~4 + Gemini 階梯 5;Engineer A:錯題自適應、進度頁、CI 白名單 |
| M3 | 種子內容、每日排程規範、QA 驗收 |

**介面契約(M0 先約定)**:
- `window.AudreyProgress`:`get(path)`、`set(path, value)`、`update(path, fn)`、`export()`。
- 模式註冊:`registerMode({id, title, icon, mount(container), unmount()})`。
- 檔案所有權:A 擁有 `js/math/*`、`js/progress.js`、`js/home.js`;B 擁有 `js/concepts/*`、`js/narrative/*`、`concepts/`、`narrative/`;共用 `app.js` 僅 M0 由 A 修改。

## 7. 風險與開放問題

| 風險 | 對策 |
|---|---|
| 純靜態站無法安全保管 Gemini Key | 第一期使用家長自帶 Key + referrer 限制 + 配額;第二期評估 Cloudflare Worker 代理 |
| Gemini 對 5 歲幼兒口語辨識不穩 | rubric 採關鍵詞同義寬鬆比對;一律保留家長備援;評分語氣只鼓勵 |
| 真實照片授權與品質由 Agent 自動挑選不穩定 | 必填授權欄位並驗證;PR 內附來源;找不到時才使用寫實 AI 圖並標示 |
| `app.js` 已 3300 行,雙人並行易衝突 | 新功能一律新增獨立 `js/<module>/` ES module,只在 M0 動 `app.js` |
| 錄音音檔含孩子聲音的隱私 | 只存本機,不進 repo,不長期保存 |

**待確認**:是否同意第一期「家長自帶 Gemini Key」方案?若要零設定,需另開 Worker 代理 Issue。

## 8. QA 驗收總表
- [ ] F1 隨機題單元測試 1000 次零違規;5 題一回、無麥克風請求。
- [ ] F2 四步可完成、授權標示可見、驗證腳本能擋下缺授權欄位的 JSON。
- [ ] F3 階梯 1~4 離線可玩;階梯 5 Gemini 成功/失敗/無 Key 三情境皆正確。
- [ ] 既有每日課程與 CI 不受影響(`validate_lessons.py` 零錯誤、Pages 可部署)。
- [ ] 平板(Chrome/Safari)螢幕 1024x768 版面可操作。
