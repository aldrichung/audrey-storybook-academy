# 🏰 Audrey繪本學堂 — 每日自動生課系統架構與運作指南

本文件完整記錄 **Audrey繪本學堂（Audrey Storybook Academy）** 的端到端系統架構、每日自動生成課程流程、CI/CD 安全把關與自動上架機制，以及前端資料驅動架構與日常維運手冊。

---

## 1. 系統總覽

**Audrey繪本學堂** 是一套專為 5～6 歲台灣學童（Audrey）打造的「**全自動 AI 內容生成 × 零後端靜態有聲繪本平台**」：

- **無伺服器（Zero-Backend）**：直接以 GitHub Repository 當作內容資料庫，搭配純原生 HTML/CSS/JS 前端與 GitHub Pages 免費託管，不需維護任何後端伺服器或資料庫。
- **每日全自動雙課產出**：每週一至週五中午 **12:00（台北時間 `Asia/Taipei`）**，由 Antigravity Remote Agent 自動生成 **2 堂全新、不重複主題與主角**的 4 頁有聲繪本課（1 堂ㄅㄆㄇ注音課 + 1 堂趣味數學課）與 **8 張 4:3 角色連貫水彩插圖**；週六、週日自動休館。
- **安全自動上架流水線（方案 A）**：Agent 不直接推 `main`，而是提交至 `lessons/YYYY-MM-DD` 分支並開立 PR；GitHub Actions 通過 5 道安全檢核後，自動合併回 `main`、刪除分支並部署至 GitHub Pages。
- **線上正式網址（推薦平板使用，完整支援 HTTPS 麥克風錄音）**：`https://aldrichung.github.io/audrey-storybook-academy/`

---

## 2. 高階系統架構圖

整個系統分為四大層：**排程與 AI 生成層**、**CI/CD 審核與部署層**、**Git 靜態資料層**、**終端上課層**。

```mermaid
flowchart TB
    subgraph CLOUD["1. 排程與 AI 生成層 (Antigravity Cloud)"]
        CRON["每日排程 Automations (週一至週五 12:00 台北時間)"]
        AGENT["Antigravity Remote Agent (雲端隔離 Linux VM)"]
        IMG["AI 繪本生圖引擎 (8 張 4:3 連貫水彩插圖)"]
        LOCAL_VAL["本地預檢 validate_lessons.py"]
        CRON --> AGENT
        AGENT <--> IMG
        AGENT --> LOCAL_VAL
    end

    subgraph CICD["2. CI/CD 安全把關與部署層 (GitHub Actions)"]
        PR["Pull Request (lessons/YYYY-MM-DD -> main)"]
        WF_MERGE["auto-merge-lessons.yml (驗證 + 路徑白名單 + 自動合併)"]
        WF_BUILD["deploy-pages.yml: build Job (再驗證 + 打包 Pages Artifact)"]
        WF_DEPLOY["deploy-pages.yml: deploy Job (發布至 github-pages 環境)"]
        PR --> WF_MERGE
        WF_MERGE -- "workflow_dispatch (--ref main)" --> WF_BUILD
        WF_BUILD -- "needs: build" --> WF_DEPLOY
    end

    subgraph REPO["3. Git 靜態資料層 (GitHub main 分支)"]
        MANIFEST["lessons/manifest.json (書架總索引)"]
        LESSONS["lessons/YYYY-MM-DD-*/ (lesson.json + page1~4.jpg)"]
        SPA["靜態前端 (index.html / app.js / style.css)"]
        WF_MERGE -- "squash merge + 刪分支" --> MANIFEST
        WF_MERGE -- "squash merge + 刪分支" --> LESSONS
    end

    subgraph CLIENT["4. 終端上課層 (Audrey 使用端)"]
        PAGES["GitHub Pages CDN (HTTPS 線上版 / 支援麥克風錄音)"]
        LAN["本機 Windows 伺服器 (開始上課.bat -> git pull + server.ps1:8777)"]
        TABLET["Audrey 的平板 / 電腦瀏覽器 (Web Speech + MediaRecorder + localStorage)"]
        WF_DEPLOY --> PAGES
        PAGES --> TABLET
        REPO -- "git pull --ff-only" --> LAN
        LAN -- "同 Wi-Fi 區網" --> TABLET
    end

    LOCAL_VAL -- "git push 分支 + gh pr create" --> PR
```

