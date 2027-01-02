# 🏰 Audrey繪本學堂 — 系統架構與每日自動生課運作指南

本文件完整記錄 **Audrey繪本學堂（Audrey Storybook Academy）** 的端到端系統架構、四大自主學習模式（繪本課／數學練習／認識新事物／看圖說故事）、每日自動內容生成流程（含 `daily-brief.md` 家長覆寫）、CI/CD 安全把關與自動上架機制，以及日常維運手冊。

---

## 1. 系統總覽

**Audrey繪本學堂** 是一套專為 5～6 歲台灣學童（Audrey）打造的「**全自動 AI 內容生成 × 零後端靜態多模式學習平台**」：

- **無伺服器（Zero-Backend）**：直接以 GitHub Repository 作為內容資料庫（`lessons/`、`concepts/`、`narrative/`），搭配純原生 HTML/CSS/ES Modules 前端與 GitHub Pages 免費託管，無需維護後端伺服器。
- **四大自主學習模式**：
  1. **📖 繪本課**：每日雙課（注音＋數學）4 頁有聲繪本、台灣直式注音、跟讀錄音與 7 種互動小遊戲；注音繪本課採「**先自己念過一遍，再聽老師念**」（保留單字點讀求助，完成錄音或家長給星即解鎖）。
  2. **🧮 數學練習**：純前端即時隨機出題（5 題一回、零麥克風請求、**L1～L7** 涵蓋 L2 十的魔法與 L5 跨十進位、十格魔法盒 4 種互動教具 `pack-ten`／`ten-plus`／`make-ten`／`bridge-ten`、L3/L4 封箱 `10` 視覺升級、錯題權重自適應、舊 L1～L5 進度無損相容與連續 3 回 ≥80% 自動建議升級）。
  3. **🌍 認識新事物（概念小卡）**：以真實照片（CC0 / CC BY / CC BY-SA / 公有領域）搭配逐字注音，透過「認識 → 比一比 → 配對找一找 → 用一用」四步驟建立生活認知詞彙。
  4. **🖼️ 看圖說故事（5 階梯鷹架）**：同一場景依序撤除輔助（階梯 1 選擇題 → 階梯 2 選句 → 階梯 3 三色句子積木 → 階梯 4 詞庫填空，100% 離線可玩；階梯 5 自由說結合本機錄音、最新 Gemini Interactions API 結構化評分、提示卡漸進撤除與家長備援按鈕）。
- **每日全自動內容產出＋家長彈性覆寫**：每週一至週五中午 **12:00（台北時間 `Asia/Taipei`）**，Antigravity Remote Agent 先讀取根目錄 [`daily-brief.md`](daily-brief.md)（若家長留空則照預設輪替），自動產出 **2 堂繪本課 + 1～2 個新概念小卡 + 1 組看圖說故事場景**；週六、週日自動休館。
- **安全自動上架流水線**：Agent 不直接推 `main`，而是提交至 `lessons/YYYY-MM-DD` 分支並開立 PR；GitHub Actions 通過 5 道安全檢核（含雙驗證與 `lessons/`、`concepts/`、`narrative/` 三目錄路徑白名單）後，自動合併回 `main`、刪除分支並部署至 GitHub Pages。
- **線上正式網址（推薦平板使用，完整支援 HTTPS 麥克風錄音）**：`https://aldrichung.github.io/audrey-storybook-academy/`

---

## 2. 高階系統架構圖

整個系統分為四大層：**排程與 AI 生成層**、**CI/CD 審核與部署層**、**Git 靜態資料層**、**終端上課層**。

