// 看圖說故事（階梯 1～5）主模組 — PRD F3 / Issue #27 + #28
// - 階梯 1～4：100% 離線可玩，零外部網路呼叫
// - 階梯 5：自由說故事（本機 MediaRecorder 錄音回放 + Gemini Interactions API 評分 + 家長備援 + 設定頁）
// - 安全原則：API Key 僅透過 AudreyProgress 存於本機 localStorage，嚴禁進 repo、URL 或 console

import {
  BLOCK_ROLES,
  STEP5_HINT_MODES,
  STEP_DOWN_THRESHOLD,
  STEP_META,
  advanceNarrativeStep,
  clearGeminiApiKey,
  composeNarrativeSentence,
  evaluateStep3Order,
  evaluateStep4Fill,
  getGeminiApiKey,
  getNarrativeRecord,
  isStep5Unlocked,
  recordNarrativePass,
  recordStep5Miss,
  recordStep5Pass,
  resolveSceneAsset,
  setGeminiApiKey,
  stepDownNarrative,
} from "./store.js";
import { playChime, speakText, stopSpeaking } from "./speech.js";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_TIMEOUT_MS,
  FALLBACK_GEMINI_MODEL,
  sanitizePositiveText,
  scoreNarrativeRecording,
  testGeminiConnection,
} from "./gemini-scorer.js";
import { createNarrativeRecorder } from "./recorder.js";
import { renderZhuyinText } from "../concepts/zhuyin.js";

const CSS_LINK_ID = "narrative-module-css";
const CSS_HREF = "js/narrative/narrative.css?v=20261227-1";

const NR_CJK_RE = /[\u4e00-\u9fff]/;
const NR_ZHUYIN_SKIP_SELECTOR =
  ".zy-unit, .cp-zhuyin-line, .nr-credit-note, .nr-settings-card, input, textarea, select, code, pre, [data-no-zhuyin='true']";

/**
 * 將看圖說故事容器內所有兒童可見中文文字節點轉為共用右側直排注音 (.zy-unit)
 */
function applyZhuyinTree(container) {
  if (!container || typeof document === "undefined") return;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const targets = [];
  let node;
  while ((node = walker.nextNode())) {
    const val = node.nodeValue || "";
    if (!NR_CJK_RE.test(val)) continue;
    const parent = node.parentElement;
    if (!parent || parent.closest(NR_ZHUYIN_SKIP_SELECTOR)) continue;
    targets.push(node);
  }
  for (const textNode of targets) {
    const parent = textNode.parentElement;
    if (!parent) continue;
    const raw = textNode.nodeValue || "";
    if (!parent.dataset.plainText) {
      parent.dataset.plainText = parent.textContent || raw;
    }
    const zyEl = renderZhuyinText(raw);
    parent.replaceChild(zyEl, textNode);
  }
}

function ensureStylesheet() {
  if (typeof document === "undefined") return;
  if (document.getElementById(CSS_LINK_ID)) return;
  const link = document.createElement("link");
  link.id = CSS_LINK_ID;
  link.rel = "stylesheet";
  link.href = CSS_HREF;
  document.head.appendChild(link);
}

function createSafeSceneImage(src, alt) {
  const wrap = document.createElement("div");
  wrap.style.width = "100%";
  wrap.style.height = "100%";

  const showFallback = () => {
    if (wrap.querySelector(".nr-img-fallback")) return;
    const oldImg = wrap.querySelector("img");
    if (oldImg) oldImg.remove();
    const fb = document.createElement("div");
    fb.className = "nr-img-fallback";
    fb.dataset.sceneFallback = "true";
    fb.innerHTML = '<div style="font-size:2.4rem">🖼️</div><div>場景圖片暫時無法顯示，仍可繼續練習說故事喔！</div>';
    wrap.appendChild(fb);
  };

  if (!src) {
    showFallback();
    return wrap;
  }

  const img = document.createElement("img");
  img.src = src;
  img.alt = alt || "故事場景圖";
  img.addEventListener("error", showFallback);
  wrap.appendChild(img);
  return wrap;
}

function createRoleLegend() {
  const bar = document.createElement("div");
  bar.className = "nr-legend-bar";
  bar.dataset.blockLegend = "true";
  for (const roleKey of ["who", "where", "what"]) {
    const info = BLOCK_ROLES[roleKey];
    const pill = document.createElement("span");
    pill.className = `nr-role-pill role-${roleKey}`;
    pill.dataset.legendRole = roleKey;
    pill.dataset.color = info.colorName;
    pill.textContent = `${info.icon} ${info.label}`;
    bar.appendChild(pill);
  }
  return bar;
}

function buildShuffledStep3Blocks(blocks) {
  const ans = blocks && blocks.answer ? blocks.answer : {};
  // 預設先給非標準順序（where → what → who），讓小朋友實際動手排出「誰 → 在哪裡 → 做什麼」
  return [
    { role: "where", text: ans.where || (blocks.where && blocks.where[0]) || "" },
    { role: "what", text: ans.what || (blocks.what && blocks.what[0]) || "" },
    { role: "who", text: ans.who || (blocks.who && blocks.who[0]) || "" },
  ];
}

