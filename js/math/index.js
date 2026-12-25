// Audrey繪本學堂 — 數學練習模式主控制器 (F1 / Issue #23)
// 透過 window.registerMode({ id: "math", ... }) 掛載，零麥克風／錄音請求。

import { LEVELS, ROUND_SIZE, TYPE_LABELS, generateRound } from "./generator.js";
import { renderQuestionVisuals } from "./renderer.js";
import {
  isSpeechSupported,
  playCelebrationSfx,
  playSuccessSfx,
  playTryAgainSfx,
  speakMathText,
  stopMathSpeech,
} from "./speech.js";

const CSS_LINK_ID = "audrey-math-mode-css";
const MAX_RETRIES = 2; // 初次作答錯後最多重試 2 次；重試第 2 次仍錯（第 3 次錯）顯示正解並標為錯題

function ensureStylesheetLoaded() {
  if (typeof document === "undefined") return;
  if (document.getElementById(CSS_LINK_ID)) return;
  const link = document.createElement("link");
  link.id = CSS_LINK_ID;
  link.rel = "stylesheet";
  link.href = new URL("./math.css?v=20261225-2", import.meta.url).href;
  document.head.appendChild(link);
}

function getProgressStore(ctx) {
  if (ctx && ctx.progress && typeof ctx.progress.get === "function") {
    return ctx.progress;
  }
  if (typeof window !== "undefined" && window.AudreyProgress) {
    return window.AudreyProgress;
  }
  return null;
}

function clampLevel(val) {
  const n = Number(val);
  if (Number.isInteger(n) && n >= 1 && n <= 5) return n;
  return 1;
}

function getMathProgress(store) {
  const fallback = {
    level: 1,
    totalStars: 0,
    roundsCompleted: 0,
    history: [],
    weakTypes: {},
    streakPassCount: 0,
  };
  if (!store) return fallback;
  const raw = store.get("math");
  if (!raw || typeof raw !== "object") return fallback;
  return {
    ...fallback,
    ...raw,
    level: clampLevel(raw.level),
    totalStars: Number(raw.totalStars) || 0,
    roundsCompleted: Number(raw.roundsCompleted) || 0,
    history: Array.isArray(raw.history) ? raw.history : [],
    weakTypes: raw.weakTypes && typeof raw.weakTypes === "object" ? raw.weakTypes : {},
    streakPassCount: Number(raw.streakPassCount) || 0,
  };
}

function getEncouragementText(correctCount, total) {
  const ratio = total > 0 ? correctCount / total : 0;
  if (ratio >= 1) {
    return "太厲害了！5 題全部答對，Audrey 是超級數學小天才！";
  }
  if (ratio >= 0.8) {
    return "表現超級棒！幾乎全部答對，再收集滿滿星星吧！";
  }
  if (ratio >= 0.6) {
    return "做得很棒喔！慢慢想、一步一步算，你越來越厲害了！";
  }
  return "勇敢把 5 題都挑戰完成了！多練習幾次一定會更順手喔！";
}