```mermaid
flowchart TB
    subgraph CLOUD["1. 排程與 AI 生成層 (Antigravity Cloud)"]
        CRON["每日排程 Automations (週一至週五 12:00 台北時間)"]
        BRIEF["daily-brief.md (家長每日覆寫，選填)"]
        AGENT["Antigravity Remote Agent (雲端隔離 Linux VM)"]
        MEDIA["繪本水彩生圖 + Wikimedia/Openverse 真實照片抓取壓縮"]
        LOCAL_VAL["本地預檢 validate_lessons.py + validate_content.py"]
        CRON --> AGENT
        BRIEF --> AGENT
        AGENT <--> MEDIA
        AGENT --> LOCAL_VAL
    end

    subgraph CICD["2. CI/CD 安全把關與部署層 (GitHub Actions)"]
        PR["Pull Request (lessons/YYYY-MM-DD -> main)"]
        WF_MERGE["auto-merge-lessons.yml (雙驗證 + 三目錄白名單 + 自動合併)"]
        WF_BUILD["deploy-pages.yml: build Job (再驗證 + 打包 Pages Artifact)"]
        WF_DEPLOY["deploy-pages.yml: deploy Job (發布至 github-pages 環境)"]
        PR --> WF_MERGE
        WF_MERGE -- "workflow_dispatch (--ref main)" --> WF_BUILD
        WF_BUILD -- "needs: build" --> WF_DEPLOY
    end

    subgraph REPO["3. Git 靜態資料層 (GitHub main 分支)"]
        LESSONS["lessons/ (manifest.json + 每日雙課)"]
        CONCEPTS["concepts/ (manifest.json + 概念小卡與合規真實照片)"]
        NARRATIVE["narrative/ (manifest.json + 看圖說故事場景與 rubric)"]
        SPA["靜態前端 (index.html / app.js / js/progress.js / js/home.js / js/math / js/concepts / js/narrative)"]
        WF_MERGE -- "squash merge + 刪分支" --> LESSONS
        WF_MERGE -- "squash merge + 刪分支" --> CONCEPTS
        WF_MERGE -- "squash merge + 刪分支" --> NARRATIVE
    end

    subgraph CLIENT["4. 終端上課層 (Audrey 使用端)"]
        PAGES["GitHub Pages CDN (HTTPS 線上版 / 支援麥克風錄音)"]
        LAN["本機 Windows 伺服器 (開始上課.bat -> git pull + server.ps1:8777)"]
        TABLET["Audrey 的平板 / 電腦瀏覽器 (Web Speech + MediaRecorder + audrey.progress.v2)"]
        GEMINI["Gemini Interactions API (僅階梯 5 選用，家長本機 Key + x-goog-api-key)"]
        WF_DEPLOY --> PAGES
        PAGES --> TABLET
        REPO -- "git pull --ff-only" --> LAN
        LAN -- "同 Wi-Fi 區網" --> TABLET
        TABLET -. "選用 / 失敗退回家長備援" .-> GEMINI
    end

    LOCAL_VAL -- "git push 分支 + gh pr create" --> PR
```

---

## 3. 端到端執行時序圖

每週一至週五中午 12:00 排程觸發後，從讀取 `daily-brief.md` 到平板上看到新課、新概念與新故事場景的完整時序：

```mermaid
sequenceDiagram
    autonumber
    participant Cron as Antigravity Automations
    participant Agent as Remote Agent VM
    participant Media as 生圖模型 / Wikimedia & Openverse
    participant GH as GitHub Repo / PR
    participant MergeCI as auto-merge-lessons.yml
    participant PagesCI as deploy-pages.yml
    participant Site as GitHub Pages / Audrey 平板

    Cron->>Agent: 週一～週五 12:00 (Asia/Taipei) 啟動雲端會話
    Agent->>Agent: 檢查星期幾 (TZ=Asia/Taipei date +%u)
    Agent->>GH: 讀取 COURSE_GENERATOR.md、daily-brief.md、三份 manifest.json 與開啟中 PR
    Agent->>Agent: 依 daily-brief.md（若有填）與防重複紀錄規劃 2 堂課 + 1~2 概念 + 1 場景
    Agent->>Media: 生成 8 張連貫水彩插圖 + 下載並壓縮合規 CC 真實照片 (<=300KB, <=1200px)
    Media-->>Agent: 回傳插圖與照片（附 credit / license / sourceUrl）
    Agent->>Agent: 寫入 lesson.json / concept.json / scene.json（逐字注音）並更新三份 manifest.json
    Agent->>Agent: 執行 validate_lessons.py 與 validate_content.py（確認皆零錯誤）
    Agent->>GH: 切分支 lessons/YYYY-MM-DD，只提交 lessons/ concepts/ narrative/ 並開立 PR
    GH->>MergeCI: 觸發 pull_request 事件
    MergeCI->>MergeCI: 執行雙驗證 + 檢查全檔案皆在 lessons/ concepts/ narrative/
    MergeCI->>GH: gh pr merge --squash --delete-branch
    MergeCI->>PagesCI: gh workflow run deploy-pages.yml --ref main
    PagesCI->>PagesCI: build Job: checkout main -> 雙驗證 -> upload-pages-artifact
    PagesCI->>Site: deploy Job (needs: build): actions/deploy-pages@v4
    Site-->>Site: Audrey 重新開啟網頁即看到今日新繪本、新概念小卡與新看圖說故事場景
```

