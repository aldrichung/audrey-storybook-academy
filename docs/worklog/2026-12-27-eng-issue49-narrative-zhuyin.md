# Worklog｜2026-12-27｜Engineer（Issue #49 看圖說故事加入右側直排注音）

- **關聯**：Issue #49｜分支 `feat/49-narrative-zhuyin`
- **狀態**：已完成實作、全量測試與 1024×768 截圖確認，開立 PR 待合併

## 做了什麼
- 擴充共用注音字典 `js/concepts/zhuyin.js`（補齊看圖說故事全部 10 個場景與兒童介面 367 個字音＋常見詞彙 `PHRASE_OVERRIDES`）。
- 在 `js/narrative/index.js` 重用 `renderZhuyinText`（底層共用 `js/zhuyin.js` `buildZhuyinEl()` 與 `style.css` `.zy-*`），優先套用 `scene.titleChars`，並於場景清單與步驟 1～5 透過 `applyZhuyinTree()` 自動將兒童可見中文轉為右側直排注音（略過家長 API Key 設定頁與圖片來源註記）。
- 在 `js/narrative/narrative.css` 補齊 `.narrative-root .zy-*` 等比縮放與深色按鈕注音對比色，並升版 `index.html` 與 `narrative.css` 的 `?v=20261227-1` 清除快取。
- 於 `tests/test_narrative_e2e.html` 新增右側注音幾何位置與 `toggleZhuyinBtn`（`body.hide-zhuyin`）切換斷言。

## 驗證結果
- `validate_lessons.py`（22 lessons）、`validate_content.py`（46 concepts + 10 scenes）：0 錯誤
- `test_narrative_e2e.py`（7/7）、`test_narrative_step5_e2e.py`（7/7）、`test_concepts_e2e.py`（7/7）：21/21 PASS，1024×768 無破版

## 遺留／技術債
- 無
