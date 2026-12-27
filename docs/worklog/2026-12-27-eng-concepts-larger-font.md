# Worklog｜2026-12-27｜Engineer（調大「認識新事物」字體與注音比例）

- **分支**：`feat/concepts-larger-font`
- **狀態**：已完成調整與 1024×768 驗證，開立 PR 待確認合併

## 做了什麼
- 調大 `js/concepts/concepts.css` 整體閱讀字級約 15%～22%（含標題、步驟說明、詞彙大字 `2.65rem`、定義框 `1.56rem`、照片敘述 `1.32rem`、例句選項 `1.46rem`、回饋與按鈕），並將主畫面注音下限由 `0.38em / 0.56rem` 提升至 `0.42em / 0.68rem`（聲調 `0.46em / 0.72rem`）。
- 維持頂部步驟導覽列（`.cp-player-bar`）單行緊湊寬度，避免 1024×768 折行壓縮主圖空間；不更動 `style.css` 與繪本課外觀。

## 驗證結果
- `python scripts/validate_lessons.py`（22 lessons）：0 錯誤
- `python scripts/validate_content.py`（46 concepts + 10 scenes）：0 錯誤
- `python tests/test_concepts_e2e.py`：7/7 PASS（1024×768 無水平溢位、按鈕 ≥ 48px、右側注音幾何位置正確）

## 遺留／技術債
- 無