---

## 4. AI 每日內容生成決策流程圖

Remote Agent 每次啟動皆嚴格依 [COURSE_GENERATOR.md](COURSE_GENERATOR.md) 執行：

```mermaid
flowchart TD
    START(["排程觸發"]) --> CHK_DAY{"TZ=Asia/Taipei date +%u 星期幾？"}
    CHK_DAY -- "6 或 7 (週末)" --> END_WKND(["回覆「週末休館」並結束"])
    CHK_DAY -- "1 ~ 5 (平日)" --> READ_SPEC["閱讀 COURSE_GENERATOR.md、daily-brief.md 與三份 manifest.json"]
    READ_SPEC --> CHK_IDEM{"今日內容是否皆已存在，或已有開啟中每日 PR？"}
    CHK_IDEM -- "皆已存在" --> END_DUP(["回報「今日內容已存在」並結束"])
    CHK_IDEM -- "尚缺內容" --> CHK_BRIEF{"daily-brief.md 是否有今日有效需求？"}
    CHK_BRIEF -- "有填寫" --> PLAN_CUSTOM["優先採用指定概念 / 數學等級 / 禁用主題，其餘補齊預設輪替"]
    CHK_BRIEF -- "留空或非今日" --> PLAN_DEF["完全依預設輪替與防重複規則規劃"]
    PLAN_CUSTOM --> PRODUCE["產出：2 堂繪本課 + 1~2 概念小卡（合規真照）+ 1 看圖說故事場景"]
    PLAN_DEF --> PRODUCE
    PRODUCE --> RUN_VAL{"執行 validate_lessons.py 與 validate_content.py"}
    RUN_VAL -- "發現錯誤" --> FIX_JSON["依錯誤訊息修正 JSON / 注音 / 圖片壓縮 / 授權欄位"]
    FIX_JSON --> RUN_VAL
    RUN_VAL -- "皆零錯誤通過" --> GIT_PR["git checkout -b lessons/YYYY-MM-DD -> 只提交三內容目錄 -> push & gh pr create"]
    GIT_PR --> CI_AUTO["交棒 GitHub Actions 自動驗證、合併與部署"]
    CI_AUTO --> DONE(["回報今日產出摘要、daily-brief 套用紀錄與 PR 連結"])
```

---

## 5. CI/CD 安全把關與關鍵架構設計

### 5.1 為什麼走「分支開 PR ＋ 自動合併」而不是直接 `push main`？
- Antigravity 雲端代理（Remote Agent）的 Git 安全策略預設禁止直接寫入 `main`。
- 改由 `lessons/YYYY-MM-DD` 分支開 PR 後，不但完全合規，每天還會留下獨立的 PR 紀錄（含 `daily-brief.md` 套用明細與照片授權來源），萬一某天內容想撤回，在 GitHub 按一下 **Revert** 即可還原。

### 5.2 自動合併的 5 道安全閘門（[.github/workflows/auto-merge-lessons.yml](.github/workflows/auto-merge-lessons.yml)）

