# 🏰 Audrey繪本學堂（Audrey Storybook Academy）

專為 **5～6 歲小女孩（Audrey）** 設計的每日「**繪本課 × 數學練習 × 認識新事物 × 看圖說故事**」純靜態自主學習平台！
支援 **Antigravity Remote 每週一至週五中午 12:00 雲端自動產出新內容**、[`daily-brief.md`](daily-brief.md) 家長每日客製覆寫、**GitHub Pages 免費連線**，以及**本機自動同步＋同 Wi-Fi 平板區網連線**。

---

## ✨ 四大自主學習模式

- **📖 繪本課（雙館書架）**：每天 1 堂ㄅㄆㄇ注音繪本＋1 堂趣味數學繪本，支援台灣正統直式注音、單字點讀、跟讀錄音與 7 種互動小遊戲。
- **🧮 數學練習（L1～L5 獨立模式）**：5 題一回、免麥克風，從 10 以內複習循序進階到 **11～20 不進位加法與不退位減法**、規律與時鐘；內建錯題自適應與家長進度頁。
- **🌍 認識新事物（生活認知概念小卡）**：使用可商用授權真實照片搭配逐字注音，透過「認識 → 比一比 → 配對找一找 → 用一用」四步驟累積日常詞彙（天空、地點、交通、職業、生活物品與情緒）。
- **🖼️ 看圖說故事（5 階梯表達鷹架）**：同一場景依序撤除輔助（選擇題 → 三句選一句 → 三色句子積木 → 詞庫填空，100% 離線可玩）；完成階梯 4 解鎖**階梯 5 自由說**（本機錄音回放 + 選用 Gemini API 評分 + 提示卡漸進撤除 + 家長備援按鈕）。
- **💾 統一進度儲存**：透過瀏覽器 `localStorage`（`audrey.progress.v2`）安全保存各模式進度並自動遷移舊版星星徽章；Gemini API Key 僅存本機裝置，匯出進度預設自動排除。

---

## 📱 兩種上課方式

### 1. 雲端免費網址（最推薦給平板使用，完整支援 HTTPS 麥克風錄音）
直接用平板、手機或電腦開啟 GitHub Pages 網址：
- `https://aldrichung.github.io/audrey-storybook-academy/`

### 2. 本機電腦＋同 Wi-Fi 平板區網連線（自動同步最新內容）
在本機專案目錄 `D:\gitdev\audrey-storybook-academy` 直接雙擊 **`開始上課.bat`**：
1. 自動執行 `git pull --ff-only`，把雲端剛生成的新繪本、概念與故事場景同步回本機電腦。
2. 啟動本機與區網伺服器（預設埠號 `8777`），自動開啟 Microsoft Edge。
3. 黑色視窗會印出 **Tablet Wi-Fi 網址**（例如 `http://192.168.1.xxx:8777/`），Audrey 的平板在同一個 Wi-Fi 下輸入這個網址即可上課！

*(提醒：首次開啟區網連線時，若 Windows 防火牆跳出提示，請勾選「私人網路」並允許。)*

---

## 📋 每日客製化方向（`daily-brief.md`）

若家長想指定明天想加強的生活概念（例如剛去過海邊想認識「燈塔」「渡輪」）、想練的數學等級（例如 L3 不進位加法）或禁用主題：
- 直接編輯根目錄的 **[daily-brief.md](daily-brief.md)** 並提交到 `main` 即可。
- 平日中午 12:00 排程會先讀取此檔、優先採用並於 PR 內文標註。
- 若欄位保持空白（預設狀態），排程行為與原本完全一致，無須任何額外操作。

---

## ☁️ 設定 Antigravity Remote 每日 12:00 自動產出排程

1. 開啟 [antigravity.google](https://antigravity.google) 並建立／開啟連結此 GitHub repo（`aldrichung/audrey-storybook-academy`）的 **Remote 專案**。
2. 在對話框輸入 `/automation` 建立排程：
   - **頻率**：Daily（每日）
   - **時間**：`12:00 PM`（時區 `Asia/Taipei`，即 `CRON_TZ=Asia/Taipei 0 12 * * *`）
   - **任務指令（新版，直接複製貼上）**：
     > 先執行 `TZ=Asia/Taipei date +%u` 確認今天台北時間是星期幾（1=週一～5=週五，6=週六、7=週日）。若為週六或週日（6 或 7），請直接回覆「週末休館，今日不生成新內容」並立即結束，不要生成圖片或修改任何檔案。若為週一至週五，請完整閱讀專案根目錄的 `COURSE_GENERATOR.md` 與 `daily-brief.md`（若 `daily-brief.md` 有今日有效需求即優先採用並於 PR 內文標註；若為空則照預設輪替，且切勿修改 `daily-brief.md`）。接著檢查 `lessons/manifest.json`、`concepts/manifest.json`、`narrative/manifest.json` 與今日是否已有開啟中 PR；依規範為今日台北時間日期產出：(1) 2 堂全新不重複主題與主角的 4 頁有聲繪本課（1 堂注音 + 1 堂數學，共 8 張 4:3 連貫水彩插圖）、(2) 1～2 個全新生活概念小卡（優先從 Wikimedia Commons / Openverse 下載 CC0 / CC BY / CC BY-SA / 公有領域真實照片，壓縮至 ≤300KB 且寬 ≤1200px 並填寫 `credit`/`license`/`sourceUrl`，附完整台灣教育部逐字注音；找不到合適真照才用寫實 AI 圖並標 `photoType: "ai-photoreal"`）、(3) 1 組全新看圖說故事場景（關聯已存在概念，含階梯 1～4 題庫與階梯 5 `rubric`）。更新三份 `manifest.json` 後，務必依序執行 `python3 scripts/validate_lessons.py` 與 `python3 scripts/validate_content.py` 確認皆零錯誤，切至 `lessons/YYYY-MM-DD` 分支只提交 `lessons/`、`concepts/`、`narrative/` 檔案（不改其他檔案以符合自動合併白名單），推送並以 `gh pr create` 建立對 `main` 的 PR（由 GitHub Actions 自動驗證、合併並部署至 GitHub Pages）。
3. 在 **Automations** 儀表板啟用此排程，從此每週一至週五中午 12:00 就會自動產出新繪本、新概念與新看圖說故事場景，經 CI 雙驗證後自動上架！

---

## 📐 系統架構與技術文件

- **[ARCHITECTURE.md](ARCHITECTURE.md)**：完整系統架構圖、端到端時序圖、每日決策流程圖、GitHub Actions 雙驗證自動合併與部署設計，以及維運手冊。
- **[COURSE_GENERATOR.md](COURSE_GENERATOR.md)**：每日自動生課、概念小卡、看圖說故事場景、真實照片來源授權與 `daily-brief.md` 覆寫規範。
- **[daily-brief.md](daily-brief.md)**：家長每日選填需求表範本。
- **[docs/design/content-format.md](docs/design/content-format.md)**：`concepts/` 與 `narrative/` 資料格式與驗證規格。
- **[docs/design/module-contract.md](docs/design/module-contract.md)**：前端跨模組介面契約與進度儲存規範。