---

## 3. 端到端執行時序圖

每週一至週五中午 12:00 排程觸發後，從 AI 創作繪本到平板看到新課的完整時序：

```mermaid
sequenceDiagram
    autonumber
    participant Cron as Antigravity Automations
    participant Agent as Remote Agent VM
    participant ImgAI as 圖像生成模型
    participant GH as GitHub Repo / PR
    participant MergeCI as auto-merge-lessons.yml
    participant PagesCI as deploy-pages.yml
    participant Site as GitHub Pages / Audrey 平板

    Cron->>Agent: 週一～週五 12:00 (Asia/Taipei) 啟動雲端會話
    Agent->>Agent: 檢查星期幾 (TZ=Asia/Taipei date +%u)
    Agent->>GH: 讀取 COURSE_GENERATOR.md、manifest.json 與開啟中 PR
    Agent->>Agent: 規劃不重複主角、主題、注音符號與數學題型
    Agent->>ImgAI: 先生成 2 堂課的 page1.jpg (確立角色造型)
    ImgAI-->>Agent: 回傳 page1.jpg (4:3 水彩繪本)
    Agent->>ImgAI: 以 page1.jpg 為參考圖生成 page2~4.jpg (確保角色連貫)
    ImgAI-->>Agent: 回傳其餘 6 張插圖
    Agent->>Agent: 撰寫 2 份 lesson.json、更新 manifest.json
    Agent->>Agent: 執行 python3 scripts/validate_lessons.py (確認零錯誤)
    Agent->>GH: 切分支 lessons/YYYY-MM-DD，只提交 lessons/ 並開立 PR
    GH->>MergeCI: 觸發 pull_request 事件
    MergeCI->>MergeCI: 執行 validate_lessons.py + 檢查全檔案皆在 lessons/
    MergeCI->>GH: gh pr merge --squash --delete-branch
    MergeCI->>PagesCI: gh workflow run deploy-pages.yml --ref main
    PagesCI->>PagesCI: build Job: checkout main -> 再驗證 -> upload-pages-artifact
    PagesCI->>Site: deploy Job (needs: build): actions/deploy-pages@v4
    Site-->>Site: Audrey 重新開啟網頁即看到「今日最新雙課程」
```

---

## 4. AI 每日生課決策流程圖

Remote Agent 每次啟動皆嚴格依 [COURSE_GENERATOR.md](COURSE_GENERATOR.md) 執行：

```mermaid
flowchart TD
    START(["排程觸發"]) --> CHK_DAY{"TZ=Asia/Taipei date +%u 星期幾？"}
    CHK_DAY -- "6 或 7 (週末)" --> END_WKND(["回覆「週末休館」並結束"])
    CHK_DAY -- "1 ~ 5 (平日)" --> READ_SPEC["閱讀 COURSE_GENERATOR.md 與 lessons/manifest.json"]
    READ_SPEC --> CHK_IDEM{"今日是否已有雙課，或已有 lessons/YYYY-MM-DD 開啟中 PR？"}
    CHK_IDEM -- "皆已存在" --> END_DUP(["回報「今日課程已存在」並結束"])
    CHK_IDEM -- "尚缺課程" --> AUDIT["盤點過往 theme / mainCharacter / setting / focusTags"]
    AUDIT --> DESIGN["構思 2 堂全新課程 (注音 1 堂 + 數學 1 堂，兩堂主角與主題也互異)"]
    DESIGN --> GEN_IMG["生成 8 張 4:3 水彩插圖 (以 page1 作為 page2~4 角色參考圖)"]
    GEN_IMG --> WRITE_JSON["寫入 2 份 lesson.json (台灣教育部標準注音) 並更新 manifest.json"]
    WRITE_JSON --> RUN_VAL{"執行 python3 scripts/validate_lessons.py"}
    RUN_VAL -- "發現錯誤" --> FIX_JSON["依錯誤訊息修正 JSON / 注音 / 圖片路徑"]
    FIX_JSON --> RUN_VAL
    RUN_VAL -- "零錯誤通過" --> GIT_PR["git checkout -b lessons/YYYY-MM-DD -> 只提交 lessons/ -> push & gh pr create"]
    GIT_PR --> CI_AUTO["交棒 GitHub Actions 自動驗證、合併與部署"]
    CI_AUTO --> DONE(["回報今日兩堂課摘要與 PR 連結"])
```

