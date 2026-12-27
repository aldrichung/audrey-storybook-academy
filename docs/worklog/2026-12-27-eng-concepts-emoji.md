# Worklog｜2026-12-27｜Engineer（修正概念小卡 Emoji 截斷）

- **分支**：`fix/concepts-zhuyin-emoji`
- **狀態**：已完成修正與自測，開立 PR 待審查

## 做了什麼
- 修正 `js/concepts/zhuyin.js` 的 `textToChars()`：改用 `Intl.Segmenter("zh-Hant", { granularity: "grapheme" })`（搭配 `String.fromCodePoint(str.codePointAt(i))` fallback）取代原本的 `str[i]` 單格切字，完整保留單碼點 Emoji（如 `🎉`）與複合 Emoji（如 `❤️`、`👨‍👩‍👧`），同時保留 `PHRASE_OVERRIDES` 詞彙比對。
- 於 `tests/test_concepts_e2e.html` 補上 Emoji、複合字元、零孤立代理對及 Emoji 後接 `PHRASE_OVERRIDES` 的單元測試。

## 驗證結果
- `python scripts/validate_lessons.py`（22 lessons）：0 錯誤
- `python scripts/validate_content.py`（46 concepts + 10 scenes）：0 錯誤
- `python tests/test_concepts_e2e.py`：7/7 PASS

## 遺留／技術債
- 無