function createMathSession(container, ctx) {
  const store = getProgressStore(ctx);
  let mounted = true;
  let view = "level-select"; // "level-select" | "quiz" | "summary"
  let recommendedLevel = getMathProgress(store).level;
  let selectedLevel = recommendedLevel;
  let currentRound = null;
  let currentIndex = 0;
  let results = [];
  let lastRoundSummary = null;

  const root = document.createElement("div");
  root.className = "math-mode-root";
  root.dataset.mathMode = "active";
  container.appendChild(root);

  function render() {
    if (!mounted) return;
    stopMathSpeech();
    root.innerHTML = "";
    if (view === "level-select") {
      renderLevelSelect();
    } else if (view === "quiz") {
      renderQuestion();
    } else if (view === "summary") {
      renderSummary();
    }
  }

  function startRound(level) {
    selectedLevel = clampLevel(level);
    const prog = getMathProgress(store);
    currentRound = generateRound(selectedLevel, {
      count: ROUND_SIZE,
      weakTypes: prog.weakTypes,
    });
    currentIndex = 0;
    results = [];
    lastRoundSummary = null;
    view = "quiz";
    render();
  }

  function renderLevelSelect() {
    const prog = getMathProgress(store);
    recommendedLevel = prog.level;
    if (!selectedLevel) selectedLevel = recommendedLevel;

    const shell = document.createElement("div");
    shell.className = "math-level-card-shell";
    shell.dataset.view = "level-select";

    const hero = document.createElement("div");
    hero.className = "math-hero-row";

    const titleBox = document.createElement("div");
    const h2 = document.createElement("h2");
    h2.className = "math-hero-title";
    h2.textContent = "🧮 選擇數學練習等級";
    const sub = document.createElement("p");
    sub.className = "math-hero-sub";
    sub.textContent = "每回剛好 5 題，不用麥克風也能開心算數學！家長可隨時切換等級。";
    titleBox.appendChild(h2);
    titleBox.appendChild(sub);

    const stats = document.createElement("div");
    stats.className = "math-stats-strip";
    stats.innerHTML = `
      <div class="math-stat-pill">
        <span class="num" data-testid="math-total-stars">${prog.totalStars}</span>
        <span class="lbl">數學星星 ⭐</span>
      </div>
      <div class="math-stat-pill">
        <span class="num" data-testid="math-rounds-done">${prog.roundsCompleted}</span>
        <span class="lbl">完成回合 🎯</span>
      </div>
    `;

    hero.appendChild(titleBox);
    hero.appendChild(stats);
    shell.appendChild(hero);

    const grid = document.createElement("div");
    grid.className = "math-level-grid";
    grid.setAttribute("role", "radiogroup");
    grid.setAttribute("aria-label", "數學練習等級選單");

    for (let lvl = 1; lvl <= 5; lvl++) {
      const cfg = LEVELS[lvl];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "math-level-btn" + (selectedLevel === lvl ? " is-selected" : "");
      btn.dataset.level = String(lvl);
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", selectedLevel === lvl ? "true" : "false");

      if (lvl === recommendedLevel) {
        const rec = document.createElement("span");
        rec.className = "math-rec-badge";
        rec.textContent = "✨ 推薦等級";
        btn.appendChild(rec);
      }

      const icon = document.createElement("span");
      icon.className = "math-level-icon";
      icon.textContent = cfg.icon;

      const code = document.createElement("span");
      code.className = "math-level-code";
      code.textContent = cfg.code;

      const desc = document.createElement("span");
      desc.className = "math-level-desc";
      desc.textContent = cfg.shortDesc;

      btn.appendChild(icon);
      btn.appendChild(code);
      btn.appendChild(desc);

      btn.addEventListener("click", () => {
        selectedLevel = lvl;
        renderLevelSelectInPlace();
      });

      grid.appendChild(btn);
    }
    shell.appendChild(grid);

    const actions = document.createElement("div");
    actions.className = "math-level-actions";

    const selectedBanner = document.createElement("div");
    selectedBanner.className = "math-selected-banner";
    selectedBanner.dataset.testid = "selected-level-banner";
    selectedBanner.textContent = `已選：${LEVELS[selectedLevel].title}（${LEVELS[selectedLevel].shortDesc}）`;

    const startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "math-primary-btn";
    startBtn.dataset.testid = "math-start-btn";
    startBtn.textContent = "🚀 開始 5 題練習！";
    startBtn.addEventListener("click", () => startRound(selectedLevel));

    actions.appendChild(selectedBanner);
    actions.appendChild(startBtn);
    shell.appendChild(actions);

    root.appendChild(shell);

    function renderLevelSelectInPlace() {
      grid.querySelectorAll(".math-level-btn").forEach((el) => {
        const isSel = Number(el.dataset.level) === selectedLevel;
        el.classList.toggle("is-selected", isSel);
        el.setAttribute("aria-checked", isSel ? "true" : "false");
      });
      selectedBanner.textContent = `已選：${LEVELS[selectedLevel].title}（${LEVELS[selectedLevel].shortDesc}）`;
    }
  }

  function renderQuestion() {
    const q = currentRound.questions[currentIndex];
    let wrongAttempts = 0;
    let locked = false;

    // Header bar
    const header = document.createElement("div");
    header.className = "math-quiz-header";

    const lvlPill = document.createElement("div");
    lvlPill.className = "math-quiz-level-pill";
    lvlPill.textContent = `${currentRound.levelTitle}・第 ${currentIndex + 1} / ${currentRound.total} 題`;

    const dots = document.createElement("div");
    dots.className = "math-progress-dots";
    dots.setAttribute("aria-label", `進度第 ${currentIndex + 1} 題，共 ${currentRound.total} 題`);
    for (let i = 0; i < currentRound.total; i++) {
      const dot = document.createElement("span");
      dot.className = "math-dot";
      if (i < results.length) {
        dot.classList.add(results[i].correct ? "is-correct" : "is-wrong");
        dot.textContent = results[i].correct ? "✓" : "!";
      } else if (i === currentIndex) {
        dot.classList.add("is-current");
        dot.textContent = String(i + 1);
      } else {
        dot.textContent = String(i + 1);
      }
      dots.appendChild(dot);
    }

    const changeLvlBtn = document.createElement("button");
    changeLvlBtn.type = "button";
    changeLvlBtn.className = "math-secondary-btn";
    changeLvlBtn.dataset.testid = "math-change-level-btn";
    changeLvlBtn.textContent = "🎯 換等級";
    changeLvlBtn.addEventListener("click", () => {
      view = "level-select";
      render();
    });

    header.appendChild(lvlPill);
    header.appendChild(dots);
    header.appendChild(changeLvlBtn);
    root.appendChild(header);

    // Question card
    const card = document.createElement("div");
    card.className = "math-question-card";
    card.dataset.view = "quiz";
    card.dataset.questionIndex = String(currentIndex);
    card.dataset.questionType = q.type;

    const topRow = document.createElement("div");
    topRow.className = "math-question-top";

    const badge = document.createElement("span");
    badge.className = "math-type-badge";
    badge.textContent = q.badge;
    topRow.appendChild(badge);

    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "math-speak-btn";
    speakBtn.dataset.testid = "math-speak-btn";
    speakBtn.textContent = "🔊 念題目";
    if (!isSpeechSupported()) {
      speakBtn.title = "此瀏覽器未支援語音朗讀，不影響練習";
    }
    speakBtn.addEventListener("click", () => {
      speakMathText(q.speakPrompt || q.prompt);
    });
    topRow.appendChild(speakBtn);

    const promptEl = document.createElement("p");
    promptEl.className = "math-prompt-text";
    promptEl.textContent = q.prompt;

    const visualStage = document.createElement("div");
    visualStage.className = "math-visual-stage";
    const visualApi = renderQuestionVisuals(visualStage, q);

    const optionsGrid = document.createElement("div");
    optionsGrid.className = "math-options-grid";

    const feedbackRow = document.createElement("div");
    feedbackRow.className = "math-feedback-row";

    const feedbackBox = document.createElement("div");
    feedbackBox.className = "math-feedback-box hidden";
    feedbackBox.dataset.testid = "math-feedback";
    feedbackBox.setAttribute("aria-live", "polite");

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "math-primary-btn hidden";
    nextBtn.dataset.testid = "math-next-btn";
    nextBtn.textContent =
      currentIndex + 1 >= currentRound.total ? "🏆 看練習結果" : "下一題 ➡️";

    nextBtn.addEventListener("click", () => {
      if (currentIndex + 1 >= currentRound.total) {
        finishRound();
      } else {
        currentIndex += 1;
        render();
      }
    });

    feedbackRow.appendChild(feedbackBox);
    feedbackRow.appendChild(nextBtn);

    const correctOpt = q.options.find((o) => o.correct === true);
    const optionButtons = [];

    q.options.forEach((opt, optIdx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "math-option-btn";
      btn.dataset.optionIndex = String(optIdx);
      btn.dataset.correct = opt.correct ? "true" : "false";
      btn.textContent = opt.label;

      btn.addEventListener("click", () => {
        if (locked) return;

        if (opt.correct) {
          locked = true;
          btn.classList.add("is-correct");
          optionButtons.forEach((b) => {
            b.disabled = true;
          });
          if (visualApi && typeof visualApi.revealAnswer === "function") {
            visualApi.revealAnswer(q.answer);
          }

          results.push({
            id: q.id,
            type: q.type,
            correct: true,
            isWrong: false,
            retries: wrongAttempts,
          });

          feedbackBox.className = "math-feedback-box is-ok";
          feedbackBox.textContent = `🎉 ${opt.praise}`;
          nextBtn.classList.remove("hidden");
          playSuccessSfx();
          speakMathText(opt.praise);
        } else {
          wrongAttempts += 1;
          btn.classList.add("is-tried");
          btn.classList.remove("is-shake");
          void btn.offsetWidth;
          btn.classList.add("is-shake");
          playTryAgainSfx();

          // 重試次數上限為 2 次：
          // 第 1 次答錯 (wrongAttempts=1) -> 可重試（剩 2 次重試）
          // 第 2 次答錯 (wrongAttempts=2) -> 可重試（剩 1 次重試）
          // 第 3 次答錯 (wrongAttempts=3 = 重試 2 次仍錯) -> 顯示正解、標記錯題、進入下一題
          if (wrongAttempts > MAX_RETRIES) {
            locked = true;
            optionButtons.forEach((b) => {
              b.disabled = true;
              if (b.dataset.correct === "true") {
                b.classList.add("is-correct");
              }
            });
            if (visualApi && typeof visualApi.revealAnswer === "function") {
              visualApi.revealAnswer(q.answer);
            }

            results.push({
              id: q.id,
              type: q.type,
              correct: false,
              isWrong: true,
              retries: MAX_RETRIES,
            });

            const revealMsg = `✨ 正確答案是「${correctOpt ? correctOpt.label : q.answer}」喔！沒關係，這題我們記起來下次再加油！`;
            feedbackBox.className = "math-feedback-box is-reveal";
            feedbackBox.textContent = revealMsg;
            nextBtn.classList.remove("hidden");
            speakMathText(revealMsg);
          } else {
            const leftRetries = MAX_RETRIES - wrongAttempts + 1;
            const hintMsg = `💡 ${opt.hint}（還可以再試 ${leftRetries} 次喔！）`;
            feedbackBox.className = "math-feedback-box is-hint";
            feedbackBox.textContent = hintMsg;
            speakMathText(opt.hint);
          }
        }
      });

      optionButtons.push(btn);
      optionsGrid.appendChild(btn);
    });

    card.appendChild(topRow);
    card.appendChild(promptEl);
    card.appendChild(visualStage);
    card.appendChild(optionsGrid);
    card.appendChild(feedbackRow);
    root.appendChild(card);
  }

  function finishRound() {
    const total = currentRound.total;
    const correctCount = results.filter((r) => r.correct).length;
    const earnedStars = correctCount;
    const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const timestamp = new Date().toISOString();

    const roundRecord = {
      date: timestamp,
      level: selectedLevel,
      total,
      correct: correctCount,
      accuracy,
      stars: earnedStars,
      items: results.map((r) => ({
        type: r.type,
        correct: r.correct,
        retries: r.retries,
      })),
    };

    let updatedTotalStars = earnedStars;
    if (store && typeof store.update === "function") {
      const updated = store.update("math", (prev) => {
        const base =
          prev && typeof prev === "object"
            ? prev
            : { level: selectedLevel, history: [], weakTypes: {}, streakPassCount: 0 };
        const prevHistory = Array.isArray(base.history) ? base.history : [];
        const nextTotalStars = (Number(base.totalStars) || 0) + earnedStars;
        const nextRounds = (Number(base.roundsCompleted) || 0) + 1;
        return {
          ...base,
          level: clampLevel(base.level || selectedLevel),
          totalStars: nextTotalStars,
          roundsCompleted: nextRounds,
          lastPlayed: timestamp,
          history: [...prevHistory, roundRecord].slice(-50),
        };
      });
      updatedTotalStars = Number(updated && updated.totalStars) || earnedStars;
    }

    lastRoundSummary = {
      level: selectedLevel,
      total,
      correctCount,
      earnedStars,
      accuracy,
      totalStars: updatedTotalStars,
      encouragement: getEncouragementText(correctCount, total),
    };

    view = "summary";
    render();
    playCelebrationSfx();
    speakMathText(
      `練習完成！這回合答對 ${correctCount} 題，得到 ${earnedStars} 顆星星！${lastRoundSummary.encouragement}`
    );
  }

  function renderSummary() {
    const s = lastRoundSummary;
    const card = document.createElement("div");
    card.className = "math-summary-card";
    card.dataset.view = "summary";

    const trophy = document.createElement("div");
    trophy.className = "math-summary-trophy";
    trophy.textContent = s.correctCount >= 4 ? "🏆" : "🌟";

    const title = document.createElement("h2");
    title.className = "math-summary-title";
    title.textContent = `${LEVELS[s.level].code} 數學練習完成！`;

    const encourage = document.createElement("p");
    encourage.className = "math-summary-encourage";
    encourage.textContent = s.encouragement;

    const stats = document.createElement("div");
    stats.className = "math-summary-stats";
    stats.innerHTML = `
      <div class="math-summary-stat">
        <span class="val" data-testid="summary-correct">${s.correctCount} / ${s.total}</span>
        <span class="lbl">答對題數 ✅</span>
      </div>
      <div class="math-summary-stat">
        <span class="val" data-testid="summary-stars">+${s.earnedStars} ⭐</span>
        <span class="lbl">本回獲得星星</span>
      </div>
      <div class="math-summary-stat">
        <span class="val" data-testid="summary-total-stars">${s.totalStars} ⭐</span>
        <span class="lbl">累積數學星星</span>
      </div>
    `;

    const reviewList = document.createElement("div");
    reviewList.className = "math-review-list";
    results.forEach((r, idx) => {
      const chip = document.createElement("div");
      chip.className = "math-review-chip " + (r.correct ? "ok" : "wrong");
      const label = TYPE_LABELS[r.type] || r.type;
      chip.textContent = `第${idx + 1}題 ${label} ${r.correct ? "✅" : "📝"}`;
      reviewList.appendChild(chip);
    });

    const actions = document.createElement("div");
    actions.className = "math-summary-actions";

    const againBtn = document.createElement("button");
    againBtn.type = "button";
    againBtn.className = "math-primary-btn";
    againBtn.dataset.testid = "math-again-btn";
    againBtn.textContent = "🔁 再來一回";
    againBtn.addEventListener("click", () => startRound(selectedLevel));

    const switchBtn = document.createElement("button");
    switchBtn.type = "button";
    switchBtn.className = "math-secondary-btn";
    switchBtn.dataset.testid = "math-switch-level-btn";
    switchBtn.textContent = "🎯 選其他等級";
    switchBtn.addEventListener("click", () => {
      view = "level-select";
      render();
    });

    const homeBtn = document.createElement("button");
    homeBtn.type = "button";
    homeBtn.className = "math-secondary-btn";
    homeBtn.dataset.testid = "math-home-btn";
    homeBtn.textContent = "🏠 回首頁";
    homeBtn.addEventListener("click", () => {
      if (ctx && typeof ctx.exit === "function") {
        ctx.exit();
      }
    });

    actions.appendChild(againBtn);
    actions.appendChild(switchBtn);
    actions.appendChild(homeBtn);

    card.appendChild(trophy);
    card.appendChild(title);
    card.appendChild(encourage);
    card.appendChild(stats);
    card.appendChild(reviewList);
    card.appendChild(actions);
    root.appendChild(card);
  }

  render();

  return {
    destroy() {
      mounted = false;
      stopMathSpeech();
      if (root.parentNode) {
        root.parentNode.removeChild(root);
      }
    },
  };
}

let activeSession = null;

export function registerMathMode() {
  if (typeof window === "undefined" || typeof window.registerMode !== "function") {
    return false;
  }
  ensureStylesheetLoaded();
  window.registerMode({
    id: "math",
    title: "數學練習",
    icon: "🧮",
    description: "5 題一回・L1～L5 數感與不進位加減",
    theme: "mint",
    order: 20,
    mount(container, ctx) {
      ensureStylesheetLoaded();
      if (activeSession) {
        activeSession.destroy();
        activeSession = null;
      }
      activeSession = createMathSession(container, ctx);
    },
    unmount() {
      stopMathSpeech();
      if (activeSession) {
        activeSession.destroy();
        activeSession = null;
      }
    },
  });
  return true;
}

// Auto-register when loaded via <script type="module"> in index.html
if (typeof window !== "undefined") {
  registerMathMode();
}
