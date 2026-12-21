# 繪本匯入格式 `audrey-storybook/1`

讓你用任何 AI（Gemini、ChatGPT、Claude…）產生繪本，再用一行指令匯入 Audrey繪本學堂。

## 1. 匯入指令

```powershell
# 先預覽分段與注音（不寫檔）
python scripts/import_book.py <書本資料夾或zip> --dry-run

# 正式匯入（預設今天上架；可用 --date 指定、--force 覆蓋同名）
python scripts/import_book.py <書本資料夾或zip>

git add lessons; git commit -m "feat: 新增故事繪本"; git push
```

需要：`pip install pypinyin pillow`。匯入器會自動：驗證 → 依標點與空白切成跟讀段落 → 全文注音 → 圖片轉 JPG/縮圖 → 寫入 `lessons/` 與 `manifest.json` → 執行驗證。

## 2. 書本資料夾結構

```
my-book/
  book.json
  page1.png   (或 jpg / webp，檔名自訂，在 book.json 引用即可)
  page2.png
  ...
```

## 3. book.json

```json
{
  "format": "audrey-storybook/1",
  "subject": "story",
  "slug": "bunny-moon-boat",
  "title": "小兔子的月亮小船",
  "theme": "月亮小船",
  "mainCharacter": "小兔子",
  "characterName": "小兔",
  "characterEmoji": "🐰",
  "setting": "夜晚的湖邊",
  "description": "（選填）封面簡介",
  "tags": ["說故事", "跟讀"],
  "zhuyinOverrides": { "著": "˙ㄓㄜ" },
  "pages": [
    { "text": "夜晚的湖邊很安靜，小兔子抱著胡蘿蔔，看見水面有一艘月亮小船。", "image": "page1.png" }
  ]
}
```

| 欄位 | 必填 | 說明 |
|---|---|---|
| `format` | ✅ | 固定 `audrey-storybook/1` |
| `slug` | ✅ | 英文小寫、數字、`-`，用於資料夾名稱 |
| `title` | ✅ | 書名（會自動加注音） |
| `pages` | ✅ | 2～20 頁；每頁 `text` + `image` |
| `theme` | 建議 | 全站不可重複，預設用書名 |
| `characterName` / `mainCharacter` / `characterEmoji` / `setting` | 選填 | 顯示用 |
| `zhuyinOverrides` | 選填 | 全書指定某字的注音 |

## 4. 文字規則

- **每頁約 100 字**；字體已放大，閱讀舒適。
- **跟讀分段**：系統在 `，。！？、；：` 與「空白／換行」處自動切段，每段一張卡片、各自可聽老師念與錄音。每段建議 **16 字以內**（超過會提示）。
- 想強制多切一刀就加空白或逗號。
- **多音字**：可在字後直接加方括號標注注音，例如 `銀行[ㄏㄤˊ]` 表示「行」讀ㄏㄤˊ。匯入時若出現易錯多音字（著、行、長、得、樂、重、還、為…）會提醒你確認。
- 不要使用英文字母、阿拉伯數字（請寫成中文數字），避免注音缺漏。

## 5. 圖片規則

- 4:3 橫式最佳，同一本書角色造型一致。
- 檔案不超過約 1.5 MB；匯入時會統一轉成 JPG、寬度上限 1600。

---

## 6. 給 AI 的提示詞範本

> 請為 5～6 歲台灣小朋友創作一本繁體中文繪本《（主題）》，共 6 頁。
> 1. 每頁約 100 字，用短句、溫柔有趣，句子以逗號或句號分開，每個短句 16 字以內。
> 2. 對話請用「」。不要使用英文與阿拉伯數字。
> 3. 為每頁產生一張 4:3 水彩繪本插圖，角色造型前後一致，檔名 page1.png～page6.png。
> 4. 最後輸出一個 `book.json`，格式如下（只輸出 JSON，不要多餘說明）：
>
> （貼上第 3 節的 JSON 範例，slug 請用英文小寫與 -）
