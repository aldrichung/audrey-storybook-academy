# 🏰 Audrey繪本學堂（Audrey Storybook Academy）

專為 **5～6 歲小女孩（Audrey）** 設計的每日「**ㄅㄆㄇ注音 × 趣味數學**」有聲互動繪本網頁！
支援 **Antigravity Remote 每日中午 12:00 雲端自動生成雙課程**、**GitHub Pages 免費隨便連**，以及**本機自動同步＋同 Wi-Fi 平板區網連線**。

---

## ✨ 特色功能

- **雙館課程書架**：分成 **📖 ㄅㄆㄇ注音繪本館** 與 **🔢 趣味數學館**，首頁置頂「今日最新雙課程」。
- **台灣正統直式注音排版**：支援點單字發音、逐句／整頁溫柔老師朗讀、一鍵切換注音顯示。
- **跟讀錄音與回放**：支援麥克風即時音量波形、錄音連續回放，並提供家長「念得超棒 ⭐」無麥克風備案。
- **7 種兒童互動小遊戲**：注音找一找、點數、加法、減法（打叉視覺）、比多少、規律接龍、生活圖形選擇。
- **自動記錄學習進度**：使用瀏覽器 `localStorage` 累積星星與完成徽章，每天越積越多本！

---

## 📱 三種上課方式

### 1. 雲端免費網址（最推薦給平板使用，完整支援麥克風錄音）
直接用平板、手機或電腦開啟 GitHub Pages 網址：
- `https://aldrichung.github.io/audrey-storybook-academy/`

### 2. 本機電腦＋同 Wi-Fi 平板區網連線（自動同步最新課）
在本機專案目錄 `D:\gitdev\audrey-storybook-academy` 直接雙擊 **`開始上課.bat`**：
1. 自動執行 `git pull --ff-only`，把雲端剛生成的新繪本同步回本機電腦。
2. 啟動本機與區網伺服器（預設埠號 `8777`），自動開啟 Microsoft Edge。
3. 黑色視窗會印出 **Tablet Wi-Fi 網址**（例如 `http://192.168.1.xxx:8777/`），Audrey 的平板在同一個 Wi-Fi 下輸入這個網址即可上課！

*(提醒：首次開啟區網連線時，若 Windows 防火牆跳出提示，請勾選「私人網路」並允許。)*

---

## ☁️ 設定 Antigravity Remote 每日 12:00 自動生課

1. 開啟 [antigravity.google](https://antigravity.google) 並建立／開啟一個連結此 GitHub repo（`aldrichung/audrey-storybook-academy`）的 **Remote 專案**。
2. 在對話框輸入 `/automation` 建立排程：
   - **頻率**：Daily（每日）
   - **時間**：`12:00 PM`（時區 `Asia/Taipei`，即 `CRON_TZ=Asia/Taipei 0 12 * * *`）
   - **任務指令（直接複製貼上）**：
     > 先執行 `TZ=Asia/Taipei date +%u` 確認今天台北時間是星期幾（1=週一～5=週五，6=週六、7=週日）。若為週六或週日（6 或 7），請直接回覆「週末休館，今日不生成新課程」並立即結束，不要生成圖片或修改任何檔案。若為週一至週五，請完整閱讀專案根目錄的 `COURSE_GENERATOR.md`，嚴格遵守所有格式與防重複主題規範。先檢查 `lessons/manifest.json` 與今日是否已有 `lessons/YYYY-MM-DD` 開啟中 PR，接著為今日台北時間日期生成 2 堂全新、絕不重複主題與主角的 4 頁有聲繪本課（1 堂ㄅㄆㄇ注音繪本課 + 1 堂趣味數學繪本課），各生成 4 張 4:3 連貫水彩繪本插圖（共 8 張），更新 `lessons/manifest.json`，執行 `python3 scripts/validate_lessons.py` 確認零錯誤後，切至 `lessons/YYYY-MM-DD` 分支只提交 `lessons/` 檔案，推送並以 `gh pr create` 建立對 `main` 的 PR（由 GitHub Actions 自動驗證、合併並部署至 GitHub Pages）。
3. 在 **Automations** 儀表板啟用此排程，從此每週一至週五中午 12:00 就會自動長出兩本新繪本、經 GitHub Actions 驗證合併後自動上架到 GitHub Pages！

---

## 📐 系統架構與技術文件

- **[ARCHITECTURE.md](ARCHITECTURE.md)**：完整系統架構圖、端到端時序圖、AI 生課決策流程圖、GitHub Actions 安全自動合併與部署設計，以及日常維運手冊。
- **[COURSE_GENERATOR.md](COURSE_GENERATOR.md)**：每日自動生課規範、台灣注音標記規則與防重複標準。