function createNarrativeController() {
  let rootContainer = null;
  let modeCtx = null;
  let mounted = false;
  let abortController = null;

  let manifest = null;
  const sceneCache = new Map();

  // View state
  let view = "list"; // "list" | "play" | "settings"
  let returnViewAfterSettings = "list";
  let activeSceneId = null;
  let activeStep = 1; // 1..5
  let q1Index = 0;
  let q1SolvedCurrent = false;
  let stepSolved = { 1: false, 2: false, 3: false, 4: false, 5: false };
  let stepWrongStreak = 0;
  let showRetreatCard = false;
  let feedback = null; // { kind: "success" | "hint", text: string }

  // Step 3 state
  let step3Tray = [];
  let step3Slots = [null, null, null];

  // Step 4 state
  let step4Selected = { who: "", where: "", what: "" };
  let step4CompletedPasses = 0;

  // Step 5 state
  let recorder = null;
  let step5Recording = null; // { blob, mimeType, base64, objectUrl, durationMs }
  let step5IsRecording = false;
  let step5IsScoring = false;
  let step5ScoreOutcome = null; // { source: "gemini"|"parent", passed, result?, missingElements, message?, hintModeAfter? }
  let step5MissingRoles = [];
  let step5FallbackActive = false;
  let step5FallbackMessage = "";
  let step5RetreatReady = false;
  let step5MicNotice = "";
  let scorerTimeoutMs = DEFAULT_TIMEOUT_MS;

  // Settings view state
  let settingsDraftKey = "";
  let settingsTesting = false;
  let settingsStatus = null; // { kind: "success" | "hint" | "info", text: string }

  function getProgress() {
    return (modeCtx && modeCtx.progress) || (typeof window !== "undefined" ? window.AudreyProgress : null);
  }

  function cleanupRecorder() {
    if (recorder) {
      recorder.dispose();
      recorder = null;
    }
    step5IsRecording = false;
    step5Recording = null;
  }

  function resetStep5TransientState() {
    cleanupRecorder();
    step5IsScoring = false;
    step5ScoreOutcome = null;
    step5MissingRoles = [];
    step5RetreatReady = false;
    step5MicNotice = "";
    const hasKey = Boolean(getGeminiApiKey(getProgress()));
    step5FallbackActive = !hasKey;
    step5FallbackMessage = hasKey
      ? ""
      : "尚未設定 Gemini API Key，已自動啟用家長幫忙打氣模式，隨時都能練習自由說喔！";
  }

  async function fetchJson(url) {
    const res = await fetch(url, { signal: abortController ? abortController.signal : undefined });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.json();
  }

  async function loadManifest() {
    if (manifest) return manifest;
    manifest = await fetchJson("narrative/manifest.json");
    return manifest;
  }

  async function loadScene(sceneId) {
    if (sceneCache.has(sceneId)) return sceneCache.get(sceneId);
    const m = await loadManifest();
    const entry = (m.scenes || []).find((s) => s.id === sceneId);
    const url = entry && entry.dataFile ? entry.dataFile : `narrative/${sceneId}/scene.json`;
    const data = await fetchJson(url);
    sceneCache.set(sceneId, data);
    return data;
  }

  function resetStepTransientState(scene, stepNum) {
    if (activeStep === 5 && stepNum !== 5) {
      cleanupRecorder();
    }
    activeStep = stepNum;
    stepWrongStreak = 0;
    showRetreatCard = false;
    feedback = null;
    if (stepNum === 1) {
      q1Index = 0;
      q1SolvedCurrent = false;
    } else if (stepNum === 3 && scene) {
      step3Tray = buildShuffledStep3Blocks(scene.blocks);
      step3Slots = [null, null, null];
    } else if (stepNum === 4) {
      step4Selected = { who: "", where: "", what: "" };
    } else if (stepNum === 5) {
      resetStep5TransientState();
    }
  }

  function openSettingsView(fromView) {
    stopSpeaking();
    if (step5IsRecording) {
      cleanupRecorder();
    }
    returnViewAfterSettings = fromView || view || "list";
    settingsDraftKey = getGeminiApiKey(getProgress());
    settingsTesting = false;
    settingsStatus = null;
    view = "settings";
    renderSettingsView();
  }

  function closeSettingsView() {
    stopSpeaking();
    view = returnViewAfterSettings === "play" && activeSceneId ? "play" : "list";
    if (view === "play") {
      if (activeStep === 5) {
        const hasKey = Boolean(getGeminiApiKey(getProgress()));
        if (hasKey && !step5ScoreOutcome) {
          step5FallbackActive = false;
          step5FallbackMessage = "";
        } else if (!hasKey) {
          step5FallbackActive = true;
          step5FallbackMessage = "尚未設定 Gemini API Key，已自動啟用家長幫忙打氣模式！";
        }
      }
      renderPlayView();
    } else {
      renderListView();
    }
  }

  function renderLoading() {
    if (!mounted || !rootContainer) return;
    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "narrative-root";
    const box = document.createElement("div");
    box.className = "nr-task-pane";
    box.style.textAlign = "center";
    box.textContent = "正在載入看圖說故事場景…";
    root.appendChild(box);
    rootContainer.appendChild(root);
  }

  function renderError() {
    if (!mounted || !rootContainer) return;
    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "narrative-root";
    const box = document.createElement("div");
    box.className = "nr-task-pane";
    box.style.alignItems = "center";
    const p = document.createElement("p");
    p.textContent = "暫時載入不到場景清單，請再試一次。";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nr-btn nr-btn-primary";
    btn.textContent = "🔄 重新載入";
    btn.addEventListener("click", () => boot());
    box.appendChild(p);
    box.appendChild(btn);
    root.appendChild(box);
    rootContainer.appendChild(root);
  }

  function renderListView() {
    if (!mounted || !rootContainer || !manifest) return;
    stopSpeaking();
    cleanupRecorder();
    rootContainer.innerHTML = "";

    const root = document.createElement("div");
    root.className = "narrative-root";
    root.dataset.narrativeView = "list";

    const hero = document.createElement("div");
    hero.className = "nr-hero";
    const heroLeft = document.createElement("div");
    heroLeft.className = "nr-hero-left";
    const h2 = document.createElement("h2");
    h2.className = "nr-hero-title";
    h2.textContent = "🖼️ 看圖說故事（階梯 1～5）";
    const sub = document.createElement("p");
    sub.className = "nr-hero-sub";
    sub.textContent = "階梯 1～4 離線熱身：選擇題 → 選句子 → 句子積木 → 詞庫填空；完成階梯 4 解鎖階梯 5 自由說！";
    heroLeft.appendChild(h2);
    heroLeft.appendChild(sub);
    heroLeft.appendChild(createRoleLegend());

    const heroRight = document.createElement("div");
    heroRight.className = "nr-hero-actions";
    const settingsBtn = document.createElement("button");
    settingsBtn.type = "button";
    settingsBtn.className = "nr-btn nr-btn-settings";
    settingsBtn.dataset.action = "open-settings";
    const hasKey = Boolean(getGeminiApiKey(getProgress()));
    settingsBtn.textContent = hasKey ? "⚙️ 自由說設定（已設 Key）" : "⚙️ 自由說設定";
    settingsBtn.addEventListener("click", () => openSettingsView("list"));
    heroRight.appendChild(settingsBtn);

    hero.appendChild(heroLeft);
    hero.appendChild(heroRight);
    root.appendChild(hero);

    const grid = document.createElement("div");
    grid.className = "nr-scene-grid";
    const progress = getProgress();

    for (const item of manifest.scenes || []) {
      const rec = getNarrativeRecord(item.id, progress);
      const step5Open = isStep5Unlocked(rec);

      const card = document.createElement("article");
      card.className = "nr-scene-card";
      card.dataset.sceneId = item.id;
      card.dataset.sceneStep = String(rec.step);
      card.dataset.scenePasses = String(rec.passes);
      card.dataset.step5Unlocked = String(step5Open);
      card.dataset.step5Streak = String(rec.step5Streak);

      const thumb = document.createElement("div");
      thumb.className = "nr-scene-thumb";
      thumb.appendChild(createSafeSceneImage(item.image, item.title));

      const body = document.createElement("div");
      body.className = "nr-scene-body";

      const title = document.createElement("h3");
      title.className = "nr-scene-title";
      title.textContent = item.title;

      const stats = document.createElement("div");
      stats.className = "nr-scene-stats";
      const stepBadge = document.createElement("span");
      stepBadge.className = "nr-stat-badge";
      stepBadge.dataset.badgeStep = String(rec.step);
      stepBadge.textContent = `目前階梯：第 ${rec.step} 階 / 5`;

      const passBadge = document.createElement("span");
      passBadge.className = "nr-stat-badge is-pass";
      passBadge.dataset.badgePasses = String(rec.passes);
      passBadge.textContent = `通關次數：${rec.passes} 次`;

      stats.appendChild(stepBadge);
      stats.appendChild(passBadge);

      if (rec.step5Passes > 0) {
        const s5Badge = document.createElement("span");
        s5Badge.className = "nr-stat-badge is-step5";
        s5Badge.dataset.badgeStep5Passes = String(rec.step5Passes);
        s5Badge.textContent = `🎙️ 自由說達標：${rec.step5Passes} 次`;
        stats.appendChild(s5Badge);
      }

      const btnGroup = document.createElement("div");
      btnGroup.className = "nr-card-actions";

      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "nr-btn nr-btn-primary";
      startBtn.dataset.openScene = item.id;
      startBtn.textContent = rec.passes > 0 ? "🔄 再說一次故事" : `▶ 從第 ${rec.step} 階開始`;
      startBtn.addEventListener("click", () => openScene(item.id));
      btnGroup.appendChild(startBtn);

      if (step5Open) {
        const step5Btn = document.createElement("button");
        step5Btn.type = "button";
        step5Btn.className = "nr-btn nr-btn-step5";
        step5Btn.dataset.openStep5 = item.id;
        step5Btn.textContent = "🎙️ 直接進階梯 5（自由說）";
        step5Btn.addEventListener("click", () => openScene(item.id, 5));
        btnGroup.appendChild(step5Btn);
      }

      body.appendChild(title);
      body.appendChild(stats);
      body.appendChild(btnGroup);

      card.appendChild(thumb);
      card.appendChild(body);
      grid.appendChild(card);
    }

    root.appendChild(grid);
    applyZhuyinTree(root);
    rootContainer.appendChild(root);
  }

  function renderSettingsView() {
    if (!mounted || !rootContainer) return;
    rootContainer.innerHTML = "";

    const root = document.createElement("div");
    root.className = "narrative-root";
    root.dataset.narrativeView = "settings";

    const bar = document.createElement("div");
    bar.className = "nr-player-bar";

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "nr-btn";
    backBtn.dataset.action = "close-settings";
    backBtn.textContent = returnViewAfterSettings === "play" ? "⬅️ 返回說故事" : "⬅️ 回到場景清單";
    backBtn.addEventListener("click", () => closeSettingsView());

    const titlePill = document.createElement("span");
    titlePill.className = "nr-stat-badge is-step5";
    titlePill.textContent = "⚙️ 階梯 5 自由說設定（家長專區）";

    bar.appendChild(backBtn);
    bar.appendChild(titlePill);
    root.appendChild(bar);

    const panel = document.createElement("section");
    panel.className = "nr-settings-card";
    panel.dataset.settingsPanel = "true";

    const heading = document.createElement("h2");
    heading.className = "nr-settings-title";
    heading.textContent = "🔑 Google Gemini API Key 設定";

    const savedKey = getGeminiApiKey(getProgress());
    const keyStateBadge = document.createElement("div");
    keyStateBadge.className = `nr-key-status ${savedKey ? "is-set" : "is-empty"}`;
    keyStateBadge.dataset.keyStatus = savedKey ? "configured" : "empty";
    keyStateBadge.textContent = savedKey
      ? `✅ 目前已設定本機 API Key（預設模型：${DEFAULT_GEMINI_MODEL}）`
      : "ℹ️ 目前尚未設定 API Key，階梯 5 將自動使用「家長幫忙打氣」備援模式。";

    const desc = document.createElement("p");
    desc.className = "nr-settings-desc";
    desc.textContent =
      "設定 Gemini API Key 後，階梯 5 自由說就能由 Gemini 聆聽 Audrey 的錄音並給予正向回饋與提示；不設定也完全不影響練習，會自動切換為家長備援按鈕。";

    const field = document.createElement("div");
    field.className = "nr-settings-field";

    const label = document.createElement("label");
    label.className = "nr-settings-label";
    label.htmlFor = "nrGeminiKeyInput";
    label.textContent = "Google Gemini API Key（僅存於這台裝置的瀏覽器 localStorage）：";

    const input = document.createElement("input");
    input.id = "nrGeminiKeyInput";
    input.type = "password";
    input.className = "nr-settings-input";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "請貼上您的 Google Gemini API Key";
    input.dataset.settingsInput = "gemini-key";
    input.value = settingsDraftKey;
    input.addEventListener("input", (e) => {
      settingsDraftKey = e.target.value;
    });

    field.appendChild(label);
    field.appendChild(input);

    const actions = document.createElement("div");
    actions.className = "nr-actions-row";

    const testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "nr-btn nr-btn-primary";
    testBtn.dataset.action = "test-gemini-key";
    testBtn.disabled = settingsTesting;
    testBtn.textContent = settingsTesting ? "⏳ 測試連線中…" : "🔌 測試連線";
    testBtn.addEventListener("click", async () => {
      const candidateKey = String(settingsDraftKey || "").trim();
      settingsTesting = true;
      settingsStatus = { kind: "info", text: "⏳ 正在測試與 Gemini API 的連線…" };
      renderSettingsView();

      const res = await testGeminiConnection(candidateKey, {
        model: DEFAULT_GEMINI_MODEL,
        timeoutMs: scorerTimeoutMs,
      });

      if (!mounted || view !== "settings") return;
      settingsTesting = false;
      if (res.ok) {
        setGeminiApiKey(candidateKey, getProgress());
        settingsDraftKey = candidateKey;
        settingsStatus = { kind: "success", text: sanitizePositiveText(res.message) };
      } else {
        settingsStatus = { kind: "hint", text: sanitizePositiveText(res.message) };
      }
      renderSettingsView();
    });

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "nr-btn nr-btn-success";
    saveBtn.dataset.action = "save-gemini-key";
    saveBtn.disabled = settingsTesting;
    saveBtn.textContent = "💾 儲存 Key";
    saveBtn.addEventListener("click", () => {
      const candidateKey = String(settingsDraftKey || "").trim();
      if (!candidateKey) {
        settingsStatus = { kind: "hint", text: "請先輸入 API Key 再按儲存喔！" };
        renderSettingsView();
        return;
      }
      setGeminiApiKey(candidateKey, getProgress());
      settingsDraftKey = candidateKey;
      settingsStatus = { kind: "success", text: "✅ 已將 API Key 儲存於本機裝置，建議點擊「測試連線」確認可用。" };
      renderSettingsView();
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "nr-btn";
    clearBtn.dataset.action = "clear-gemini-key";
    clearBtn.disabled = settingsTesting;
    clearBtn.textContent = "🗑️ 清除 Key";
    clearBtn.addEventListener("click", () => {
      clearGeminiApiKey(getProgress());
      settingsDraftKey = "";
      settingsStatus = {
        kind: "info",
        text: "🗑️ 已清除本機 Gemini API Key，階梯 5 將自動切換為家長備援按鈕模式。",
      };
      renderSettingsView();
    });

    actions.appendChild(testBtn);
    actions.appendChild(saveBtn);
    actions.appendChild(clearBtn);

    const securityBox = document.createElement("div");
    securityBox.className = "nr-security-box";
    securityBox.dataset.securityReminder = "true";
    securityBox.innerHTML = [
      "<strong>🔒 安全與隱私提醒（請家長留意）</strong>",
      "<ul>",
      "<li><strong>HTTPS Referrer 限制</strong>：請於 Google AI Studio / Google Cloud Console 將此 API Key 加上「網站限制（HTTP referrers）」為 <code>https://aldrichung.github.io/*</code>，並設定合理的每日使用配額。</li>",
      "<li><strong>僅存本機不外洩</strong>：Key 只存於本裝置瀏覽器 <code>localStorage</code>，透過官方 <code>x-goog-api-key</code> HTTP Header 傳送，絕不寫入網址或主控台，匯出進度時亦預設自動排除。</li>",
      `<li><strong>模型與錄音隱私</strong>：評分採用最新 <code>${DEFAULT_GEMINI_MODEL}</code>（備選 <code>${FALLBACK_GEMINI_MODEL}</code>）Interactions API 並設定 <code>store: false</code>；錄音僅暫存於本機供回放，離開頁面即自動釋放。</li>`,
      "</ul>",
    ].join("");

    panel.appendChild(heading);
    panel.appendChild(keyStateBadge);
    panel.appendChild(desc);
    panel.appendChild(field);
    panel.appendChild(actions);

    if (settingsStatus) {
      const statusBox = document.createElement("div");
      statusBox.className = `nr-feedback ${
        settingsStatus.kind === "success" ? "is-success" : "is-hint"
      }`;
      statusBox.dataset.settingsTestResult = settingsStatus.kind;
      statusBox.textContent = settingsStatus.text;
      panel.appendChild(statusBox);
    }

    panel.appendChild(securityBox);
    root.appendChild(panel);
    rootContainer.appendChild(root);
  }

  async function openScene(sceneId, requestedStep = null) {
    stopSpeaking();
    cleanupRecorder();
    renderLoading();
    try {
      const scene = await loadScene(sceneId);
      if (!mounted) return;
      activeSceneId = sceneId;
      view = "play";
      const rec = getNarrativeRecord(sceneId, getProgress());
      const step5Open = isStep5Unlocked(rec);
      const initialStep =
        requestedStep === 5 && step5Open
          ? 5
          : typeof requestedStep === "number"
          ? requestedStep
          : rec.step;

      stepSolved = {
        1: rec.step > 1 || step5Open,
        2: rec.step > 2 || step5Open,
        3: rec.step > 3 || step5Open,
        4: step5Open && initialStep === 5,
        5: false,
      };
      step4CompletedPasses = rec.passes;
      resetStepTransientState(scene, initialStep);
      renderPlayView();
    } catch (_) {
      renderError();
    }
  }

  function renderFeedbackAndRetreat(parent, scene) {
    if (feedback) {
      const fb = document.createElement("div");
      fb.className = `nr-feedback ${feedback.kind === "success" ? "is-success" : "is-hint"}`;
      fb.dataset.feedbackKind = feedback.kind;
      fb.textContent = sanitizePositiveText(feedback.text);
      parent.appendChild(fb);
    }

    if (showRetreatCard && activeStep > 1 && activeStep <= 4) {
      const targetPrev = activeStep - 1;
      const card = document.createElement("div");
      card.className = "nr-retreat-card";
      card.dataset.stepDownPrompt = "true";

      const txt = document.createElement("p");
      txt.className = "nr-retreat-text";
      txt.textContent = `💛 沒關係喔！我們可以先退回「階梯 ${targetPrev}」輕鬆熱身，等更有信心再回來挑戰！`;

      const row = document.createElement("div");
      row.className = "nr-actions-row";

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "nr-btn nr-btn-retreat";
      downBtn.dataset.action = "step-down";
      downBtn.textContent = `⬅️ 退回階梯 ${targetPrev} 練習`;
      downBtn.addEventListener("click", () => {
        const updated = stepDownNarrative(scene.id, activeStep, getProgress());
        const nextStep = updated ? updated.step : targetPrev;
        stepSolved[activeStep] = false;
        resetStepTransientState(scene, nextStep);
        renderPlayView();
      });

      const keepBtn = document.createElement("button");
      keepBtn.type = "button";
      keepBtn.className = "nr-btn";
      keepBtn.dataset.action = "keep-trying";
      keepBtn.textContent = "💪 我想再試一次";
      keepBtn.addEventListener("click", () => {
        showRetreatCard = false;
        stepWrongStreak = 0;
        renderPlayView();
      });

      row.appendChild(downBtn);
      row.appendChild(keepBtn);
      card.appendChild(txt);
      card.appendChild(row);
      parent.appendChild(card);
    }
  }

  function recordMiss() {
    stepWrongStreak += 1;
    if (activeStep > 1 && activeStep <= 4 && stepWrongStreak >= STEP_DOWN_THRESHOLD) {
      showRetreatCard = true;
    }
  }

  function renderPlayView() {
    if (!mounted || !rootContainer || !activeSceneId) return;
    const scene = sceneCache.get(activeSceneId);
    if (!scene) {
      renderListView();
      return;
    }

    const rec = getNarrativeRecord(scene.id, getProgress());
    const step5Open = isStep5Unlocked(rec) || stepSolved[4] || activeStep === 5;

    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "narrative-root";
    root.dataset.narrativeView = "play";
    root.dataset.activeScene = scene.id;
    root.dataset.activeStep = String(activeStep);

    // 頂部導覽與 1~5 階梯列
    const bar = document.createElement("div");
    bar.className = "nr-player-bar";

    const navLeft = document.createElement("div");
    navLeft.className = "nr-bar-group";

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "nr-btn";
    backBtn.dataset.action = "back-to-scenes";
    backBtn.textContent = "⬅️ 場景清單";
    backBtn.addEventListener("click", () => {
      stopSpeaking();
      cleanupRecorder();
      view = "list";
      renderListView();
    });
    navLeft.appendChild(backBtn);

    const settingsBtn = document.createElement("button");
    settingsBtn.type = "button";
    settingsBtn.className = "nr-btn nr-btn-settings";
    settingsBtn.dataset.action = "open-settings";
    settingsBtn.textContent = "⚙️ 自由說設定";
    settingsBtn.addEventListener("click", () => openSettingsView("play"));
    navLeft.appendChild(settingsBtn);

    bar.appendChild(navLeft);

    const stepper = document.createElement("div");
    stepper.className = "nr-stepper";
    for (const st of STEP_META) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "nr-step-pill";
      const isLockedStep5 = st.step === 5 && !step5Open;
      if (activeStep === st.step) pill.classList.add("active");
      else if (stepSolved[st.step]) pill.classList.add("done");
      if (isLockedStep5) pill.classList.add("is-locked");
      pill.dataset.stepTab = String(st.step);
      pill.disabled = isLockedStep5;
      pill.textContent = isLockedStep5
        ? `🔒 階梯 5・${st.label}`
        : `${st.icon} 階梯 ${st.step}・${st.label}`;
      pill.addEventListener("click", () => {
        if (isLockedStep5) return;
        stopSpeaking();
        resetStepTransientState(scene, st.step);
        renderPlayView();
      });
      stepper.appendChild(pill);
    }
    bar.appendChild(stepper);
    root.appendChild(bar);

    // 左圖右任務
    const spread = document.createElement("div");
    spread.className = "nr-spread";

    // 左側圖片卡
    const leftPane = document.createElement("section");
    leftPane.className = "nr-scene-pane";
    const sHead = document.createElement("div");
    sHead.className = "nr-scene-heading";
    const sTitle = document.createElement("h2");
    sTitle.append("🖼️ ", renderZhuyinText(scene.title, scene.titleChars || null));
    const passPill = document.createElement("span");
    passPill.className = "nr-stat-badge is-pass";
    passPill.textContent =
      activeStep === 5 ? `自由說達標 ${rec.step5Passes} 次` : `通關 ${rec.passes} 次`;
    sHead.appendChild(sTitle);
    sHead.appendChild(passPill);
    leftPane.appendChild(sHead);

    const frame = document.createElement("div");
    frame.className = "nr-image-frame";
    frame.appendChild(
      createSafeSceneImage(resolveSceneAsset(scene.id, scene.image), scene.title)
    );
    leftPane.appendChild(frame);

    if (scene.imageCredit || scene.imageLicense) {
      const credit = document.createElement("div");
      credit.className = "nr-credit-note";
      credit.textContent = `圖片來源：${scene.imageCredit || ""}（${scene.imageLicense || ""}）`;
      leftPane.appendChild(credit);
    }

    // 右側任務卡
    const rightPane = document.createElement("section");
    rightPane.className = "nr-task-pane";

    if (activeStep === 1) {
      renderStep1(rightPane, scene);
    } else if (activeStep === 2) {
      renderStep2(rightPane, scene);
    } else if (activeStep === 3) {
      renderStep3(rightPane, scene);
    } else if (activeStep === 4) {
      renderStep4(rightPane, scene);
    } else {
      renderStep5(rightPane, scene, rec);
    }

    spread.appendChild(leftPane);
    spread.appendChild(rightPane);
    root.appendChild(spread);
    applyZhuyinTree(root);
    rootContainer.appendChild(root);
  }

  function renderStep1(pane, scene) {
    const questions = Array.isArray(scene.q1) ? scene.q1 : [];
    const currentQ = questions[q1Index] || questions[0];

    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = `🔎 階梯 1：看圖選擇題（第 ${q1Index + 1} / ${questions.length} 題）`;
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽題目";
    speakBtn.addEventListener("click", () => speakText(currentQ ? currentQ.prompt : ""));
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    if (!currentQ) return;

    const prompt = document.createElement("p");
    prompt.className = "nr-prompt";
    prompt.textContent = currentQ.prompt;
    pane.appendChild(prompt);

    const optList = document.createElement("div");
    optList.className = "nr-options-list";
    (currentQ.options || []).forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nr-option-btn";
      if (q1SolvedCurrent && opt.correct) btn.classList.add("is-correct");
      btn.dataset.q1Option = String(idx);
      btn.dataset.isCorrect = String(Boolean(opt.correct));
      btn.textContent = opt.t;
      btn.addEventListener("click", () => {
        if (opt.correct) {
          q1SolvedCurrent = true;
          playChime(true);
          const isLastQ = q1Index >= questions.length - 1;
          if (isLastQ) {
            stepSolved[1] = true;
            advanceNarrativeStep(scene.id, 2, getProgress());
            feedback = { kind: "success", text: `🎉 答對了「${opt.t}」！階梯 1 全部完成，準備進階梯 2 囉！` };
          } else {
            feedback = { kind: "success", text: `🎉 答對了！就是「${opt.t}」喔！` };
          }
          speakText(feedback.text);
          renderPlayView();
        } else {
          btn.classList.add("is-tried");
          playChime(false);
          feedback = { kind: "hint", text: "💛 再仔細看看左邊的圖片喔！你可以再選一次！" };
          speakText(feedback.text);
          renderPlayView();
        }
      });
      optList.appendChild(btn);
    });
    pane.appendChild(optList);

    renderFeedbackAndRetreat(pane, scene);

    if (q1SolvedCurrent) {
      const actions = document.createElement("div");
      actions.className = "nr-actions-row";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "nr-btn nr-btn-primary";
      if (q1Index < questions.length - 1) {
        nextBtn.dataset.action = "q1-next";
        nextBtn.textContent = "下一題 ➡️";
        nextBtn.addEventListener("click", () => {
          q1Index += 1;
          q1SolvedCurrent = false;
          feedback = null;
          renderPlayView();
        });
      } else {
        nextBtn.dataset.nextStep = "2";
        nextBtn.textContent = "進入階梯 2：三句選一句 ➡️";
        nextBtn.addEventListener("click", () => {
          resetStepTransientState(scene, 2);
          renderPlayView();
        });
      }
      actions.appendChild(nextBtn);
      pane.appendChild(actions);
    }
  }

  function renderStep2(pane, scene) {
    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = "💬 階梯 2：三句選一句";
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽題目";
    speakBtn.addEventListener("click", () => speakText("看看左邊的圖片，哪一句話最符合這張圖呢？"));
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    const prompt = document.createElement("p");
    prompt.className = "nr-prompt";
    prompt.textContent = "哪一句話最符合這張圖片呢？";
    pane.appendChild(prompt);

    const list = document.createElement("div");
    list.className = "nr-options-list";

    (scene.sentenceChoice || []).forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "nr-option-row";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nr-option-btn";
      if (stepSolved[2] && item.correct) btn.classList.add("is-correct");
      btn.dataset.step2Option = String(idx);
      btn.dataset.isCorrect = String(Boolean(item.correct));
      btn.textContent = item.t;
      btn.addEventListener("click", () => {
        if (item.correct) {
          stepSolved[2] = true;
          stepWrongStreak = 0;
          showRetreatCard = false;
          advanceNarrativeStep(scene.id, 3, getProgress());
          feedback = { kind: "success", text: `🎉 太棒了！這張圖就是在說：「${item.t}」` };
          playChime(true);
          speakText(item.t);
          renderPlayView();
        } else {
          btn.classList.add("is-tried");
          recordMiss();
          feedback = { kind: "hint", text: "💛 再看看圖片裡有誰、在哪裡、在做什麼喔！再選一句試試看！" };
          playChime(false);
          speakText(feedback.text);
          renderPlayView();
        }
      });

      const listenBtn = document.createElement("button");
      listenBtn.type = "button";
      listenBtn.className = "nr-btn nr-btn-speak";
      listenBtn.setAttribute("aria-label", `朗讀選項 ${idx + 1}`);
      listenBtn.textContent = "🔊";
      listenBtn.addEventListener("click", () => speakText(item.t));

      row.appendChild(btn);
      row.appendChild(listenBtn);
      list.appendChild(row);
    });
    pane.appendChild(list);

    renderFeedbackAndRetreat(pane, scene);

    if (stepSolved[2]) {
      const actions = document.createElement("div");
      actions.className = "nr-actions-row";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "nr-btn nr-btn-primary";
      nextBtn.dataset.nextStep = "3";
      nextBtn.textContent = "進入階梯 3：句子積木 ➡️";
      nextBtn.addEventListener("click", () => {
        resetStepTransientState(scene, 3);
        renderPlayView();
      });
      actions.appendChild(nextBtn);
      pane.appendChild(actions);
    }
  }

  function renderStep3(pane, scene) {
    if (!step3Tray.length) {
      step3Tray = buildShuffledStep3Blocks(scene.blocks);
    }

    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = "🧱 階梯 3：句子積木排序";
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽題目";
    speakBtn.addEventListener("click", () => speakText("請照順序把積木排起來：誰、在哪裡、做什麼！"));
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    pane.appendChild(createRoleLegend());

    const prompt = document.createElement("p");
    prompt.className = "nr-prompt";
    prompt.textContent = "點一點下面的三色積木，照順序排成完整句子！（點格子可以把積木拿下來）";
    pane.appendChild(prompt);

    const slotRoleOrder = ["who", "where", "what"];
    const slotsRow = document.createElement("div");
    slotsRow.className = "nr-slots-row";
    slotsRow.dataset.step3Slots = "true";

    slotRoleOrder.forEach((expectedRole, idx) => {
      const expectedMeta = BLOCK_ROLES[expectedRole];
      const placed = step3Slots[idx];
      const slotBtn = document.createElement("button");
      slotBtn.type = "button";
      slotBtn.className = `nr-slot slot-${expectedRole}`;
      slotBtn.dataset.slotIndex = String(idx);
      slotBtn.dataset.expectedRole = expectedRole;
      slotBtn.dataset.expectedColor = expectedMeta.colorName;

      if (placed) {
        slotBtn.classList.add("is-filled", `filled-${placed.role}`);
        slotBtn.dataset.placedRole = placed.role;
      }

      const tag = document.createElement("span");
      tag.className = "nr-slot-role-tag";
      tag.textContent = expectedMeta.slotHint;

      const val = document.createElement("span");
      val.className = "nr-slot-value";
      val.textContent = placed ? `${BLOCK_ROLES[placed.role].icon} ${placed.text}` : "點積木放入";

      slotBtn.appendChild(tag);
      slotBtn.appendChild(val);

      slotBtn.addEventListener("click", () => {
        if (!step3Slots[idx] || stepSolved[3]) return;
        step3Slots[idx] = null;
        feedback = null;
        renderPlayView();
      });

      slotsRow.appendChild(slotBtn);
    });
    pane.appendChild(slotsRow);

    const tray = document.createElement("div");
    tray.className = "nr-tray";
    tray.dataset.step3Tray = "true";

    step3Tray.forEach((blk) => {
      const meta = BLOCK_ROLES[blk.role];
      const isPlaced = step3Slots.some((s) => s && s.role === blk.role);
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = `nr-block-tile role-${blk.role}${isPlaced ? " is-used" : ""}`;
      tile.dataset.blockRole = blk.role;
      tile.dataset.blockColor = meta.colorName;
      tile.disabled = isPlaced || stepSolved[3];

      const mainTxt = document.createElement("span");
      mainTxt.textContent = `${meta.icon} ${blk.text}`;
      const subTxt = document.createElement("span");
      subTxt.className = "nr-block-sub";
      subTxt.textContent = meta.label;

      tile.appendChild(mainTxt);
      tile.appendChild(subTxt);

      tile.addEventListener("click", () => {
        const emptyIdx = step3Slots.findIndex((s) => s === null);
        if (emptyIdx === -1) return;
        step3Slots[emptyIdx] = { role: blk.role, text: blk.text };
        feedback = null;
        renderPlayView();
      });

      tray.appendChild(tile);
    });
    pane.appendChild(tray);

    const allFilled = step3Slots.every((s) => s !== null);
    const controls = document.createElement("div");
    controls.className = "nr-actions-row";

    if (!stepSolved[3]) {
      const checkBtn = document.createElement("button");
      checkBtn.type = "button";
      checkBtn.className = "nr-btn nr-btn-primary";
      checkBtn.dataset.action = "check-step3";
      checkBtn.disabled = !allFilled;
      checkBtn.textContent = "✅ 檢查句子順序";
      checkBtn.addEventListener("click", () => {
        const roles = step3Slots.map((s) => (s ? s.role : ""));
        const result = evaluateStep3Order(roles);
        if (result.ok) {
          stepSolved[3] = true;
          stepWrongStreak = 0;
          showRetreatCard = false;
          advanceNarrativeStep(scene.id, 4, getProgress());
          const sentence = composeNarrativeSentence(
            step3Slots[0].text,
            step3Slots[1].text,
            step3Slots[2].text
          );
          feedback = { kind: "success", text: `🎉 ${result.praise}「${sentence}」` };
          playChime(true);
          speakText(sentence);
          renderPlayView();
        } else {
          recordMiss();
          feedback = { kind: "hint", text: `💡 ${result.hint}` };
          playChime(false);
          speakText(result.hint);
          renderPlayView();
        }
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "nr-btn";
      resetBtn.dataset.action = "reset-step3";
      resetBtn.textContent = "🔄 重新排";
      resetBtn.addEventListener("click", () => {
        step3Slots = [null, null, null];
        feedback = null;
        renderPlayView();
      });

      controls.appendChild(checkBtn);
      controls.appendChild(resetBtn);
    } else {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "nr-btn nr-btn-primary";
      nextBtn.dataset.nextStep = "4";
      nextBtn.textContent = "進入階梯 4：詞庫填空 ➡️";
      nextBtn.addEventListener("click", () => {
        resetStepTransientState(scene, 4);
        renderPlayView();
      });
      controls.appendChild(nextBtn);
    }

    pane.appendChild(controls);
    renderFeedbackAndRetreat(pane, scene);
  }

  function renderStep4(pane, scene) {
    const blocks = scene.blocks || { who: [], where: [], what: [], answer: {} };

    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = "✏️ 階梯 4：詞庫填空說故事";
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽提示";
    speakBtn.addEventListener("click", () => speakText("請從詞庫選出誰、在哪裡、做什麼，填出完整的句子喔！"));
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    const preview = document.createElement("div");
    preview.className = "nr-fill-sentence";
    preview.dataset.fillPreview = "true";

    const chipWho = document.createElement("span");
    chipWho.className = "nr-blank-chip role-who";
    chipWho.dataset.blankRole = "who";
    chipWho.textContent = step4Selected.who || "___（誰）";

    const chipWhere = document.createElement("span");
    chipWhere.className = "nr-blank-chip role-where";
    chipWhere.dataset.blankRole = "where";
    chipWhere.textContent = step4Selected.where || "___（在哪裡）";

    const chipWhat = document.createElement("span");
    chipWhat.className = "nr-blank-chip role-what";
    chipWhat.dataset.blankRole = "what";
    chipWhat.textContent = step4Selected.what || "___（做什麼）";

    preview.appendChild(chipWho);
    preview.append(" ");
    preview.appendChild(chipWhere);
    preview.append(" ");
    preview.appendChild(chipWhat);
    preview.append("。");
    pane.appendChild(preview);

    for (const roleKey of ["who", "where", "what"]) {
      const meta = BLOCK_ROLES[roleKey];
      const group = document.createElement("div");
      group.className = "nr-wordbank-group";

      const lbl = document.createElement("div");
      lbl.className = "nr-wordbank-label";
      lbl.textContent = `${meta.icon} 選「${meta.label}」：`;
      group.appendChild(lbl);

      const row = document.createElement("div");
      row.className = "nr-wordbank-row";

      (blocks[roleKey] || []).forEach((word) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `nr-word-choice role-${roleKey}${step4Selected[roleKey] === word ? " is-selected" : ""}`;
        btn.dataset.fillRole = roleKey;
        btn.dataset.fillValue = word;
        btn.disabled = stepSolved[4];
        btn.textContent = word;
        btn.addEventListener("click", () => {
          step4Selected[roleKey] = word;
          feedback = null;
          renderPlayView();
        });
        row.appendChild(btn);
      });

      group.appendChild(row);
      pane.appendChild(group);
    }

    const allChosen = Boolean(step4Selected.who && step4Selected.where && step4Selected.what);

    if (!stepSolved[4]) {
      const actions = document.createElement("div");
      actions.className = "nr-actions-row";
      const submitBtn = document.createElement("button");
      submitBtn.type = "button";
      submitBtn.className = "nr-btn nr-btn-primary";
      submitBtn.dataset.action = "check-step4";
      submitBtn.disabled = !allChosen;
      submitBtn.textContent = "✅ 完成填空！";
      submitBtn.addEventListener("click", () => {
        const result = evaluateStep4Fill(step4Selected, blocks.answer);
        if (result.ok) {
          stepSolved[4] = true;
          stepWrongStreak = 0;
          showRetreatCard = false;
          const updated = recordNarrativePass(scene.id, getProgress());
          step4CompletedPasses = updated ? updated.passes : step4CompletedPasses + 1;
          const sentence = composeNarrativeSentence(
            step4Selected.who,
            step4Selected.where,
            step4Selected.what
          );
          feedback = { kind: "success", text: `🎉 ${result.praise}` };
          playChime(true);
          speakText(`太棒了！${sentence}`);
          renderPlayView();
        } else {
          recordMiss();
          feedback = { kind: "hint", text: `💛 ${result.hint}` };
          playChime(false);
          speakText(result.hint);
          renderPlayView();
        }
      });
      actions.appendChild(submitBtn);
      pane.appendChild(actions);
    }

    renderFeedbackAndRetreat(pane, scene);

    if (stepSolved[4]) {
      const sentence = composeNarrativeSentence(
        step4Selected.who,
        step4Selected.where,
        step4Selected.what
      );
      const celeb = document.createElement("div");
      celeb.className = "nr-celebration";
      celeb.dataset.narrativeCompleted = "true";

      const emoji = document.createElement("div");
      emoji.style.fontSize = "2.6rem";
      emoji.textContent = "🏆🌟🎉";

      const cTitle = document.createElement("h3");
      cTitle.style.margin = "0";
      cTitle.textContent = `恭喜完成階梯 1～4！累計通關 ${step4CompletedPasses} 次！`;

      const sentBox = document.createElement("div");
      sentBox.className = "nr-celebration-sentence";
      sentBox.textContent = sentence;

      const actions = document.createElement("div");
      actions.className = "nr-actions-row";
      actions.style.justifyContent = "center";

      const toStep5Btn = document.createElement("button");
      toStep5Btn.type = "button";
      toStep5Btn.className = "nr-btn nr-btn-primary";
      toStep5Btn.dataset.nextStep = "5";
      toStep5Btn.textContent = "🎙️ 挑戰階梯 5：自由說故事 ➡️";
      toStep5Btn.addEventListener("click", () => {
        resetStepTransientState(scene, 5);
        renderPlayView();
      });

      const backListBtn = document.createElement("button");
      backListBtn.type = "button";
      backListBtn.className = "nr-btn nr-btn-success";
      backListBtn.dataset.action = "finish-to-scenes";
      backListBtn.textContent = "🖼️ 回到場景清單";
      backListBtn.addEventListener("click", () => {
        stopSpeaking();
        view = "list";
        renderListView();
      });

      const replayBtn = document.createElement("button");
      replayBtn.type = "button";
      replayBtn.className = "nr-btn";
      replayBtn.textContent = "🔄 從階梯 1 再練一次";
      replayBtn.addEventListener("click", () => {
        stepSolved = { 1: false, 2: false, 3: false, 4: false, 5: false };
        resetStepTransientState(scene, 1);
        renderPlayView();
      });

      actions.appendChild(toStep5Btn);
      actions.appendChild(backListBtn);
      actions.appendChild(replayBtn);

      celeb.appendChild(emoji);
      celeb.appendChild(cTitle);
      celeb.appendChild(sentBox);
      celeb.appendChild(actions);
      pane.appendChild(celeb);
    }
  }

  function handleStep5Pass(scene, outcome) {
    const updated = recordStep5Pass(scene.id, getProgress());
    stepSolved[5] = true;
    step5MissingRoles = outcome.missingElements || [];
    step5RetreatReady = false;
    step5ScoreOutcome = {
      ...outcome,
      passed: true,
      streakAfter: updated ? updated.step5Streak : 1,
      hintModeAfter: updated ? updated.hintMode : STEP5_HINT_MODES.CARDS,
    };
    playChime(true);
    const cheer =
      outcome.result && outcome.result.encouragement
        ? outcome.result.encouragement
        : "太棒了！你用自己的話說出完整又生動的故事囉！";
    speakText(sanitizePositiveText(cheer));
    renderPlayView();
  }

  function handleStep5Miss(scene, outcome) {
    recordStep5Miss(scene.id, getProgress());
    stepSolved[5] = false;
    step5MissingRoles =
      outcome.missingElements && outcome.missingElements.length
        ? outcome.missingElements
        : ["who", "where", "what"];
    step5RetreatReady = true;
    step5ScoreOutcome = {
      ...outcome,
      passed: false,
      streakAfter: 0,
      hintModeAfter: STEP5_HINT_MODES.CARDS,
    };
    playChime(false);
    const gentle =
      outcome.result && outcome.result.hint
        ? outcome.result.hint
        : "你很勇敢開口說故事喔！我們先回到階梯 4 熱身一下，再回來自由說！";
    speakText(sanitizePositiveText(gentle));
    renderPlayView();
  }

  async function startStep5Recording(scene) {
    stopSpeaking();
    step5ScoreOutcome = null;
    step5MissingRoles = [];
    step5RetreatReady = false;
    step5MicNotice = "";

    cleanupRecorder();
    recorder = createNarrativeRecorder({
      maxDurationMs: 25000,
      onAutoStop: (recResult) => {
        if (!mounted || view !== "play" || activeStep !== 5) return;
        step5IsRecording = false;
        if (recResult && recResult.ok) {
          step5Recording = recResult;
        }
        renderPlayView();
      },
    });

    const started = await recorder.start();
    if (!mounted || view !== "play" || activeStep !== 5) return;
    if (started.ok) {
      step5IsRecording = true;
    } else {
      step5IsRecording = false;
      step5MicNotice = sanitizePositiveText(started.message);
      step5FallbackActive = true;
      step5FallbackMessage = sanitizePositiveText(started.message);
    }
    renderPlayView();
  }

  async function stopStep5Recording() {
    if (!recorder || !step5IsRecording) return;
    const recResult = await recorder.stop();
    if (!mounted || view !== "play" || activeStep !== 5) return;
    step5IsRecording = false;
    if (recResult && recResult.ok) {
      step5Recording = recResult;
    }
    renderPlayView();
  }

  async function submitStep5GeminiScore(scene) {
    if (!step5Recording || !step5Recording.base64) {
      step5MicNotice = "請先錄一段語音，或直接使用家長幫忙打氣按鈕喔！";
      renderPlayView();
      return;
    }

    const apiKey = getGeminiApiKey(getProgress());
    if (!apiKey) {
      step5FallbackActive = true;
      step5FallbackMessage = "尚未設定 Gemini API Key，已自動切換為家長幫忙打氣模式！";
      renderPlayView();
      return;
    }

    step5IsScoring = true;
    step5ScoreOutcome = null;
    step5MissingRoles = [];
    step5RetreatReady = false;
    renderPlayView();

    const scored = await scoreNarrativeRecording({
      apiKey,
      audioBase64: step5Recording.base64,
      mimeType: step5Recording.mimeType,
      rubric: scene.rubric || {},
      model: DEFAULT_GEMINI_MODEL,
      timeoutMs: scorerTimeoutMs,
    });

    if (!mounted || view !== "play" || activeStep !== 5) return;
    step5IsScoring = false;

    if (!scored.ok || scored.fallbackToParent) {
      step5FallbackActive = true;
      step5FallbackMessage = sanitizePositiveText(
        scored.message || "已自動切換為家長幫忙打氣模式，請家長陪 Audrey 一起完成喔！"
      );
      step5ScoreOutcome = {
        source: "fallback-notice",
        reason: scored.reason,
        message: step5FallbackMessage,
      };
      renderPlayView();
      return;
    }

    if (scored.passed) {
      handleStep5Pass(scene, {
        source: "gemini",
        result: scored.result,
        hitCount: scored.hitCount,
        missingElements: scored.missingElements,
      });
    } else {
      handleStep5Miss(scene, {
        source: "gemini",
        result: scored.result,
        hitCount: scored.hitCount,
        missingElements: scored.missingElements,
      });
    }
  }

  function renderStep5Hints(pane, rec) {
    const hintMode = rec.hintMode || STEP5_HINT_MODES.CARDS;
    const hintWrap = document.createElement("div");
    hintWrap.className = "nr-step5-hints";
    hintWrap.dataset.step5Hints = "true";
    hintWrap.dataset.hintMode = hintMode;
    hintWrap.dataset.step5Streak = String(rec.step5Streak || 0);

    if (hintMode === STEP5_HINT_MODES.HIDDEN) {
      const banner = document.createElement("div");
      banner.className = "nr-hint-hidden-banner";
      banner.dataset.hintHidden = "true";
      banner.textContent = "🏆 太厲害了！連續達標後提示卡已完全隱藏，你可以自己看圖說故事囉！";
      hintWrap.appendChild(banner);
      pane.appendChild(hintWrap);
      return;
    }

    const hintLabel = document.createElement("div");
    hintLabel.className = "nr-step5-hint-caption";
    hintLabel.textContent =
      hintMode === STEP5_HINT_MODES.QUESTION_ONLY
        ? "🌟 連續 2 次達標！提示卡升級成「問號挑戰」，想想看三個小問題再開口說喔："
        : "💡 說話小幫手提示卡（試著說出其中至少 2 個並連成完整句子）：";
    hintWrap.appendChild(hintLabel);

    const cardsRow = document.createElement("div");
    cardsRow.className = "nr-hint-cards-row";

    for (const roleKey of ["who", "where", "what"]) {
      const meta = BLOCK_ROLES[roleKey];
      const isFlashing = step5MissingRoles.includes(roleKey);
      const card = document.createElement("div");
      card.className = `nr-hint-card role-${roleKey}${isFlashing ? " is-flashing" : ""}${
        hintMode === STEP5_HINT_MODES.QUESTION_ONLY ? " is-question-only" : ""
      }`;
      card.dataset.hintCard = roleKey;
      card.dataset.hintFlashing = String(isFlashing);
      if (hintMode === STEP5_HINT_MODES.QUESTION_ONLY) {
        card.dataset.hintQuestionOnly = "true";
        card.textContent = "？";
      } else {
        card.textContent = `${meta.icon} ${meta.question}`;
      }
      cardsRow.appendChild(card);
    }

    hintWrap.appendChild(cardsRow);
    pane.appendChild(hintWrap);
  }

  function renderStep5(pane, scene, rec) {
    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = "🎙️ 階梯 5：看圖自由說故事";
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽題目";
    speakBtn.addEventListener("click", () =>
      speakText("看著左邊的圖片，用你自己的話，說出一句完整的故事吧！")
    );
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    renderStep5Hints(pane, rec);

    // 錄音控制列
    const recBox = document.createElement("div");
    recBox.className = "nr-recorder-box";

    const recControls = document.createElement("div");
    recControls.className = "nr-actions-row";

    if (!step5IsRecording) {
      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "nr-btn nr-btn-record";
      startBtn.dataset.action = "step5-record-start";
      startBtn.disabled = step5IsScoring;
      startBtn.textContent = step5Recording ? "🔄 重新錄音" : "🎙️ 開始錄音說故事";
      startBtn.addEventListener("click", () => startStep5Recording(scene));
      recControls.appendChild(startBtn);
    } else {
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "nr-btn nr-btn-stop";
      stopBtn.dataset.action = "step5-record-stop";
      stopBtn.textContent = "⏹️ 說完了，停止錄音";
      stopBtn.addEventListener("click", () => stopStep5Recording());
      recControls.appendChild(stopBtn);

      const recIndicator = document.createElement("span");
      recIndicator.className = "nr-recording-pill";
      recIndicator.dataset.recordingActive = "true";
      recIndicator.textContent = "🔴 正在錄音中…請大聲說出圖片的故事！";
      recControls.appendChild(recIndicator);
    }

    if (step5Recording && !step5IsRecording) {
      const scoreBtn = document.createElement("button");
      scoreBtn.type = "button";
      scoreBtn.className = "nr-btn nr-btn-primary";
      scoreBtn.dataset.action = "step5-score-gemini";
      scoreBtn.disabled = step5IsScoring;
      scoreBtn.textContent = step5IsScoring ? "✨ 正在聽你說故事…" : "🤖 送出語音評分";
      scoreBtn.addEventListener("click", () => submitStep5GeminiScore(scene));
      recControls.appendChild(scoreBtn);
    }

    if (!step5FallbackActive && !step5IsScoring) {
      const showParentBtn = document.createElement("button");
      showParentBtn.type = "button";
      showParentBtn.className = "nr-btn";
      showParentBtn.dataset.action = "toggle-parent-fallback";
      showParentBtn.textContent = "👨‍👩‍👧 家長幫忙打氣";
      showParentBtn.addEventListener("click", () => {
        step5FallbackActive = true;
        step5FallbackMessage = "已切換為家長幫忙打氣模式，請聽完 Audrey 說故事後按下對應按鈕！";
        renderPlayView();
      });
      recControls.appendChild(showParentBtn);
    }

    recBox.appendChild(recControls);

    // 本機回放播放器
    if (step5Recording && step5Recording.objectUrl && !step5IsRecording) {
      const playbackWrap = document.createElement("div");
      playbackWrap.className = "nr-playback-wrap";
      const audioEl = document.createElement("audio");
      audioEl.controls = true;
      audioEl.src = step5Recording.objectUrl;
      audioEl.dataset.step5Playback = "true";
      const privNote = document.createElement("div");
      privNote.className = "nr-privacy-note";
      privNote.textContent = "🔒 錄音僅暫存於本機供回放，不會上傳保存至網路空間。";
      playbackWrap.appendChild(audioEl);
      playbackWrap.appendChild(privNote);
      recBox.appendChild(playbackWrap);
    }

    if (step5MicNotice) {
      const notice = document.createElement("div");
      notice.className = "nr-feedback is-hint";
      notice.textContent = sanitizePositiveText(step5MicNotice);
      recBox.appendChild(notice);
    }

    pane.appendChild(recBox);

    // Gemini 評分結果卡片
    if (step5ScoreOutcome && step5ScoreOutcome.source === "gemini" && step5ScoreOutcome.result) {
      const r = step5ScoreOutcome.result;
      const resultCard = document.createElement("div");
      resultCard.className = `nr-score-card ${step5ScoreOutcome.passed ? "is-pass" : "is-encourage"}`;
      resultCard.dataset.step5Result = step5ScoreOutcome.passed ? "passed" : "encourage";

      const titleLine = document.createElement("div");
      titleLine.className = "nr-score-headline";
      titleLine.textContent = step5ScoreOutcome.passed
        ? "🌟 太棒了！自由說達標囉！"
        : "💛 你說得好勇敢，我們再補充一點點就更棒囉！";
      resultCard.appendChild(titleLine);

      if (r.transcript) {
        const trans = document.createElement("div");
        trans.className = "nr-score-transcript";
        trans.dataset.scoreTranscript = "true";
        trans.textContent = `🗣️ 聽到你說：「${r.transcript}」`;
        resultCard.appendChild(trans);
      }

      const checklist = document.createElement("div");
      checklist.className = "nr-score-checklist";
      const items = [
        { key: "who", label: "誰", ok: r.who },
        { key: "where", label: "在哪裡", ok: r.where },
        { key: "what", label: "做什麼", ok: r.what },
        { key: "fullSentence", label: "完整句", ok: r.fullSentence },
      ];
      items.forEach((it) => {
        const badge = document.createElement("span");
        badge.className = `nr-check-pill ${it.ok ? "is-hit" : "is-tip"}`;
        badge.dataset.scoreElement = it.key;
        badge.dataset.scoreHit = String(Boolean(it.ok));
        badge.textContent = it.ok ? `✅ ${it.label}` : `💡 可加上「${it.label}」`;
        checklist.appendChild(badge);
      });
      resultCard.appendChild(checklist);

      const encLine = document.createElement("p");
      encLine.className = "nr-score-text";
      encLine.dataset.scoreEncouragement = "true";
      encLine.textContent = `💖 ${sanitizePositiveText(r.encouragement)}`;
      resultCard.appendChild(encLine);

      if (r.hint) {
        const hintLine = document.createElement("p");
        hintLine.className = "nr-score-hint";
        hintLine.dataset.scoreHint = "true";
        hintLine.textContent = `✨ 小提示：${sanitizePositiveText(r.hint)}`;
        resultCard.appendChild(hintLine);
      }

      if (step5ScoreOutcome.passed) {
        const nextHintNotice = document.createElement("div");
        nextHintNotice.className = "nr-score-upgrade";
        if (step5ScoreOutcome.hintModeAfter === STEP5_HINT_MODES.HIDDEN) {
          nextHintNotice.textContent = "🏆 連續達標升級！提示卡已完全隱藏，你就是小小說書家！";
        } else if (step5ScoreOutcome.hintModeAfter === STEP5_HINT_MODES.QUESTION_ONLY) {
          nextHintNotice.textContent = "🌟 連續 2 次達標！提示卡已升級成「只顯示問號（？）」，再達標一次就能完全隱藏囉！";
        } else {
          nextHintNotice.textContent = "⭐ 再連續達標 1 次，提示卡就會升級成問號挑戰喔！";
        }
        resultCard.appendChild(nextHintNotice);
      }

      pane.appendChild(resultCard);
    } else if (step5ScoreOutcome && step5ScoreOutcome.source === "parent") {
      const pCard = document.createElement("div");
      pCard.className = `nr-score-card ${step5ScoreOutcome.passed ? "is-pass" : "is-encourage"}`;
      pCard.dataset.step5Result = step5ScoreOutcome.passed ? "passed" : "encourage";
      pCard.textContent = step5ScoreOutcome.passed
        ? "🌟 爸爸媽媽給了大讚讚！你說得超棒，階梯 5 達標囉！"
        : "💛 爸爸媽媽陪你一起看閃爍的小提示卡，我們先回階梯 4 熱身一下再來挑戰！";
      pane.appendChild(pCard);
    }

    // 達標後的下一步按鈕
    if (step5ScoreOutcome && step5ScoreOutcome.passed) {
      const passActions = document.createElement("div");
      passActions.className = "nr-actions-row";

      const againBtn = document.createElement("button");
      againBtn.type = "button";
      againBtn.className = "nr-btn nr-btn-primary";
      againBtn.dataset.action = "step5-retry";
      againBtn.textContent = "🎙️ 再挑戰一次自由說";
      againBtn.addEventListener("click", () => {
        resetStep5TransientState();
        renderPlayView();
      });

      const listBtn = document.createElement("button");
      listBtn.type = "button";
      listBtn.className = "nr-btn nr-btn-success";
      listBtn.dataset.action = "finish-to-scenes";
      listBtn.textContent = "🖼️ 回到場景清單";
      listBtn.addEventListener("click", () => {
        stopSpeaking();
        cleanupRecorder();
        view = "list";
        renderListView();
      });

      passActions.appendChild(againBtn);
      passActions.appendChild(listBtn);
      pane.appendChild(passActions);
    }

    // 未達標退回階梯 4 引導卡
    if (step5RetreatReady) {
      const retreatCard = document.createElement("div");
      retreatCard.className = "nr-retreat-card";
      retreatCard.dataset.step5Retreat = "true";

      const txt = document.createElement("p");
      txt.className = "nr-retreat-text";
      txt.textContent = "💛 進度已貼心調整回「階梯 4 詞庫填空」熱身，先複習一下句子結構，馬上就能說得更流暢喔！";

      const row = document.createElement("div");
      row.className = "nr-actions-row";

      const toStep4Btn = document.createElement("button");
      toStep4Btn.type = "button";
      toStep4Btn.className = "nr-btn nr-btn-retreat";
      toStep4Btn.dataset.action = "retreat-to-step4";
      toStep4Btn.textContent = "⬅️ 回到階梯 4 熱身練習";
      toStep4Btn.addEventListener("click", () => {
        stepSolved[4] = false;
        resetStepTransientState(scene, 4);
        renderPlayView();
      });

      row.appendChild(toStep4Btn);
      retreatCard.appendChild(txt);
      retreatCard.appendChild(row);
      pane.appendChild(retreatCard);
    }

    // 家長備援面板（無 Key / 離線 / 逾時 / 壞 JSON / API 錯誤 / 手動切換）
    if (step5FallbackActive) {
      const fbCard = document.createElement("div");
      fbCard.className = "nr-parent-fallback";
      fbCard.dataset.parentFallback = "true";

      const fbHead = document.createElement("div");
      fbHead.className = "nr-parent-fallback-title";
      fbHead.textContent = "👨‍👩‍👧 家長備援按鈕（不阻塞練習）";

      const fbMsg = document.createElement("p");
      fbMsg.className = "nr-parent-fallback-msg";
      fbMsg.dataset.parentFallbackMessage = "true";
      fbMsg.textContent = sanitizePositiveText(
        step5FallbackMessage || "請家長聆聽 Audrey 看圖說一句話，再選擇下方按鈕："
      );

      const fbRow = document.createElement("div");
      fbRow.className = "nr-actions-row";

      const passBtn = document.createElement("button");
      passBtn.type = "button";
      passBtn.className = "nr-btn nr-btn-success";
      passBtn.dataset.action = "parent-pass";
      passBtn.textContent = "✅ 有說到";
      passBtn.addEventListener("click", () => {
        handleStep5Pass(scene, {
          source: "parent",
          missingElements: [],
        });
      });

      const hintBtn = document.createElement("button");
      hintBtn.type = "button";
      hintBtn.className = "nr-btn nr-btn-retreat";
      hintBtn.dataset.action = "parent-hint";
      hintBtn.textContent = "💡 需要提示";
      hintBtn.addEventListener("click", () => {
        handleStep5Miss(scene, {
          source: "parent",
          missingElements: ["who", "where", "what"],
        });
      });

      fbRow.appendChild(passBtn);
      fbRow.appendChild(hintBtn);

      if (!getGeminiApiKey(getProgress())) {
        const goSetBtn = document.createElement("button");
        goSetBtn.type = "button";
        goSetBtn.className = "nr-btn nr-btn-settings";
        goSetBtn.dataset.action = "open-settings-from-fallback";
        goSetBtn.textContent = "⚙️ 設定 Gemini Key";
        goSetBtn.addEventListener("click", () => openSettingsView("play"));
        fbRow.appendChild(goSetBtn);
      }

      fbCard.appendChild(fbHead);
      fbCard.appendChild(fbMsg);
      fbCard.appendChild(fbRow);
      pane.appendChild(fbCard);
    }
  }

  async function boot() {
    renderLoading();
    try {
      await loadManifest();
      if (!mounted) return;
      view = "list";
      renderListView();
    } catch (err) {
      if (err && err.name === "AbortError") return;
      renderError();
    }
  }

  return {
    mount(container, ctx) {
      ensureStylesheet();
      rootContainer = container;
      modeCtx = ctx || {};
      mounted = true;
      abortController = typeof AbortController !== "undefined" ? new AbortController() : null;
      activeSceneId = null;
      boot();
    },
    unmount() {
      mounted = false;
      stopSpeaking();
      cleanupRecorder();
      if (abortController) {
        try {
          abortController.abort();
        } catch (_) {}
        abortController = null;
      }
      if (rootContainer) {
        rootContainer.innerHTML = "";
      }
      rootContainer = null;
      modeCtx = null;
    },
    setScorerTimeoutMs(ms) {
      const n = Number(ms);
      scorerTimeoutMs = Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
    },
    getScorerTimeoutMs() {
      return scorerTimeoutMs;
    },
  };
}

const controller = createNarrativeController();

if (typeof window !== "undefined" && typeof window.registerMode === "function") {
  window.registerMode({
    id: "narrative",
    title: "看圖說故事",
    icon: "🖼️",
    description: "5 階梯看圖說完整句",
    theme: "lavender",
    order: 40,
    mount: controller.mount,
    unmount: controller.unmount,
  });
}

export { controller };
