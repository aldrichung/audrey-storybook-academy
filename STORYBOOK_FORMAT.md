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
| `pages` | ✅ | 頁數不限（至少 1 頁）；每頁 `text` + `image` |
| `theme` | 建議 | 全站不可重複，預設用書名 |
| `characterName` / `mainCharacter` / `characterEmoji` / `setting` | 選填 | 顯示用 |
| `zhuyinOverrides` | 選填 | 全書指定某字的注音 |

## 4. 文字規則

- **每頁約 100 字**；字體大小與其他課程相同，不特別放大。頁數不限。
- **跟讀分段**：系統在 `，。！？、；：` 與「空白／換行」處自動切段，每段一張卡片、各自可聽老師念與錄音。每段建議 **16 字以內**（超過會提示）。
- 想強制多切一刀就加空白或逗號。
- **多音字**：可在字後直接加方括號標注注音，例如 `銀行[ㄏㄤˊ]` 表示「行」讀ㄏㄤˊ。匯入時若出現易錯多音字（著、行、長、得、樂、重、還、為…）會提醒你確認。
- 不要使用英文字母、阿拉伯數字（請寫成中文數字），避免注音缺漏。

## 5. 圖片規則

- 4:3 橫式最佳，同一本書角色造型一致。
- 檔案不超過約 1.5 MB；匯入時會統一轉成 JPG、寬度上限 1600。

---

## 6. 給 AI 的提示詞範本（獨立完整，只要貼這一段給 AI 即可）

````text
請為 5～6 歲台灣小朋友創作一本繁體中文繪本，主題是「（在這裡填主題）」，頁數（在這裡填，例如 6）頁。

【文字規則】
1. 每頁約 100 字，用短句、溫柔有趣的語氣。
2. 句子用「，」「。」「！」「？」分開；對話用「」。
3. 不要使用英文字母與阿拉伯數字（數字請寫成中文）。

【圖片規則】
為每一頁各畫一張 4:3 橫式水彩繪本插圖，圖中不要有文字，同一本書的角色造型前後一致。
檔名依序為 page1.png、page2.png、page3.png…

【輸出格式】
最後只輸出一份 book.json（純 JSON，不要多餘說明），格式如下，pages 依頁數增減：

{
  "format": "audrey-storybook/1",
  "subject": "story",
  "slug": "英文小寫與連字號，例如 bunny-moon-boat",
  "title": "書名",
  "theme": "主題（不可與其他書重複）",
  "mainCharacter": "主角全名，例如 小兔子小白",
  "characterName": "主角短名，例如 小白",
  "characterEmoji": "一個代表主角的 emoji",
  "setting": "故事場景",
  "description": "一句話封面簡介",
  "tags": ["說故事", "跟讀"],
  "pages": [
    { "text": "第 1 頁文字", "image": "page1.png" },
    { "text": "第 2 頁文字", "image": "page2.png" }
  ]
}
````

拿到 `book.json` 與圖片後，放在同一個資料夾，再依第 1 節指令匯入。