---

## 5. CI/CD 安全把關與關鍵架構設計

### 5.1 為什麼走「分支開 PR ＋ 自動合併」而不是直接 `push main`？
- Antigravity 雲端代理（Remote Agent）的 Git 安全策略預設禁止直接寫入 `main`（回傳 `HTTP 403`）。
- 改由 `lessons/YYYY-MM-DD` 分支開 PR 後，不但完全合規、不受沙盒收緊影響，每天還會留下獨立的 PR 紀錄，萬一某天畫風不喜歡，在 GitHub 按一下 **Revert** 就能還原。

### 5.2 自動合併的 5 道安全閘門（[.github/workflows/auto-merge-lessons.yml](.github/workflows/auto-merge-lessons.yml)）

| 閘門 | 檢查條件 | 防護目的 |
| :--- | :--- | :--- |
| **1. 課程驗證** | `python3 scripts/validate_lessons.py` 零錯誤 | 攔截壞 JSON、缺圖片、注音格式錯誤、答案數量錯誤 |
| **2. 同源檢查** | `head.repo.full_name == github.repository` | 拒絕外部 Fork PR 自動合併 |
| **3. 分支命名** | `startsWith(github.head_ref, 'lessons/')` | 一般程式／設定修改 PR 仍須人工按 Merge |
| **4. 非草稿** | `!github.event.pull_request.draft` | 避免未完成草稿被合併 |
| **5. 路徑白名單** | PR 所有變更檔案**100% 位於 `lessons/*`** | 防止 AI 誤改 [app.js](app.js)、[index.html](index.html) 或驗證腳本本身 |

### 5.3 解決 GitHub Actions 兩個關鍵技術細節（[.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)）
1. **繞過 `GITHUB_TOKEN` 防遞迴限制**：GitHub 規定由 `GITHUB_TOKEN` 合併 PR 所觸發的 `push` 不會啟動下一個 workflow，也不會觸發舊版 Branch Pages。因此系統將 GitHub Pages 來源設為 **GitHub Actions**，並在自動合併後透過 `actions: write` 明確呼叫 `gh workflow run deploy-pages.yml --ref main`（`workflow_dispatch` 為官方放行的例外事件）。
2. **拆分為 `build` 與 `deploy` 兩個 Job**：避免在同一個 job 內剛上傳完 `github-pages` artifact 0.3 秒就立刻部署，造成 GitHub 索引同步延遲（`Found 0 artifact(s)`）。

---

## 6. 專案檔案結構與資料模型

### 6.1 核心檔案職責

| 檔案／目錄 | 職責 |
| :--- | :--- |
| [COURSE_GENERATOR.md](COURSE_GENERATOR.md) | Remote Agent 每日生課唯一標準規範（注音規則、防重複、7 種題型、PR 推送指令） |
| [README.md](README.md) | 使用說明、三種上課方式與 `/automation` 排程提示詞範本 |
| [.github/workflows/auto-merge-lessons.yml](.github/workflows/auto-merge-lessons.yml) | PR 驗證、`lessons/` 白名單防呆、自動 squash merge 與觸發部署 |
| [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) | `build` + `deploy` 雙階段驗證並發布至 GitHub Pages |
| [scripts/validate_lessons.py](scripts/validate_lessons.py) | 零依賴 Python 課程驗證腳本（Agent 本機與 CI 共用） |
| [scripts/validate-lessons.ps1](scripts/validate-lessons.ps1) | Windows 本機 PowerShell 版驗證腳本 |
| [lessons/manifest.json](lessons/manifest.json) | 書架總表與歷史防重複紀錄（`theme`、`mainCharacter`、`setting`、`focusTags`） |
| `lessons/<YYYY-MM-DD>-<subject>-<slug>/` | 單堂課資料夾：`lesson.json` ＋ `assets/page1.jpg`～`page4.jpg` |
| [index.html](index.html) / [app.js](app.js) / [style.css](style.css) | 純原生資料驅動單頁應用（SPA） |
| [開始上課.bat](開始上課.bat) / [server.ps1](server.ps1) | Windows 本機一鍵 `git pull` 同步與區網平板伺服器（Port `8777`） |

