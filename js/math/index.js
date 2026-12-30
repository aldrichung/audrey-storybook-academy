// Audrey繪本學堂 — 數學練習模式主控制器 (F1 / Issues #23 & #24)
// 透過 window.registerMode({ id: "math", ... }) 掛載，零麥克風／錄音請求。
// 包含：選等級、5 題練習、溫柔 2 次重試、錯題追蹤與弱項加權、連續 3 回 >=80% 自動升級建議、簡易家長進度頁。

import { LEVELS, ROUND_SIZE, TYPE_LABELS, generateRound, getAllLevels } from "./generator.js";
import {
  LEVEL_UP_STREAK_REQUIRED,
  RECENT_HISTORY_LIMIT,
  applyLevelUp,
  clampLevel,
  getLevelUpSuggestion,
  getRecentHistory,
  getWeakTypeSummary,
  isAutoLevelUpEnabled,
  normalizeMathState,
  recordMathRound,
} from "./adaptive.js";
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
  link.href = new URL("./math.css?v=20261231-1", import.meta.url).href;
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

function getMathProgress(store) {
  if (!store) return normalizeMathState(null);
  return normalizeMathState(store.get("math"));
}

function getSettings(store) {
  if (!store) return { autoLevelUp: true };
  const s = store.get("settings");
  return s && typeof s === "object" ? s : { autoLevelUp: true };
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

function formatShortDate(isoStr) {
  if (!isoStr) return "剛剛";
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${mm}/${dd} ${hh}:${mi}`;
  } catch (_) {
    return String(isoStr).slice(0, 16);
  }
}

function createMathSession(container, ctx) {
  const store = getProgressStore(ctx);
  let mounted = true;
  let view = "level-select"; // "level-select" | "quiz" | "summary" | "parent-progress"
  let returnViewFromParent = "level-select";
  let recommendedLevel = getMathProgress(store).level;
  let selectedLevel = recommendedLevel;
  let currentRound = null;
  let currentIndex = 0;
  let results = [];
  let lastRoundSummary = null;
  let activeVisualApi = null;

  const root = document.createElement("div");
  root.className = "math-mode-root";
  root.dataset.mathMode = "active";
  container.appendChild(root);

  function cleanupVisualApi() {
    if (activeVisualApi && typeof activeVisualApi.destroy === "function") {
      try {
        activeVisualApi.destroy();
      } catch (_) {}
    }
    activeVisualApi = null;
  }

  function render() {
    if (!mounted) return;
    cleanupVisualApi();
    stopMathSpeech();
    root.innerHTML = "";
    if (view === "level-select") {
      renderLevelSelect();
    } else if (view === "quiz") {
      renderQuestion();
    } else if (view === "summary") {
      renderSummary();
    } else if (view === "parent-progress") {
      renderParentProgress();
    }
  }

  function acceptLevelUp(toLevel) {
    const nextLvl = clampLevel(toLevel);
    if (store && typeof store.update === "function") {
      store.update("math", (prev) => applyLevelUp(prev, nextLvl));
    }
    recommendedLevel = nextLvl;
    selectedLevel = nextLvl;
    if (lastRoundSummary) {
      lastRoundSummary.levelUpSuggestion = null;
      lastRoundSummary.upgradedTo = nextLvl;
    }
    render();
  }

  function createLevelUpBanner(suggestion) {
    if (!suggestion) return null;
    const banner = document.createElement("div");
    banner.className = "math-levelup-banner";
    banner.dataset.testid = "level-up-suggestion";

    const msg = document.createElement("div");
    msg.className = "math-levelup-text";
    msg.innerHTML = `<strong>🎉 連續 ${suggestion.streak} 回正確率 ≥ 80%！</strong> 建議升級到 <span>${suggestion.toTitle}</span> 挑戰看看！`;

    const btnGroup = document.createElement("div");
    btnGroup.className = "math-levelup-actions";

    const acceptBtn = document.createElement("button");
    acceptBtn.type = "button";
    acceptBtn.className = "math-levelup-accept-btn";
    acceptBtn.dataset.testid = "accept-level-up-btn";
    acceptBtn.textContent = `⬆️ 立即升到 ${suggestion.toCode}`;
    acceptBtn.addEventListener("click", () => acceptLevelUp(suggestion.toLevel));

    btnGroup.appendChild(acceptBtn);
    banner.appendChild(msg);
    banner.appendChild(btnGroup);
    return banner;
  }

  function openParentProgress(fromView) {
    returnViewFromParent = fromView || "level-select";
    view = "parent-progress";
    render();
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
    const settings = getSettings(store);
    recommendedLevel = prog.level;
    if (!selectedLevel) selectedLevel = recommendedLevel;
    const suggestion = getLevelUpSuggestion(prog, settings);
    const weakList = getWeakTypeSummary(prog);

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
    sub.textContent = "每回剛好 5 題，不用麥克風也能開心算數學！系統會自動加強弱項題型。";
    titleBox.appendChild(h2);
    titleBox.appendChild(sub);

    const rightControls = document.createElement("div");
    rightControls.className = "math-stats-strip";

    const starsPill = document.createElement("div");
    starsPill.className = "math-stat-pill";
    starsPill.innerHTML = `<span class="num" data-testid="math-total-stars">${prog.totalStars}</span><span class="lbl">數學星星 ⭐</span>`;

    const roundsPill = document.createElement("div");
    roundsPill.className = "math-stat-pill";
    roundsPill.innerHTML = `<span class="num" data-testid="math-rounds-done">${prog.roundsCompleted}</span><span class="lbl">完成回合 🎯</span>`;

    const parentBtn = document.createElement("button");
    parentBtn.type = "button";
    parentBtn.className = "math-secondary-btn math-parent-entry-btn";
    parentBtn.dataset.testid = "math-parent-progress-btn";
    parentBtn.textContent = "📊 家長進度";
    parentBtn.addEventListener("click", () => openParentProgress("level-select"));

    rightControls.appendChild(starsPill);
    rightControls.appendChild(roundsPill);
    rightControls.appendChild(parentBtn);

    hero.appendChild(titleBox);
    hero.appendChild(rightControls);
    shell.appendChild(hero);

    if (suggestion) {
      shell.appendChild(createLevelUpBanner(suggestion));
    }

    if (weakList.length > 0) {
      const weakStrip = document.createElement("div");
      weakStrip.className = "math-weak-strip";
      weakStrip.dataset.testid = "math-weak-strip";
      const topLabels = weakList.slice(0, 3).map((w) => `${w.label}`).join("、");
      weakStrip.textContent = `💪 系統已記住小弱項（${topLabels}），下一回會自動多練至少 1 題喔！`;
      shell.appendChild(weakStrip);
    }

    const grid = document.createElement("div");
    grid.className = "math-level-grid";
    grid.setAttribute("role", "radiogroup");
    grid.setAttribute("aria-label", "數學練習等級選單");

    const allLevels = getAllLevels();
    allLevels.forEach((cfg) => {
      const lvl = cfg.level;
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
    });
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
    activeVisualApi = visualApi;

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
          if (visualApi && typeof visualApi.onCorrect === "function") {
            visualApi.onCorrect();
          }
          if (visualApi && typeof visualApi.revealAnswer === "function") {
            visualApi.revealAnswer(q.answer, { isCorrect: true });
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

          if (wrongAttempts > MAX_RETRIES) {
            locked = true;
            optionButtons.forEach((b) => {
              b.disabled = true;
              if (b.dataset.correct === "true") {
                b.classList.add("is-correct");
              }
            });
            if (visualApi && typeof visualApi.revealAnswer === "function") {
              visualApi.revealAnswer(q.answer, { isCorrect: false });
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
            if (visualApi && typeof visualApi.onWrongAttempt === "function") {
              visualApi.onWrongAttempt(wrongAttempts);
            }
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
    const settings = getSettings(store);
    const payload = {
      date: new Date().toISOString(),
      level: selectedLevel,
      total: currentRound.total,
      items: results.map((r) => ({
        type: r.type,
        correct: r.correct,
        retries: r.retries,
      })),
    };

    let outcome;
    if (store && typeof store.update === "function") {
      let computed = null;
      store.update("math", (prev) => {
        computed = recordMathRound(prev, payload, settings);
        return computed.mathState;
      });
      outcome = computed;
    } else {
      outcome = recordMathRound(null, payload, settings);
    }

    const { mathState, roundRecord, levelUpSuggestion } = outcome;
    recommendedLevel = mathState.level;

    lastRoundSummary = {
      level: selectedLevel,
      total: roundRecord.total,
      correctCount: roundRecord.correct,
      earnedStars: roundRecord.stars,
      accuracy: roundRecord.accuracy,
      totalStars: mathState.totalStars,
      streakPassCount: mathState.streakPassCount,
      levelUpSuggestion,
      upgradedTo: null,
      encouragement: getEncouragementText(roundRecord.correct, roundRecord.total),
    };

    view = "summary";
    render();
    playCelebrationSfx();
    speakMathText(
      `練習完成！這回合答對 ${roundRecord.correct} 題，得到 ${roundRecord.stars} 顆星星！${lastRoundSummary.encouragement}`
    );
  }

  function renderSummary() {
    const s = lastRoundSummary;
    // Re-evaluate suggestion dynamically against latest settings (e.g. after toggling autoLevelUp in parent view)
    const latestProg = getMathProgress(store);
    const latestSettings = getSettings(store);
    const activeSuggestion = s.upgradedTo
      ? null
      : getLevelUpSuggestion(latestProg, latestSettings);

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

    card.appendChild(trophy);
    card.appendChild(title);
    card.appendChild(encourage);

    if (s.upgradedTo) {
      const doneBanner = document.createElement("div");
      doneBanner.className = "math-upgraded-notice";
      doneBanner.dataset.testid = "upgraded-notice";
      doneBanner.textContent = `🎊 太棒了！已經升級到 ${LEVELS[s.upgradedTo].title}，點「再來一回」就能開始新等級！`;
      card.appendChild(doneBanner);
    } else if (activeSuggestion) {
      card.appendChild(createLevelUpBanner(activeSuggestion));
    }

    const stats = document.createElement("div");
    stats.className = "math-summary-stats";
    stats.innerHTML = `
      <div class="math-summary-stat">
        <span class="val" data-testid="summary-correct">${s.correctCount} / ${s.total}</span>
        <span class="lbl">答對題數 ✅（${s.accuracy}%）</span>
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

    const parentBtn = document.createElement("button");
    parentBtn.type = "button";
    parentBtn.className = "math-secondary-btn";
    parentBtn.dataset.testid = "summary-parent-progress-btn";
    parentBtn.textContent = "📊 家長進度";
    parentBtn.addEventListener("click", () => openParentProgress("summary"));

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
    actions.appendChild(parentBtn);
    actions.appendChild(switchBtn);
    actions.appendChild(homeBtn);

    card.appendChild(stats);
    card.appendChild(reviewList);
    card.appendChild(actions);
    root.appendChild(card);
  }

  function renderParentProgress() {
    const prog = getMathProgress(store);
    const settings = getSettings(store);
    const autoEnabled = isAutoLevelUpEnabled(settings);
    const weakList = getWeakTypeSummary(prog);
    const recent10 = getRecentHistory(prog, RECENT_HISTORY_LIMIT);
    const suggestion = getLevelUpSuggestion(prog, settings);

    const shell = document.createElement("div");
    shell.className = "math-parent-shell";
    shell.dataset.view = "parent-progress";

    const topBar = document.createElement("div");
    topBar.className = "math-parent-header";

    const headingWrap = document.createElement("div");
    const h2 = document.createElement("h2");
    h2.className = "math-hero-title";
    h2.textContent = "📊 家長數學進度總覽";
    const sub = document.createElement("p");
    sub.className = "math-hero-sub";
    sub.textContent = "查看 Audrey 目前等級、自動偵測弱項題型與最近 10 回練習成果。";
    headingWrap.appendChild(h2);
    headingWrap.appendChild(sub);

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "math-secondary-btn";
    backBtn.dataset.testid = "parent-back-btn";
    backBtn.textContent = "⬅️ 回到數學練習";
    backBtn.addEventListener("click", () => {
      view = returnViewFromParent === "summary" && lastRoundSummary ? "summary" : "level-select";
      render();
    });

    topBar.appendChild(headingWrap);
    topBar.appendChild(backBtn);
    shell.appendChild(topBar);

    if (suggestion) {
      shell.appendChild(createLevelUpBanner(suggestion));
    }

    // Overview grid: Level + Streak + Auto Level-Up Switch
    const overviewGrid = document.createElement("div");
    overviewGrid.className = "math-parent-overview";

    const levelBox = document.createElement("div");
    levelBox.className = "math-parent-card";
    levelBox.innerHTML = `
      <div class="math-parent-card-label">目前推薦等級</div>
      <div class="math-parent-card-val" data-testid="parent-current-level">${LEVELS[prog.level].title}</div>
      <div class="math-parent-card-meta">連勝進度：${Math.min(prog.streakPassCount, LEVEL_UP_STREAK_REQUIRED)} / ${LEVEL_UP_STREAK_REQUIRED} 回正確率 ≥ 80%</div>
    `;

    const statsBox = document.createElement("div");
    statsBox.className = "math-parent-card";
    statsBox.innerHTML = `
      <div class="math-parent-card-label">累積成果</div>
      <div class="math-parent-card-val">${prog.totalStars} ⭐・${prog.roundsCompleted} 回</div>
      <div class="math-parent-card-meta">每回固定 5 題，已記錄 ${prog.history.length} 筆歷史</div>
    `;

    const toggleBox = document.createElement("div");
    toggleBox.className = "math-parent-card math-toggle-card";
    const toggleLabel = document.createElement("div");
    toggleLabel.className = "math-parent-card-label";
    toggleLabel.textContent = "自動升級建議設定";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "math-switch-btn " + (autoEnabled ? "is-on" : "is-off");
    toggleBtn.setAttribute("role", "switch");
    toggleBtn.setAttribute("aria-checked", autoEnabled ? "true" : "false");
    toggleBtn.dataset.testid = "toggle-auto-levelup-btn";
    toggleBtn.textContent = autoEnabled ? "✅ 自動升級建議：開啟" : "⏸️ 自動升級建議：關閉";
    toggleBtn.addEventListener("click", () => {
      const nextVal = !isAutoLevelUpEnabled(getSettings(store));
      if (store && typeof store.set === "function") {
        store.set("settings.autoLevelUp", nextVal);
      }
      render();
    });

    const toggleDesc = document.createElement("div");
    toggleDesc.className = "math-parent-card-meta";
    toggleDesc.textContent = "連續 3 回正確率 ≥ 80% 時顯示升級提示。";

    toggleBox.appendChild(toggleLabel);
    toggleBox.appendChild(toggleBtn);
    toggleBox.appendChild(toggleDesc);

    overviewGrid.appendChild(levelBox);
    overviewGrid.appendChild(statsBox);
    overviewGrid.appendChild(toggleBox);
    shell.appendChild(overviewGrid);

    // Weak types section
    const weakSection = document.createElement("div");
    weakSection.className = "math-parent-section";
    const weakTitle = document.createElement("h3");
    weakTitle.className = "math-parent-section-title";
    weakTitle.textContent = "🎯 弱項題型追蹤（下一回自動加權 +1 題）";
    weakSection.appendChild(weakTitle);

    const weakWrap = document.createElement("div");
    weakWrap.className = "math-weak-badges";
    weakWrap.dataset.testid = "parent-weak-types";
    if (weakList.length === 0) {
      const empty = document.createElement("div");
      empty.className = "math-empty-note";
      empty.textContent = "目前各題型表現都很均衡，沒有明顯弱項喔！✨";
      weakWrap.appendChild(empty);
    } else {
      weakList.forEach((w) => {
        const chip = document.createElement("span");
        chip.className = "math-weak-chip";
        chip.dataset.weakType = w.type;
        chip.textContent = `${w.label}（加強權重 ${w.weight}）`;
        weakWrap.appendChild(chip);
      });
    }
    weakSection.appendChild(weakWrap);
    shell.appendChild(weakSection);

    // Recent 10 rounds section
    const histSection = document.createElement("div");
    histSection.className = "math-parent-section";
    const histTitle = document.createElement("h3");
    histTitle.className = "math-parent-section-title";
    histTitle.textContent = `📝 最近 ${RECENT_HISTORY_LIMIT} 回練習結果（顯示 ${recent10.length} / 共 ${prog.history.length} 回）`;
    histSection.appendChild(histTitle);

    if (recent10.length === 0) {
      const empty = document.createElement("div");
      empty.className = "math-empty-note";
      empty.textContent = "還沒有完成任何數學練習喔！完成第一回 5 題後就會出現在這裡。";
      histSection.appendChild(empty);
    } else {
      const tableWrap = document.createElement("div");
      tableWrap.className = "math-history-list";
      tableWrap.dataset.testid = "parent-recent-history";

      recent10.forEach((rec, idx) => {
        const row = document.createElement("div");
        row.className = "math-history-row";
        row.dataset.historyIndex = String(idx);

        const wrongNames = Array.isArray(rec.wrongTypes) && rec.wrongTypes.length > 0
          ? rec.wrongTypes.map((t) => TYPE_LABELS[t] || t).join("、")
          : Array.isArray(rec.items)
            ? Array.from(
                new Set(
                  rec.items
                    .filter((it) => !it.correct || (it.retries || 0) > 0)
                    .map((it) => TYPE_LABELS[it.type] || it.type)
                )
              ).join("、")
            : "";

        const passBadge = rec.accuracy >= 80 ? "pass" : "practice";
        row.innerHTML = `
          <span class="hist-date">${formatShortDate(rec.date)}</span>
          <span class="hist-level">L${rec.level}</span>
          <span class="hist-score ${passBadge}">${rec.correct} / ${rec.total} 題（${rec.accuracy}%）</span>
          <span class="hist-stars">+${rec.stars ?? rec.correct} ⭐</span>
          <span class="hist-note">${wrongNames ? `需加強：${wrongNames}` : "全題順暢 ✨"}</span>
        `;
        tableWrap.appendChild(row);
      });
      histSection.appendChild(tableWrap);
    }
    shell.appendChild(histSection);

    root.appendChild(shell);
  }

  render();

  return {
    destroy() {
      mounted = false;
      cleanupVisualApi();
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
    description: "5 題一回・L1～L7 十格魔法盒與加減進階",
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