| 閘門 | 檢查條件 | 防護目的 |
| :--- | :--- | :--- |
| **1. 雙重內容驗證** | `python3 scripts/validate_lessons.py` 與 `python3 scripts/validate_content.py` 皆零錯誤 | 攔截壞 JSON、缺圖、圖片超限、非法授權、注音錯誤、答案數量錯誤、對照概念不存在 |
| **2. 同源檢查** | `head.repo.full_name == github.repository` | 拒絕外部 Fork PR 自動合併 |
| **3. 分支命名** | `head_ref` 以 `lessons/`、`concepts/` 或 `narrative/` 開頭 | 一般程式／文件修改 PR 仍須人工審查與 QA |
| **4. 非草稿** | `!github.event.pull_request.draft` | 避免未完成草稿被合併 |
| **5. 三目錄路徑白名單** | PR 所有變更檔案 **100% 位於 `lessons/*`、`concepts/*`、`narrative/*`** | 防止 AI 誤改 [app.js](app.js)、[daily-brief.md](daily-brief.md)、驗證腳本或 workflow |

### 5.3 其他 CI Workflows
- **[.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)**：`build`（執行雙驗證與三份 `manifest.json` 檢查後打包 Pages artifact）與 `deploy`（`needs: build`）雙 Job 發布，並由自動合併後的 `workflow_dispatch` 明確觸發。
- **[.github/workflows/unit-tests.yml](.github/workflows/unit-tests.yml)**：於 Node.js 22 執行 `node --test "tests/*.test.mjs"`，涵蓋數學出題引擎、錯題自適應與看圖說故事階梯 5 Gemini 評分單元測試。

---

## 6. 專案檔案結構與資料模型

### 6.1 核心檔案職責

| 檔案／目錄 | 職責 |
| :--- | :--- |
| [COURSE_GENERATOR.md](COURSE_GENERATOR.md) | Remote Agent 每日產出唯一標準規範（繪本課＋概念＋場景、`daily-brief.md` 規則、真實照片授權、驗證與 PR 指令） |
| [daily-brief.md](daily-brief.md) | 家長選填之每日覆寫需求表（今日概念、數學等級、禁用主題；留空時完全不影響預設排程） |
| [README.md](README.md) | 使用說明、四大模式介紹、上課方式與 `/automation` 排程提示詞範本 |
| [docs/design/module-contract.md](docs/design/module-contract.md) | M0 共用介面契約（`window.AudreyProgress`、`window.registerMode`） |
| [docs/design/content-format.md](docs/design/content-format.md) | `concepts/` 與 `narrative/` JSON Schema、注音、授權白名單與圖片壓縮規範 |
| [.github/workflows/auto-merge-lessons.yml](.github/workflows/auto-merge-lessons.yml) | PR 雙驗證、三目錄白名單防呆、自動 squash merge 與觸發部署 |
| [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) | `build` + `deploy` 雙階段驗證並發布至 GitHub Pages |
| [.github/workflows/unit-tests.yml](.github/workflows/unit-tests.yml) | Node 單元測試 CI（`node --test "tests/*.test.mjs"`） |
| [scripts/validate_lessons.py](scripts/validate_lessons.py) | 零依賴 Python 繪本課驗證腳本 |
| [scripts/validate_content.py](scripts/validate_content.py) | 零依賴 Python 概念小卡與看圖說故事驗證腳本（JSON、注音、授權白名單、二進位圖片尺寸／容量） |
| `lessons/`、`concepts/`、`narrative/` | 靜態內容資料層（各自具 `manifest.json` 與單一項目子資料夾） |
| [index.html](index.html) / [app.js](app.js) / [style.css](style.css) | 主外殼與既有繪本課模組 |
| `js/progress.js`、`js/home.js` | 統一進度儲存（`audrey.progress.v2`，含 v1 無損遷移與金鑰匯出遮罩）與首頁模式註冊 |
| `js/math/*`、`js/concepts/*`、`js/narrative/*` | 各自獨立之原生 ES Modules（數學練習、概念小卡、看圖說故事 1～5 階與 Gemini 評分） |
| [開始上課.bat](開始上課.bat) / [server.ps1](server.ps1) | Windows 本機一鍵 `git pull` 同步與區網平板伺服器（Port `8777`） |