### 6.2 前端互動與資料流

```mermaid
flowchart LR
    M["lessons/manifest.json (書架總表)"] --> L1["lesson.json (單堂課程資料)"]
    L1 --> META["課程詮釋資料 (標題注音 titleChars / 封面 / 獎章 / 家長小結)"]
    L1 --> PAGES["pages 陣列 (固定 4 頁)"]
    PAGES --> IMG["assets/page1~4.jpg (1152x864 4:3 插圖)"]
    PAGES --> SENT["sentences (每頁 2 句 + 逐字台灣教育部注音 chars)"]
    PAGES --> GAME["game (7 種互動題型 + 3 選項剛好 1 正確)"]

    SENT --> TTS["Web Speech API (zh-TW 溫柔朗讀 + 卡拉 OK 高亮)"]
    SENT --> REC["MediaRecorder + SpeechRecognition (跟讀錄音 + 波形 + 回放)"]
    GAME --> SFX["Web Audio API 音效 + Canvas 彩帶動畫"]
    PAGES --> STORE["瀏覽器 localStorage (永久累積星星與完成徽章)"]
```

- **支援的 7 種互動小任務（`page.game.type`）**：`bopomofo`（注音找一找）、`count`（互動點數）、`add`（加法合成）、`subtract`（打叉減法）、`compare`（左右比多少）、`pattern`（ABAB/AABB/ABC 規律接龍）、`choice`（時鐘／圖形／認知選擇）。

---

## 7. 三重品質驗證規則（[scripts/validate_lessons.py](scripts/validate_lessons.py)）

在 **Agent 端**、**PR 自動合併 CI**、**Pages 部署前**都會執行同一套驗證，保證：
1. `manifest.json` 與所有 `lesson.json` 皆為合法 UTF-8 JSON。
2. 全站 `id` 與 `theme` 唯一不重複；`subject` 僅允許 `zhuyin` 或 `math`。
3. 所有 `coverImage`、`medalImage` 與 4 頁 `image` 圖片檔實際存在。
4. 每堂課固定 4 頁，`titleChars` 與每句 `chars` 串接後與文字**一字不差**。
5. 注音欄位 `z` 僅允許台灣教育部標準注音與聲調字元（`ㄅ～ㄦ`、`ˊ`、`ˇ`、`ˋ`、`˙`），標點符號必為空字串。
6. 每頁小遊戲皆為 7 種合法類型之一，且選項中**剛好只有 1 個 `"correct": true`**。

---

## 8. 日常維運與故障排除

| 情境 | 處理方式 |
| :--- | :--- |
| **某天繪本不滿意想撤回** | 到 GitHub **Pull Requests → Closed** 找到當日 PR，按 **Revert** 並合併即可自動重新部署。 |
| **出國或暫時不想每日生課** | 到 Antigravity 左側 **Automations** 將該排程切換成 **Paused** 即可。 |
| **PR 卡住沒有自動合併** | 點開 PR 的 **Checks** 查看 `Validate & Auto-Merge Daily Lessons`：常見原因為動到 `lessons/` 以外檔案、驗證失敗，或 `manifest.json` 衝突。 |
| **平板上無法開麥克風錄音** | 瀏覽器限制麥克風僅能在 **HTTPS** 或 `localhost` 使用，請讓平板連 `https://aldrichung.github.io/audrey-storybook-academy/`。 |
| **Windows 雙擊 `開始上課.bat` 無法同步** | 若無網路或本機有未提交修改，批次檔會自動略過同步並改用本機既有課程開啟，待恢復網路後重開即可。 |