### 6.2 前端模組與進度資料流

```mermaid
flowchart LR
    HOME["js/home.js (首頁四大模式 + registerMode)"] --> SB["app.js (繪本課)"]
    HOME --> MATH["js/math/* (L1~L7 數學練習＋十格魔法盒 + 家長進度頁)"]
    HOME --> CON["js/concepts/* (概念小卡 4 步驟)"]
    HOME --> NAR["js/narrative/* (看圖說故事 階梯 1~5)"]

    SB --> PROG["js/progress.js (localStorage: audrey.progress.v2)"]
    MATH --> PROG
    CON --> PROG
    NAR --> PROG

    NAR -. "階梯 5 自由說 (可選，失敗退家長備援)" .-> GEM["Gemini Interactions API (x-goog-api-key header, store:false)"]
```

---

## 7. 品質與安全驗證規則

在 **Agent 端**、**PR 自動合併 CI**、**Pages 部署前**都會執行同一套雙驗證：
1. **`scripts/validate_lessons.py`**：驗證 `lessons/manifest.json` 與所有 `lesson.json` 的 JSON 合法性、唯一性、4 頁結構、插圖存在、逐字注音與 7 種小遊戲唯一正解。
2. **`scripts/validate_content.py`**：
   - 驗證 `concepts/manifest.json`、`concept.json`、`narrative/manifest.json`、`scene.json` 合法性、slug 唯一性與跨檔引用（`contrast[].id`、`scene.concepts[]` 必存在）。
   - 嚴格檢查逐字台灣教育部標準注音（`word`、`definition`、`contrast[].note`、`useSentences[].text`，以及情緒類 `photos[].caption`）。
   - 嚴格檢查照片授權白名單（`CC0`、`CC BY`、`CC BY-SA`、`公有領域`、`家長自行提供`）、必填 `credit` / `license` / `sourceUrl`，以及透過二進位標頭確認圖片真實格式、≤ 300 KB 與寬 ≤ 1200 px。
3. **API Key 隱私保護**：看圖說故事階梯 5 的 Gemini API Key 僅由家長輸入並存於本機 `localStorage`（`AudreyProgress` `settings.geminiKey`，匯出時預設自動遮罩），透過 `x-goog-api-key` Header 傳送，絕不進 repo、URL 或 console；錄音僅暫存本機 Blob URL 供回放。

---

## 8. 日常維運與故障排除

| 情境 | 處理方式 |
| :--- | :--- |
| **明天想特別教某個生活詞彙或數學等級** | 直接編輯根目錄 [daily-brief.md](daily-brief.md) 並提交至 `main`，隔日中午 12:00 排程會優先採用並在 PR 註明；想恢復預設輪替只要清空欄位即可。 |
| **某天生成的內容不滿意想撤回** | 到 GitHub **Pull Requests → Closed** 找到當日 PR，按 **Revert** 並合併即可自動重新部署。 |
| **出國或暫時不想每日生課** | 到 Antigravity 左側 **Automations** 將該排程切換成 **Paused** 即可。 |
| **PR 卡住沒有自動合併** | 點開 PR 的 **Checks** 查看 `Validate & Auto-Merge Daily Lessons`：常見原因為誤改到三目錄（`lessons/`、`concepts/`、`narrative/`）以外檔案（例如誤改 `daily-brief.md`）、照片超限／授權不合規、或 `manifest.json` 衝突。 |
| **平板上無法開麥克風錄音** | 瀏覽器限制麥克風僅能在 **HTTPS** 或 `localhost` 使用，請讓平板連 `https://aldrichung.github.io/audrey-storybook-academy/`；若暫無麥克風或無 Gemini Key，可使用家長備援按鈕順暢完成練習。 |
| **Windows 雙擊 `開始上課.bat` 無法同步** | 若無網路或本機有未提交修改，批次檔會自動略過同步並改用本機既有內容開啟，待恢復網路後重開即可。 |
