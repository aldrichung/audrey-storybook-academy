// Audrey繪本學堂 — 5～6 歲每日注音與數學有聲繪本主程式
// Data-driven SPA: loads lessons/manifest.json and per-lesson JSON dynamically.

const STORAGE_KEY = "audrey_storybook_academy_progress_v1";
const SETTINGS_KEY = "audrey_storybook_academy_settings_v1";
const SETTINGS_DEFAULTS_VERSION = 2;
const DEFAULT_SPEECH_RATE = 0.8;
const DEFAULT_STT_MODE = "gemini";
const TTS_CALIBRATION_KEY = "audrey_storybook_academy_tts_cal_v1";
const DEFAULT_TTS_BASE_MS = 235;
const GEMINI_KEY_STORAGE = "audrey_storybook_academy_gemini_v1";
const GEMINI_SPEED_OPT_VERSION = 3;
const GEMINI_FALLBACK_FLASH_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-latest",
  "gemini-3.6-flash",
];

function isAuthorizedAppHost() {
  const host = (window.location.hostname || "").toLowerCase();
  if (!host) return false;
  if (host === "aldrichung.github.io") return true;
  if (host === "localhost" || host === "127.0.0.1") return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  return false;
}

const DEFAULT_PRAISE_LINES = [
  "哇！念得太棒了！給你一顆大星星！",
  "好聽極了！你好棒喔！",
  "Audrey 你超厲害的！念得又清楚又好聽！",
  "太棒了！閃亮亮的小星星送給你！",
];

const COUNT_WORDS = [
  "一", "二", "三", "四", "五", "六", "七", "八", "九", "十",
  "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十",
];

function detectAndroidLikeDevice() {
  const ua = navigator.userAgent || "";
  const platform = (navigator.userAgentData?.platform || navigator.platform || "").toLowerCase();
  if (/android/i.test(ua) || platform === "android") return true;
  // Large Android tablets (>=10") in Chrome/Samsung default desktop mode
  // send "X11; Linux x86_64" with touch input (maxTouchPoints > 0).
  if ((/linux/i.test(ua) || platform === "linux") && (navigator.maxTouchPoints || 0) > 0 && !/cros/i.test(ua)) {
    return true;
  }
  return false;
}

const IS_ANDROID = detectAndroidLikeDevice();

// Global App State
const state = {
  manifest: null,
  activeFilter: "all",
  currentScreen: "loading",
  currentLesson: null,
  currentPage: 0,
  showZhuyin: true,
  rate: DEFAULT_SPEECH_RATE,
  maxRecordSeconds: 30,
  sttMode: DEFAULT_STT_MODE, // "auto" | "gemini" | "whisper" | "native"
  whisperModel: "Xenova/whisper-tiny",
  selectedVoiceURI: "",
  voices: [],
  // Per-lesson session state
  sentenceStars: {},
  unlockedSentences: {},
  recordings: {},
  gameStars: {},
  // Persistent progress: { [lessonId]: { stars, totalStars, completed, lastPlayed } }
  savedProgress: loadSavedProgress(),
  // Audio / recording handles
  activeRecordingId: null,
  mediaRecorder: null,
  mediaStream: null,
  audioCtx: null,
  analyserRAF: null,
  recognition: null,
  autoStopTimer: null,
  recordTickInterval: null,
  highlightTimers: [],
  activeUtterance: null,
  speakSeq: 0,
  readPageTimer: null,
  ttsCalibration: {},
  currentAudioEl: null,
  sfxCtx: null,
  // Offline Whisper Web Worker state
  whisperWorker: null,
  whisperStatus: "idle", // "idle" | "loading" | "ready" | "error"
  whisperLoadPercent: 0,
  whisperLastError: "",
  whisperJobSeq: 0,
  // Google Gemini Cloud STT state (key stored only in this site's localStorage)
  geminiApiKey: "",
  geminiKeyVerified: false,
  geminiModel: "",
  geminiVerifying: false,
  geminiLastError: "",
  showGeminiKeyPanel: false,
  geminiThinkingModeCache: {},
  geminiLastLatencyMs: 0,
  geminiNeedsSpeedUpgrade: false,
  geminiSessionSeq: 0,
};

// DOM Elements
const els = {
  loadingScreen: document.getElementById("loadingScreen"),
  homeScreen: document.getElementById("homeScreen"),
  coverScreen: document.getElementById("coverScreen"),
  storyScreen: document.getElementById("storyScreen"),
  finaleScreen: document.getElementById("finaleScreen"),
  modeScreen: document.getElementById("modeScreen"),

  homeBtn: document.getElementById("homeBtn"),
  backToShelfBtn: document.getElementById("backToShelfBtn"),
  starCounter: document.getElementById("starCounter"),
  starCountNum: document.getElementById("starCountNum"),
  starTotalWrap: document.getElementById("starTotalWrap"),
  starTotalNum: document.getElementById("starTotalNum"),
  toggleZhuyinBtn: document.getElementById("toggleZhuyinBtn"),
  settingsToggleBtn: document.getElementById("settingsToggleBtn"),
  settingsDrawer: document.getElementById("settingsDrawer"),
  voiceSelect: document.getElementById("voiceSelect"),
  rateRange: document.getElementById("rateRange"),
  rateLabel: document.getElementById("rateLabel"),
  recordLimitSelect: document.getElementById("recordLimitSelect"),
  sttEngineSelect: document.getElementById("sttEngineSelect"),
  geminiKeyGroup: document.getElementById("geminiKeyGroup"),
  geminiApiKeyInput: document.getElementById("geminiApiKeyInput"),
  verifyGeminiKeyBtn: document.getElementById("verifyGeminiKeyBtn"),
  clearGeminiKeyBtn: document.getElementById("clearGeminiKeyBtn"),
  whisperModelGroup: document.getElementById("whisperModelGroup"),
  whisperModelSelect: document.getElementById("whisperModelSelect"),
  sttStatusLine: document.getElementById("sttStatusLine"),
  preloadWhisperBtn: document.getElementById("preloadWhisperBtn"),
  testVoiceBtn: document.getElementById("testVoiceBtn"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),

  // Home elements
  totalStarsStat: document.getElementById("totalStarsStat"),
  completedLessonsStat: document.getElementById("completedLessonsStat"),
  latestDateBadge: document.getElementById("latestDateBadge"),
  todayGrid: document.getElementById("todayGrid"),
  subjectTabs: document.getElementById("subjectTabs"),
  shelfGrid: document.getElementById("shelfGrid"),

  // Cover elements
  coverImg: document.getElementById("coverImg"),
  coverBadge: document.getElementById("coverBadge"),
  coverSubtitle: document.getElementById("coverSubtitle"),
  coverTitle: document.getElementById("coverTitle"),
  coverDesc: document.getElementById("coverDesc"),
  coverFeatures: document.getElementById("coverFeatures"),
  startStoryBtn: document.getElementById("startStoryBtn"),
  coverBackBtn: document.getElementById("coverBackBtn"),

  // Story elements
  progressBar: document.getElementById("progressBar"),
  pageImage: document.getElementById("pageImage"),
  pageTag: document.getElementById("pageTag"),
  readWholePageBtn: document.getElementById("readWholePageBtn"),
  sentencesList: document.getElementById("sentencesList"),
  gameBadge: document.getElementById("gameBadge"),
  gameSpeakBtn: document.getElementById("gameSpeakBtn"),
  gamePrompt: document.getElementById("gamePrompt"),
  gameVisuals: document.getElementById("gameVisuals"),
  gameOptions: document.getElementById("gameOptions"),
  gameFeedback: document.getElementById("gameFeedback"),
  prevPageBtn: document.getElementById("prevPageBtn"),
  navHint: document.getElementById("navHint"),
  nextPageBtn: document.getElementById("nextPageBtn"),

  // Finale elements
  finaleTitle: document.getElementById("finaleTitle"),
  finaleSubtitle: document.getElementById("finaleSubtitle"),
  medalImg: document.getElementById("medalImg"),
  medalRibbon: document.getElementById("medalRibbon"),
  finaleStars: document.getElementById("finaleStars"),
  finaleRecs: document.getElementById("finaleRecs"),
  finaleGames: document.getElementById("finaleGames"),
  parentSummary: document.getElementById("parentSummary"),
  nextPairedLessonBtn: document.getElementById("nextPairedLessonBtn"),
  replayAllRecsBtn: document.getElementById("replayAllRecsBtn"),
  restartBtn: document.getElementById("restartBtn"),
  finaleHomeBtn: document.getElementById("finaleHomeBtn"),

  toast: document.getElementById("toast"),
  confettiCanvas: document.getElementById("confettiCanvas"),
};

/* ========================
   Persistent Progress
   ======================== */
function loadSavedProgress() {
  try {
    if (window.AudreyProgress && typeof window.AudreyProgress.get === "function") {
      const lessons = window.AudreyProgress.get("lessons");
      if (lessons && typeof lessons === "object") return lessons;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function persistCurrentLessonProgress(markCompleted = false) {
  if (!state.currentLesson) return;
  const lessonId = state.currentLesson.id;
  const total = getLessonTotalStars(state.currentLesson);
  const earned = getLessonEarnedStars();
  const prev = state.savedProgress[lessonId] || { stars: 0, totalStars: total, completed: false };
  const record = {
    stars: Math.max(prev.stars || 0, earned),
    totalStars: total,
    completed: prev.completed || markCompleted || earned >= total,
    lastPlayed: new Date().toISOString(),
  };
  state.savedProgress[lessonId] = record;
  try {
    if (window.AudreyProgress && typeof window.AudreyProgress.set === "function") {
      window.AudreyProgress.set(["lessons", lessonId], record);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.savedProgress));
    }
  } catch (_) {}
}

function getCumulativeStars() {
  return Object.values(state.savedProgress).reduce((sum, item) => sum + (item.stars || 0), 0);
}

function getCompletedLessonCount() {
  return Object.values(state.savedProgress).filter((item) => item.completed).length;
}

function getLessonTotalStars(lesson) {
  if (!lesson || !lesson.pages) return 0;
  return lesson.pages.reduce((acc, p) => acc + p.sentences.length + (p.game ? 1 : 0), 0);
}

function getLessonEarnedStars() {
  return Object.keys(state.sentenceStars).length + Object.keys(state.gameStars).length;
}

/* ========================
   Web Audio Sound Effects
   ======================== */
function getSoundCtx() {
  if (!state.sfxCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) state.sfxCtx = new AudioContextClass();
  }
  if (state.sfxCtx && state.sfxCtx.state === "suspended") {
    state.sfxCtx.resume();
  }
  return state.sfxCtx;
}

function playTone(freq, duration = 0.14, delay = 0, type = "sine", gainVal = 0.14) {
  const ctx = getSoundCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playPopSfx(step = 0) {
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0];
  playTone(scale[step % scale.length], 0.14, 0, "triangle", 0.16);
}

function playSuccessSfx() {
  playTone(523.25, 0.14, 0.0, "triangle", 0.16);
  playTone(659.25, 0.14, 0.1, "triangle", 0.16);
  playTone(783.99, 0.18, 0.2, "triangle", 0.18);
  playTone(1046.5, 0.35, 0.32, "sine", 0.18);
}

function playTryAgainSfx() {
  playTone(349.23, 0.15, 0, "sine", 0.12);
  playTone(311.13, 0.2, 0.12, "sine", 0.12);
}

function playFanfareSfx() {
  const notes = [
    [523.25, 0.12, 0],
    [659.25, 0.12, 0.12],
    [783.99, 0.12, 0.24],
    [1046.5, 0.22, 0.36],
    [783.99, 0.12, 0.58],
    [1046.5, 0.48, 0.7],
  ];
  notes.forEach(([f, d, t]) => playTone(f, d, t, "triangle", 0.18));
}

/* ========================
   Confetti Animation
   ======================== */
const confettiParticles = [];
let confettiRunning = false;

function launchConfetti(count = 55) {
  const canvas = els.confettiCanvas;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ["#ff7f5c", "#ffd15c", "#5cc4b0", "#ff6b93", "#6cb8ff", "#c58bff"];
  for (let i = 0; i < count; i++) {
    confettiParticles.push({
      x: canvas.width * (0.2 + Math.random() * 0.6),
      y: canvas.height * 0.35,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 12 - 4,
      size: 7 + Math.random() * 7,
      color: colors[i % colors.length],
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      life: 1,
    });
  }
  if (!confettiRunning) {
    confettiRunning = true;
    requestAnimationFrame(tickConfetti);
  }
}

function tickConfetti() {
  const canvas = els.confettiCanvas;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let i = confettiParticles.length - 1; i >= 0; i--) {
    const p = confettiParticles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.36;
    p.rot += p.vrot;
    p.life -= 0.014;
    if (p.life <= 0 || p.y > canvas.height + 30) {
      confettiParticles.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
    ctx.restore();
  }

  if (confettiParticles.length > 0) {
    requestAnimationFrame(tickConfetti);
  } else {
    confettiRunning = false;
  }
}

/* ========================
   Toast Helper
   ======================== */
let toastTimer = null;
function showToast(msg, ms = 2800) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), ms);
}

/* ========================
   Speech Synthesis (zh-TW)
   ======================== */
function scoreVoice(v) {
  const name = (v.name || "").toLowerCase();
  const lang = (v.lang || "").toLowerCase();
  let score = 0;
  if (lang === "zh-tw" || lang === "zh_tw") score += 100;
  else if (lang.startsWith("zh")) score += 40;
  if (name.includes("hsiaochen") || name.includes("曉臻")) score += 60;
  if (name.includes("hsiaoyu") || name.includes("曉雨")) score += 55;
  if (name.includes("meijia") || name.includes("美佳")) score += 55;
  if (name.includes("natural") || name.includes("online") || name.includes("enhanced")) score += 35;
  if (name.includes("google") && lang.includes("tw")) score += 45;
  if (name.includes("yating") || name.includes("hanhan")) score += 30;
  return score;
}

function loadVoices() {
  if (!("speechSynthesis" in window)) return;
  const all = window.speechSynthesis.getVoices();
  if (!all.length) return;

  const zhVoices = all
    .filter((v) => (v.lang || "").toLowerCase().startsWith("zh"))
    .sort((a, b) => scoreVoice(b) - scoreVoice(a));

  state.voices = zhVoices.length ? zhVoices : all;
  els.voiceSelect.innerHTML = "";
  state.voices.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v.voiceURI;
    opt.textContent = `${v.name} (${v.lang})`;
    els.voiceSelect.appendChild(opt);
  });

  if (!state.selectedVoiceURI && state.voices.length) {
    state.selectedVoiceURI = state.voices[0].voiceURI;
  }
  els.voiceSelect.value = state.selectedVoiceURI;
}

if ("speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function stopSpeaking() {
  state.speakSeq += 1;
  state.activeUtterance = null;
  if (state.readPageTimer) {
    clearTimeout(state.readPageTimer);
    state.readPageTimer = null;
  }
  clearHighlightTimers();
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  document.querySelectorAll(".sentence-card.speaking").forEach((el) => el.classList.remove("speaking"));
  document.querySelectorAll(".zy-unit.highlight").forEach((el) => el.classList.remove("highlight"));
}

function clearHighlightTimers() {
  state.highlightTimers.forEach((id) => clearTimeout(id));
  state.highlightTimers = [];
}

function speakText(text, { onStart, onBoundary, onEnd, rateOverride } = {}) {
  // Always clean up any previous sentence highlights, timers, and whole-page queue
  stopSpeaking();

  if (!("speechSynthesis" in window)) {
    showToast("這個瀏覽器不支援語音朗讀喔！");
    if (onEnd) onEnd({ isError: true });
    return false;
  }
  const seq = ++state.speakSeq;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "zh-TW";
  utter.rate = rateOverride || state.rate;
  utter.pitch = IS_ANDROID ? 1.0 : 1.08;

  const voice = state.voices.find((v) => v.voiceURI === state.selectedVoiceURI);
  if (voice) utter.voice = voice;

  // Retain reference to prevent premature GC in Chrome/Safari while speaking
  state.activeUtterance = utter;

  utter.onstart = (ev) => {
    if (seq !== state.speakSeq) return;
    if (onStart) onStart(ev);
  };
  if (onBoundary) {
    utter.onboundary = (ev) => {
      if (seq !== state.speakSeq) return;
      onBoundary(ev);
    };
  }
  utter.onend = (ev) => {
    if (seq !== state.speakSeq) return;
    state.activeUtterance = null;
    if (onEnd) onEnd({ isError: false, event: ev });
  };
  utter.onerror = (ev) => {
    if (seq !== state.speakSeq) return;
    state.activeUtterance = null;
    if (onEnd) onEnd({ isError: true, error: ev?.error, event: ev });
  };
  window.speechSynthesis.speak(utter);
  return true;
}

/* ========================
   Taiwan Bopomofo Renderer (shared via js/zhuyin.js)
   ======================== */
function parseZhuyin(z) {
  return window.AudreyZhuyin.parseZhuyin(z);
}

function buildZhuyinEl(item, idx) {
  return window.AudreyZhuyin.buildZhuyinEl(item, idx, {
    onCharClick(charItem, charIdx, unit) {
      playPopSfx(charIdx);
      const started = speakText(charItem.c, {
        rateOverride: 0.78,
        onEnd: () => unit.classList.remove("highlight"),
      });
      if (started) unit.classList.add("highlight");
    },
  });
}

/* ========================
   Stars & Header Updates
   ======================== */
function updateHeaderStars(animate = false) {
  if (state.currentScreen === "home" || !state.currentLesson) {
    els.starCountNum.textContent = String(getCumulativeStars());
    els.starTotalWrap.classList.add("hidden");
  } else {
    els.starCountNum.textContent = String(getLessonEarnedStars());
    els.starTotalNum.textContent = String(getLessonTotalStars(state.currentLesson));
    els.starTotalWrap.classList.remove("hidden");
  }
  if (animate) {
    els.starCounter.classList.remove("pop");
    void els.starCounter.offsetWidth;
    els.starCounter.classList.add("pop");
    setTimeout(() => els.starCounter.classList.remove("pop"), 300);
  }
}

function isZhuyinSelfReadLesson(lesson = state.currentLesson) {
  return Boolean(lesson && lesson.subject === "zhuyin");
}

function isSentenceListenUnlocked(sentenceId, lesson = state.currentLesson) {
  if (!isZhuyinSelfReadLesson(lesson)) return true;
  return Boolean(
    state.unlockedSentences[sentenceId] ||
      state.recordings[sentenceId] ||
      state.sentenceStars[sentenceId]
  );
}

function isPageListenUnlocked(page, lesson = state.currentLesson) {
  if (!isZhuyinSelfReadLesson(lesson)) return true;
  const sentences = Array.isArray(page?.sentences) ? page.sentences : [];
  return sentences.every((s) => isSentenceListenUnlocked(s.id, lesson));
}

function unlockSentenceListen(sentenceId) {
  if (!sentenceId) return;
  state.unlockedSentences[sentenceId] = true;
}

function triggerLockedNudge(btn) {
  if (!btn) return;
  btn.classList.remove("gentle-nudge");
  void btn.offsetWidth;
  btn.classList.add("gentle-nudge");
}

function awardSentenceStar(sentenceId) {
  const isNew = !state.sentenceStars[sentenceId];
  state.sentenceStars[sentenceId] = true;
  unlockSentenceListen(sentenceId);
  persistCurrentLessonProgress(false);
  updateHeaderStars(isNew);
  renderProgressBar();
}

function awardGameStar(pageId) {
  const isNew = !state.gameStars[pageId];
  state.gameStars[pageId] = true;
  persistCurrentLessonProgress(false);
  updateHeaderStars(isNew);
  renderProgressBar();
}

function getPraiseLine() {
  const lines = (state.currentLesson && state.currentLesson.praiseLines && state.currentLesson.praiseLines.length)
    ? state.currentLesson.praiseLines
    : DEFAULT_PRAISE_LINES;
  return lines[Math.floor(Math.random() * lines.length)];
}

/* ========================
   Karaoke Sentence Reading (onboundary + Adaptive Prosody Sync)
   ======================== */
function loadTtsCalibration() {
  try {
    const raw = localStorage.getItem(TTS_CALIBRATION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveTtsCalibration() {
  try {
    const allEntries = Object.entries(state.ttsCalibration || {});
    const baseEntries = allEntries.filter(([k]) => k.endsWith("::base")).slice(-20);
    const rateEntries = allEntries.filter(([k]) => !k.endsWith("::base")).slice(-40);
    const trimmed = Object.fromEntries([...baseEntries, ...rateEntries]);
    state.ttsCalibration = trimmed;
    localStorage.setItem(TTS_CALIBRATION_KEY, JSON.stringify(trimmed));
  } catch (_) {}
}

function getTtsVoiceKey() {
  return state.selectedVoiceURI || "default";
}

function getCalibratedMsPerWeight(voiceKey, rate) {
  const safeRate = Math.max(0.5, Math.min(2.0, Number(rate) || DEFAULT_SPEECH_RATE));
  const rateBucket = safeRate.toFixed(2);
  const cal = state.ttsCalibration || {};
  const exact = Number(cal[`${voiceKey}::${rateBucket}`]);
  if (Number.isFinite(exact) && exact >= 100 && exact <= 850) {
    return exact;
  }
  const base = Number(cal[`${voiceKey}::base`]);
  const effectiveBase =
    Number.isFinite(base) && base >= 120 && base <= 500 ? base : DEFAULT_TTS_BASE_MS;
  // Most OS TTS engines scale slightly sub-linearly with utterance.rate
  return effectiveBase / Math.pow(safeRate, 0.92);
}

function recordTtsCalibration(voiceKey, rate, measuredMsPerWeight) {
  // Reject extreme outliers (e.g., tab backgrounded, OS pause, or instant onend glitches)
  if (!Number.isFinite(measuredMsPerWeight) || measuredMsPerWeight < 80 || measuredMsPerWeight > 1000) {
    return;
  }
  const clamped = Math.min(750, Math.max(110, measuredMsPerWeight));
  const safeRate = Math.max(0.5, Math.min(2.0, Number(rate) || DEFAULT_SPEECH_RATE));
  const rateBucket = safeRate.toFixed(2);
  if (!state.ttsCalibration || typeof state.ttsCalibration !== "object") {
    state.ttsCalibration = {};
  }

  const exactKey = `${voiceKey}::${rateBucket}`;
  const prevExact = Number(state.ttsCalibration[exactKey]);
  const nextExact = Math.round(
    Number.isFinite(prevExact) ? prevExact * 0.4 + clamped * 0.6 : clamped
  );
  // Delete and re-insert to maintain LRU recency order
  delete state.ttsCalibration[exactKey];
  state.ttsCalibration[exactKey] = nextExact;

  const baseKey = `${voiceKey}::base`;
  const normalizedBase = Math.min(480, Math.max(130, clamped * Math.pow(safeRate, 0.92)));
  const prevBase = Number(state.ttsCalibration[baseKey]);
  const nextBase = Math.round(
    Number.isFinite(prevBase) ? prevBase * 0.45 + normalizedBase * 0.55 : normalizedBase
  );
  delete state.ttsCalibration[baseKey];
  state.ttsCalibration[baseKey] = nextBase;

  saveTtsCalibration();
}

function getPunctuationPauseWeight(ch) {
  if (/[。！？；.!?]/.test(ch)) return 1.45;
  if (/[，,]/.test(ch)) return 1.2;
  if (ch === "、") return 0.7;
  if (/[\s「」『』（）()：:]/.test(ch)) return 0.15;
  return 0.4;
}

function buildSentenceTimingPlan(sentence, units) {
  const chars = Array.isArray(sentence?.chars) ? sentence.chars : [];
  const unitByCharIdx = new Map();
  units.forEach((u) => {
    const idx = Number(u.dataset?.charIndex);
    if (Number.isFinite(idx)) unitByCharIdx.set(idx, u);
  });

  let lastSpokenIdx = -1;
  for (let i = chars.length - 1; i >= 0; i--) {
    if (chars[i]?.z) {
      lastSpokenIdx = i;
      break;
    }
  }

  const entries = [];
  let textOffset = 0;
  let cumWeight = 0;

  chars.forEach((item, idx) => {
    const ch = String(item?.c || "");
    const len = ch.length;
    const textStart = textOffset;
    const textEnd = textOffset + len;
    textOffset = textEnd;

    if (item?.z) {
      // Neutral-tone characters (e.g., 的/了/著/子/個) are naturally pronounced slightly faster
      const weight = String(item.z).startsWith("˙") ? 0.8 : 1.0;
      const el = unitByCharIdx.get(idx) || null;
      if (el) {
        entries.push({
          el,
          charIdx: idx,
          textStart,
          textEnd,
          startWeight: cumWeight,
          weight,
        });
      }
      cumWeight += weight;
    } else if (idx < lastSpokenIdx) {
      // Only mid-sentence punctuation adds pause time before the next spoken character
      cumWeight += getPunctuationPauseWeight(ch);
    }
  });

  return { entries, totalWeight: cumWeight };
}

function readSentenceWithHighlight(sentence, cardEl, onFinish) {
  const units = Array.from(cardEl.querySelectorAll(".zy-unit"));
  const { entries, totalWeight } = buildSentenceTimingPlan(sentence, units);
  const voiceKey = getTtsVoiceKey();
  const effectiveRate = state.rate;
  let currentMsPerWeight = getCalibratedMsPerWeight(voiceKey, effectiveRate);

  let startedAt = 0;
  let activeIdx = -1;
  let lastBoundaryIdx = -1;
  let boundarySamples = 0;
  let firstBoundary = null;
  let lastBoundary = null;
  let finished = false;

  const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

  const setActiveUnit = (idx) => {
    if (idx === activeIdx) return;
    if (activeIdx >= 0 && entries[activeIdx]?.el) {
      entries[activeIdx].el.classList.remove("highlight");
    }
    if (idx >= 0 && idx < entries.length && entries[idx]?.el) {
      entries[idx].el.classList.add("highlight");
      activeIdx = idx;
    } else {
      activeIdx = -1;
    }
  };

  const scheduleFrom = (
    fromIdx,
    msPerWeight,
    { leadInMs = 0, wordEndIdx = entries.length, postWordGraceMs = 0 } = {}
  ) => {
    clearHighlightTimers();
    if (fromIdx < 0 || fromIdx >= entries.length) return;

    const baseWeight = entries[fromIdx].startWeight;
    if (leadInMs <= 0) {
      setActiveUnit(fromIdx);
    } else {
      const firstTid = setTimeout(() => setActiveUnit(fromIdx), Math.round(leadInMs));
      state.highlightTimers.push(firstTid);
    }

    for (let k = fromIdx + 1; k < entries.length; k++) {
      const relWeight = entries[k].startWeight - baseWeight;
      const extraGrace = k >= wordEndIdx ? postWordGraceMs : 0;
      const delay = Math.max(25, Math.round(leadInMs + relWeight * msPerWeight + extraGrace));
      const tid = setTimeout(() => setActiveUnit(k), delay);
      state.highlightTimers.push(tid);
    }
  };

  const started = speakText(sentence.text, {
    onStart: () => {
      if (!startedAt) startedAt = nowMs();
      if (lastBoundaryIdx < 0 && entries.length > 0) {
        // Slight onset lead-in matches real browser audio output start
        scheduleFrom(0, currentMsPerWeight, { leadInMs: IS_ANDROID ? 50 : 35 });
      }
    },
    onBoundary: (ev) => {
      if (ev?.name && ev.name !== "word") return;
      const ci = typeof ev?.charIndex === "number" ? ev.charIndex : -1;
      if (ci < 0 || entries.length === 0) return;

      const uIdx = entries.findIndex((entry) => entry.textEnd > ci);
      // Compare against lastBoundaryIdx (not timer-driven activeIdx) so real boundaries
      // can always pull back a timer that ran ahead while still ignoring duplicate/backward glitches
      if (uIdx < 0 || uIdx <= lastBoundaryIdx) return;

      const now = nowMs();
      if (!startedAt) startedAt = now;
      lastBoundaryIdx = uIdx;

      if (!firstBoundary) {
        firstBoundary = { time: now, startWeight: entries[uIdx].startWeight };
      } else if (lastBoundary) {
        const dWeight = entries[uIdx].startWeight - lastBoundary.startWeight;
        const dMs = now - lastBoundary.time;
        if (dWeight >= 1 && dMs >= 80 && dMs / dWeight <= 1000) {
          boundarySamples += 1;
          const liveRate = Math.min(750, Math.max(110, dMs / dWeight));
          currentMsPerWeight = currentMsPerWeight * 0.35 + liveRate * 0.65;
        }
      }
      lastBoundary = { time: now, startWeight: entries[uIdx].startWeight };

      // When charLength is provided, sub-step crisply inside the current word and add a
      // gentle grace buffer before advancing past the word so real boundaries don't get beaten
      let wordEndIdx = entries.length;
      let postWordGraceMs = 0;
      const charLen = typeof ev?.charLength === "number" ? ev.charLength : 0;
      if (charLen > 0) {
        const wordEndOffset = ci + charLen;
        let idxAfter = uIdx + 1;
        while (idxAfter < entries.length && entries[idxAfter].textStart < wordEndOffset) {
          idxAfter++;
        }
        if (idxAfter < entries.length) {
          wordEndIdx = idxAfter;
          postWordGraceMs = Math.max(180, Math.round(currentMsPerWeight * 0.75));
        }
      }

      scheduleFrom(uIdx, currentMsPerWeight, {
        leadInMs: 0,
        wordEndIdx,
        postWordGraceMs,
      });
    },
    onEnd: (info) => {
      if (finished) return;
      finished = true;
      clearHighlightTimers();
      cardEl.classList.remove("speaking");
      units.forEach((x) => x.classList.remove("highlight"));

      if (!info?.isError && startedAt > 0 && totalWeight >= 4) {
        const spanWeight =
          firstBoundary && lastBoundary
            ? lastBoundary.startWeight - firstBoundary.startWeight
            : 0;
        const spanMs =
          firstBoundary && lastBoundary ? lastBoundary.time - firstBoundary.time : 0;

        if (boundarySamples >= 1 && spanWeight >= 2 && spanMs >= 200) {
          // Whole-sentence boundary average smooths out single-word/comma fluctuations
          recordTtsCalibration(voiceKey, effectiveRate, spanMs / spanWeight);
        } else {
          const elapsed = nowMs() - startedAt;
          const padMs = IS_ANDROID ? 220 : 170;
          if (elapsed >= 350 && elapsed - padMs > 200) {
            recordTtsCalibration(voiceKey, effectiveRate, (elapsed - padMs) / totalWeight);
          }
        }
      }

      if (!info?.isError && onFinish) onFinish();
    },
  });

  if (started) {
    cardEl.classList.add("speaking");
  }
}

/* ========================
   Google Gemini Cloud STT & Offline Whisper STT
   ======================== */
function hasValidGeminiKey() {
  return Boolean(isAuthorizedAppHost() && state.geminiApiKey && state.geminiKeyVerified);
}

function shouldUseGemini() {
  return state.sttMode === "gemini" && hasValidGeminiKey();
}

function shouldUseOfflineWhisper() {
  if (shouldUseGemini()) return false;
  if (state.sttMode === "whisper") return true;
  if (state.sttMode === "native") return false;
  if (state.sttMode === "gemini") return false;
  return IS_ANDROID;
}

function saveGeminiKeyRecord() {
  if (!isAuthorizedAppHost()) return;
  try {
    if (!state.geminiApiKey || !state.geminiKeyVerified) {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
      return;
    }
    localStorage.setItem(
      GEMINI_KEY_STORAGE,
      JSON.stringify({
        apiKey: state.geminiApiKey,
        verified: true,
        model: state.geminiModel || "gemini-flash-lite-latest",
        host: window.location.hostname,
        speedOptVersion: GEMINI_SPEED_OPT_VERSION,
      })
    );
  } catch (_) {}
}

function isValidGeminiKeySyntax(raw) {
  const key = String(raw || "").trim();
  return key.length >= 16 && /^[\x21-\x7E]+$/.test(key);
}

function loadSavedGeminiKey() {
  if (!isAuthorizedAppHost()) return;
  try {
    const raw = localStorage.getItem(GEMINI_KEY_STORAGE);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (
      saved &&
      typeof saved.apiKey === "string" &&
      isValidGeminiKeySyntax(saved.apiKey) &&
      saved.verified === true
    ) {
      state.geminiApiKey = saved.apiKey.trim();
      state.geminiKeyVerified = true;
      const savedModel = typeof saved.model === "string" ? saved.model.trim() : "";
      if (savedModel && isSupportedGemini3OrNewerModel(savedModel)) {
        state.geminiModel = savedModel;
      } else {
        // Drop legacy Gemini 1.x/2.x models so we immediately move to Gemini 3+
        state.geminiModel = "";
      }
      // Upgrade silently to the fastest Gemini 3+ Flash-Lite model if missing or older config
      state.geminiNeedsSpeedUpgrade =
        !state.geminiModel ||
        (saved.speedOptVersion !== GEMINI_SPEED_OPT_VERSION &&
          !/flash-lite/i.test(state.geminiModel));
      if (els.geminiApiKeyInput) {
        els.geminiApiKeyInput.value = state.geminiApiKey;
      }
    }
  } catch (_) {}
}

function parseGeminiModelVersion(name) {
  const m = String(name || "").match(/^gemini-(\d+)(?:\.(\d+))?(?:-|$)/i);
  if (!m) return -1;
  return Number(m[1]) * 100 + Number(m[2] || 0);
}

function isSupportedGemini3OrNewerModel(name) {
  const lower = String(name || "").toLowerCase();
  if (/^gemini-flash(?:-lite)?-latest$/.test(lower)) return true;
  return parseGeminiModelVersion(lower) >= 300;
}

function getGeminiThinkingPlan(model) {
  const lower = String(model || "").toLowerCase();
  const cached = state.geminiThinkingModeCache[lower];
  const ver = parseGeminiModelVersion(lower);
  const isPro = /(?:^|-)pro(?:-|$)/.test(lower);

  // Gemini 3.7+ / 3.8 Flash / Gemini 4 / Pro do not support MINIMAL; LOW is the fastest valid level.
  // Gemini 3.0–3.6 Flash, Flash-Lite, and *-latest aliases try MINIMAL first and auto-fallback to LOW.
  const plan = ver >= 307 || isPro ? ["low", "none"] : ["minimal", "low", "none"];

  if (cached && plan.includes(cached)) {
    return [cached, ...plan.filter((m) => m !== cached)];
  }
  return plan;
}

function buildGeminiGenerationConfig(model, thinkingMode, isProbe = false) {
  const config = {};

  if (thinkingMode === "minimal") {
    config.maxOutputTokens = isProbe ? 32 : 160;
    config.thinkingConfig = { thinkingLevel: "MINIMAL" };
  } else if (thinkingMode === "low") {
    // Thinking tokens share maxOutputTokens, so give generous ceiling to prevent empty MAX_TOKENS truncation
    config.maxOutputTokens = isProbe ? 512 : 1024;
    config.thinkingConfig = { thinkingLevel: "LOW" };
  } else {
    config.maxOutputTokens = isProbe ? 32 : 160;
  }

  return config;
}

function isGeminiThinkingConfigError(status, apiMsg) {
  if (status !== 400) return false;
  return /thinking(?:_?(?:level|budget|config))?/i.test(String(apiMsg || ""));
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, controller ? { ...options, signal: controller.signal } : options);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function requestGeminiGenerateContent(model, apiKey, contents, { isProbe = false, timeoutMs = 15000 } = {}) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const lower = String(model || "").toLowerCase();
  const plan = getGeminiThinkingPlan(model);
  let lastResult = null;

  for (let i = 0; i < plan.length; i++) {
    const mode = plan[i];
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          generationConfig: buildGeminiGenerationConfig(model, mode, isProbe),
        }),
      },
      timeoutMs
    );
    const data = await res.json().catch(() => ({}));
    const apiMsg = data?.error?.message || `HTTP ${res.status}`;
    lastResult = {
      ok: res.ok,
      status: res.status,
      data,
      apiMsg,
      thinkingMode: mode,
    };

    if (res.ok) {
      state.geminiThinkingModeCache[lower] = mode;
      return lastResult;
    }

    if (i < plan.length - 1 && isGeminiThinkingConfigError(res.status, apiMsg)) {
      continue;
    }
    return lastResult;
  }

  return lastResult;
}

function rankGeminiFlashModels(modelsList) {
  const EXCLUDE_RE =
    /(tts|live|image|imagen|embedding|embed|computer-use|robotics|veo|lyria|aqa|native-audio|dialog|vision-only|deep-research|thinking)/i;

  const seen = new Set();
  const validNames = [];
  for (const m of modelsList || []) {
    if (
      !Array.isArray(m?.supportedGenerationMethods) ||
      !m.supportedGenerationMethods.includes("generateContent")
    ) {
      continue;
    }
    const name = String(m.name || "").replace(/^models\//, "").trim();
    if (!name || seen.has(name) || EXCLUDE_RE.test(name)) continue;
    // Directly skip Gemini 1.x and 2.x models; only use Gemini 3+ and *-latest aliases
    if (!isSupportedGemini3OrNewerModel(name)) continue;
    seen.add(name);
    validNames.push(name);
  }

  const flashModels = validNames.filter((name) => /^gemini-.*flash/i.test(name));
  const otherGeminiModels = validNames.filter(
    (name) => /^gemini-/i.test(name) && !/^gemini-.*flash/i.test(name)
  );

  let maxFlashVer = 0;
  for (const name of flashModels) {
    const v = parseGeminiModelVersion(name);
    if (v > maxFlashVer) maxFlashVer = v;
  }
  const maxMajorGen = Math.max(Math.floor(maxFlashVer / 100), 3);

  const scoreModel = (name) => {
    const lower = name.toLowerCase();
    const isFlashLite = /flash-lite/.test(lower);
    const isFlash8b = /flash-8b/.test(lower);
    const isLatestAlias = /^gemini-flash(?:-lite)?-latest$/.test(lower);
    let ver = parseGeminiModelVersion(lower);
    const majorGen = isLatestAlias ? maxMajorGen : Math.floor(ver / 100);
    if (isLatestAlias) {
      // Rank *-latest right near the newest active Flash version within the latest generation
      ver = Math.max(maxFlashVer - 0.5, 300);
    }
    const stability = /\bexp\b|-exp\b/.test(lower)
      ? 0
      : /\bpreview\b|-preview\b/.test(lower)
      ? 1
      : 2;
    // Within the same major generation and stability tier, prefer low-latency Flash-Lite over standard Flash
    const speedTier = isFlashLite ? 2 : isFlash8b ? 0 : 1;
    const canonical = /-\d{3,}$|-\d{2}-\d{4}$|-\d{4}-\d{2}/.test(lower) ? 0 : 1;
    return [majorGen, stability, speedTier, ver, canonical];
  };

  const compareByScore = (a, b) => {
    const sa = scoreModel(a);
    const sb = scoreModel(b);
    for (let i = 0; i < sa.length; i++) {
      if (sa[i] !== sb[i]) return sb[i] - sa[i];
    }
    return b.localeCompare(a);
  };

  flashModels.sort(compareByScore);
  otherGeminiModels.sort(compareByScore);

  const ranked = [...flashModels, ...otherGeminiModels];
  if (ranked.length === 0) {
    return [...GEMINI_FALLBACK_FLASH_MODELS];
  }
  return ranked;
}

function isGeminiModelUnavailableError(status, apiMsg) {
  const msg = String(apiMsg || "");
  if (status === 404 || status === 410) return true;
  if (
    /not found|not supported|unsupported|deprecated|retired|no longer|shutdown|discontinued|is not available|does not exist|invalid model/i.test(
      msg
    )
  ) {
    return true;
  }
  if (status === 429 && /limit:\s*0\b/i.test(msg)) {
    return true;
  }
  return false;
}

function formatGeminiFriendlyError(status, apiMsg) {
  const msg = String(apiMsg || `HTTP ${status}`);
  if (/API_KEY_INVALID|API key not valid/i.test(msg)) {
    return "API Key 無效，請檢查是否複製完整";
  }
  if (/REFERRER|blocked|forbidden/i.test(msg) || status === 403) {
    return `此 Key 被網域或權限阻擋（請確認允許 ${window.location.origin}/*）`;
  }
  if (status === 429) {
    return "免費額度暫時達上限，請稍後再試";
  }
  return msg;
}

async function fetchRankedGeminiModels(apiKey) {
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(
      apiKey
    )}`,
    { method: "GET" },
    10000
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(formatGeminiFriendlyError(res.status, data?.error?.message));
  }
  return rankGeminiFlashModels(data.models);
}

async function probeWorkingGeminiModel(apiKey, candidates) {
  const toTest = (candidates || []).slice(0, 6);
  let rateLimitedFallback = "";
  let lastError = "";

  for (const model of toTest) {
    let attempt;
    try {
      attempt = await requestGeminiGenerateContent(
        model,
        apiKey,
        [{ parts: [{ text: "Hi" }] }],
        { isProbe: true, timeoutMs: 10000 }
      );
    } catch (err) {
      lastError =
        err?.name === "AbortError"
          ? "模型連線逾時，請確認網路後再試"
          : err?.message || "網路連線失敗";
      continue;
    }
    if (attempt?.ok) {
      return model;
    }

    const status = attempt?.status || 0;
    const apiMsg = attempt?.apiMsg || `HTTP ${status}`;
    if (
      status === 403 ||
      /API_KEY_INVALID|API key not valid|REFERRER/i.test(apiMsg)
    ) {
      throw new Error(formatGeminiFriendlyError(status, apiMsg));
    }

    if (isGeminiModelUnavailableError(status, apiMsg)) {
      lastError = apiMsg;
      continue;
    }

    if (status === 429 && !rateLimitedFallback) {
      rateLimitedFallback = model;
      lastError = formatGeminiFriendlyError(status, apiMsg);
      continue;
    }

    lastError = formatGeminiFriendlyError(status, apiMsg);
  }

  if (rateLimitedFallback) {
    return rateLimitedFallback;
  }
  throw new Error(lastError || "找不到目前可使用的 Gemini Flash 模型，請稍後再試");
}

async function maybeUpgradeGeminiModelForSpeed() {
  if (!state.geminiNeedsSpeedUpgrade || !shouldUseGemini()) return;
  state.geminiNeedsSpeedUpgrade = false;
  const keySnapshot = state.geminiApiKey;
  const sessionSeq = state.geminiSessionSeq;
  try {
    const candidates = await fetchRankedGeminiModels(keySnapshot);
    if (
      state.geminiSessionSeq !== sessionSeq ||
      state.geminiApiKey !== keySnapshot ||
      !state.geminiKeyVerified ||
      state.geminiVerifying ||
      !shouldUseGemini()
    ) {
      return;
    }
    const fastModel = await probeWorkingGeminiModel(keySnapshot, candidates);
    if (
      state.geminiSessionSeq !== sessionSeq ||
      state.geminiApiKey !== keySnapshot ||
      !state.geminiKeyVerified ||
      state.geminiVerifying ||
      !shouldUseGemini()
    ) {
      return;
    }
    if (fastModel && fastModel !== state.geminiModel) {
      state.geminiModel = fastModel;
    }
    saveGeminiKeyRecord();
    updateSttStatusUI();
  } catch (_) {
    // Keep existing verified model silently if offline or temporarily rate-limited
  }
}

async function validateAndSaveGeminiKey(rawKey) {
  if (!isAuthorizedAppHost()) {
    state.geminiKeyVerified = false;
    state.geminiLastError = "此網站網域未授權使用 Gemini API Key（僅限本網站 App 使用）";
    updateSttStatusUI();
    showToast(state.geminiLastError, 4000);
    return false;
  }

  const key = String(rawKey || "").trim();
  if (!key) {
    state.geminiSessionSeq += 1;
    state.geminiApiKey = "";
    state.geminiKeyVerified = false;
    state.geminiLastError = "請先填入 Google Gemini API Key";
    saveGeminiKeyRecord();
    updateSttStatusUI();
    showToast("請先填入 Google Gemini API Key！", 3200);
    return false;
  }

  if (!isValidGeminiKeySyntax(key)) {
    state.geminiSessionSeq += 1;
    state.geminiApiKey = "";
    state.geminiKeyVerified = false;
    state.geminiLastError = "API Key 格式不正確（不可包含空白或中文字元，請完整複製金鑰）";
    saveGeminiKeyRecord();
    updateSttStatusUI();
    showToast("API Key 格式不正確，請確認已完整複製！", 3500);
    return false;
  }

  const sessionSeq = ++state.geminiSessionSeq;
  state.geminiVerifying = true;
  state.geminiLastError = "";
  updateSttStatusUI();

  try {
    const candidates = await fetchRankedGeminiModels(key);
    const pickedModel = await probeWorkingGeminiModel(key, candidates);
    if (state.geminiSessionSeq !== sessionSeq) return false;
    state.geminiApiKey = key;
    state.geminiKeyVerified = true;
    state.geminiModel = pickedModel;
    state.geminiNeedsSpeedUpgrade = false;
    state.geminiLastError = "";
    state.sttMode = "gemini";
    state.showGeminiKeyPanel = true;

    if (els.sttEngineSelect) els.sttEngineSelect.value = "gemini";
    saveGeminiKeyRecord();
    saveUserSettings();
    showToast(`✅ Gemini API Key 驗證成功！已自動啟用最新可用模型（${pickedModel}）`, 3800);
    return true;
  } catch (err) {
    if (state.geminiSessionSeq !== sessionSeq) return false;
    state.geminiApiKey = "";
    state.geminiKeyVerified = false;
    state.geminiLastError =
      err?.name === "AbortError"
        ? "驗證連線逾時，請確認網路後再試一次"
        : err?.message || "無法連線驗證 API Key";
    saveGeminiKeyRecord();
    showToast(`❌ 驗證失敗：${state.geminiLastError}`, 4200);
    return false;
  } finally {
    if (state.geminiSessionSeq === sessionSeq) {
      state.geminiVerifying = false;
      updateSttStatusUI();
    }
  }
}

function clearGeminiKey() {
  state.geminiSessionSeq += 1;
  state.geminiApiKey = "";
  state.geminiKeyVerified = false;
  state.geminiModel = "";
  state.geminiVerifying = false;
  state.geminiLastError = "";
  state.geminiThinkingModeCache = {};
  state.geminiLastLatencyMs = 0;
  state.geminiNeedsSpeedUpgrade = false;
  if (els.geminiApiKeyInput) els.geminiApiKeyInput.value = "";
  saveGeminiKeyRecord();
  if (state.sttMode === "gemini") {
    state.sttMode = "auto";
    if (els.sttEngineSelect) els.sttEngineSelect.value = "auto";
    saveUserSettings();
  }
  updateSttStatusUI();
  showToast("已清除本裝置的 Gemini API Key，並切回自動辨識模式");
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("讀取錄音檔失敗"));
    reader.readAsDataURL(blob);
  });
}

function cleanGeminiMimeType(rawType) {
  const base = String(rawType || "audio/webm").split(";")[0].trim().toLowerCase();
  if (/^audio\/(webm|ogg|mp4|mpeg|wav|aac|flac|x-m4a)$/.test(base)) {
    return base === "audio/x-m4a" ? "audio/mp4" : base;
  }
  return "audio/webm";
}

async function requestGeminiTranscription(model, apiKey, promptText, mimeType, base64Audio) {
  return requestGeminiGenerateContent(
    model,
    apiKey,
    [
      {
        parts: [
          { text: promptText },
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
        ],
      },
    ],
    { isProbe: false, timeoutMs: 15000 }
  );
}

async function transcribeRecordingWithGemini(sentenceId, blob, jobId) {
  if (!hasValidGeminiKey()) {
    const rec = state.recordings[sentenceId];
    if (rec && rec.jobId === jobId) {
      rec.status = "error";
      rec.errorMsg = "尚未驗證 Google Gemini API Key";
      refreshTranscriptInPlace(sentenceId);
    }
    return;
  }

  const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();

  try {
    if (!blob || blob.size < 400) {
      const rec = state.recordings[sentenceId];
      if (rec && rec.jobId === jobId) {
        rec.transcript = "";
        rec.status = "empty";
        refreshTranscriptInPlace(sentenceId);
      }
      return;
    }

    const base64Audio = await blobToBase64(blob);
    const recCheck = state.recordings[sentenceId];
    if (!recCheck || recCheck.jobId !== jobId) return;

    const mimeType = cleanGeminiMimeType(blob.type);
    const promptText =
      "請逐字聽寫這段台灣小朋友的國語朗讀錄音，只輸出實際聽到的繁體中文字，不要加任何解釋、引號或標記；若沒有清楚人聲則輸出空字串。";

    const triedModels = new Set();
    let result = null;
    let usedModel = isSupportedGemini3OrNewerModel(state.geminiModel) ? state.geminiModel : "";

    const keySnapshot = state.geminiApiKey;
    const sessionSeq = state.geminiSessionSeq;

    if (usedModel) {
      triedModels.add(usedModel);
      result = await requestGeminiTranscription(
        usedModel,
        keySnapshot,
        promptText,
        mimeType,
        base64Audio
      );
    }

    // Auto-discover and self-heal if no model was saved or the saved model was retired/unsupported
    if (!result || (!result.ok && isGeminiModelUnavailableError(result.status, result.apiMsg))) {
      const recMid = state.recordings[sentenceId];
      if (!recMid || recMid.jobId !== jobId) return;
      recMid.statusNote = usedModel
        ? `🔄 偵測到舊模型（${usedModel}）已不支援，正在自動切換高速 Flash 模型…`
        : "🔄 正在自動偵測最新高速 Gemini Flash 模型…";
      refreshTranscriptInPlace(sentenceId);

      const candidates = await fetchRankedGeminiModels(keySnapshot);
      let switchedModel = "";
      for (const candidate of candidates.slice(0, 6)) {
        if (triedModels.has(candidate)) continue;
        triedModels.add(candidate);
        let attempt;
        try {
          attempt = await requestGeminiTranscription(
            candidate,
            keySnapshot,
            promptText,
            mimeType,
            base64Audio
          );
        } catch (err) {
          result = {
            ok: false,
            status: 0,
            data: {},
            apiMsg: err?.name === "AbortError" ? "連線逾時，請再試一次" : err?.message || "網路連線失敗",
          };
          continue;
        }
        result = attempt;
        usedModel = candidate;
        if (attempt.ok) {
          switchedModel = candidate;
          break;
        }
        if (!isGeminiModelUnavailableError(attempt.status, attempt.apiMsg)) {
          break;
        }
      }

      if (
        switchedModel &&
        state.geminiSessionSeq === sessionSeq &&
        state.geminiApiKey === keySnapshot &&
        state.geminiKeyVerified
      ) {
        state.geminiModel = switchedModel;
        saveGeminiKeyRecord();
        updateSttStatusUI();
        showToast(`🔄 已自動切換為高速可用模型：${switchedModel}`, 3400);
      }
    }

    const rec = state.recordings[sentenceId];
    if (!rec || rec.jobId !== jobId) return;
    rec.statusNote = "";

    if (!result || !result.ok) {
      rec.status = "error";
      rec.errorMsg = result
        ? formatGeminiFriendlyError(result.status, result.apiMsg)
        : "找不到可用的 Gemini Flash 模型";
      refreshTranscriptInPlace(sentenceId);
      return;
    }

    const parts = result.data?.candidates?.[0]?.content?.parts || [];
    let text = parts
      .filter((p) => !p?.thought && typeof p?.text === "string")
      .map((p) => p.text)
      .join("")
      .trim()
      .replace(/^["「『]+|["」』]+$/g, "")
      .trim();

    if (/^(無|無聲|沒有聲音|沒有人聲|空字串|（無）|\(無\))$/.test(text)) {
      text = "";
    }

    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    state.geminiLastLatencyMs = Math.max(1, Math.round(now - startedAt));
    rec.transcript = text;
    rec.status = text ? "done" : "empty";
    refreshTranscriptInPlace(sentenceId);
    updateSttStatusUI();
  } catch (err) {
    const rec = state.recordings[sentenceId];
    if (rec && rec.jobId === jobId) {
      rec.statusNote = "";
      rec.status = "error";
      rec.errorMsg =
        err?.name === "AbortError" ? "連線逾時，請再試一次" : err?.message || "網路連線失敗";
      refreshTranscriptInPlace(sentenceId);
    }
  }
}

function updateSttStatusUI() {
  const useGemini = shouldUseGemini();
  const useWhisper = shouldUseOfflineWhisper();

  if (els.geminiKeyGroup) {
    const showKeyBox =
      state.sttMode === "gemini" ||
      state.showGeminiKeyPanel ||
      state.geminiKeyVerified ||
      Boolean(state.geminiLastError);
    els.geminiKeyGroup.classList.toggle("hidden", !showKeyBox);
  }
  if (els.verifyGeminiKeyBtn) {
    els.verifyGeminiKeyBtn.disabled = state.geminiVerifying;
    els.verifyGeminiKeyBtn.textContent = state.geminiVerifying
      ? "⏳ 驗證中…"
      : state.geminiKeyVerified
      ? "✅ 已驗證（重新驗證）"
      : "✅ 驗證並啟用";
  }
  if (els.clearGeminiKeyBtn) {
    const hasKeyText = Boolean(state.geminiApiKey || (els.geminiApiKeyInput && els.geminiApiKeyInput.value.trim()));
    els.clearGeminiKeyBtn.classList.toggle("hidden", !hasKeyText);
  }

  if (els.whisperModelGroup) {
    els.whisperModelGroup.classList.toggle("hidden", !useWhisper);
  }
  if (els.preloadWhisperBtn) {
    els.preloadWhisperBtn.classList.toggle("hidden", !useWhisper);
    if (state.whisperStatus === "loading") {
      els.preloadWhisperBtn.disabled = true;
      els.preloadWhisperBtn.textContent = `⏳ 下載中 (${state.whisperLoadPercent}%)…`;
    } else if (state.whisperStatus === "ready") {
      els.preloadWhisperBtn.disabled = false;
      els.preloadWhisperBtn.textContent = "✅ 離線模型已就緒";
    } else {
      els.preloadWhisperBtn.disabled = false;
      els.preloadWhisperBtn.textContent = "⬇️ 立即下載／測試離線模型";
    }
  }
  if (!els.sttStatusLine) return;

  const deviceTag = IS_ANDROID ? "偵測為 Android 裝置" : "偵測為非 Android 裝置（iOS／電腦）";
  els.sttStatusLine.classList.remove("is-ready", "is-error");

  if (state.geminiVerifying) {
    els.sttStatusLine.textContent = "⏳ 正在向 Google 驗證 Gemini API Key…";
    return;
  }

  if (useGemini) {
    const modelTag = state.geminiModel || "自動偵測高速 Flash";
    const latencyTag =
      state.geminiLastLatencyMs > 0
        ? `・上次辨識 ${(state.geminiLastLatencyMs / 1000).toFixed(1)} 秒`
        : "";
    els.sttStatusLine.classList.add("is-ready");
    els.sttStatusLine.textContent = `✅ 目前引擎：Google Gemini 雲端辨識（${modelTag}・極速低延遲模式${latencyTag}・僅限本網站使用）`;
    return;
  }

  if (state.geminiLastError && (state.sttMode === "gemini" || state.showGeminiKeyPanel)) {
    els.sttStatusLine.classList.add("is-error");
    els.sttStatusLine.textContent = `⚠️ Gemini Key 未通過驗證（${state.geminiLastError}），未驗證前暫用瀏覽器原生辨識`;
    return;
  }

  if (state.sttMode === "gemini") {
    if (!isAuthorizedAppHost()) {
      els.sttStatusLine.classList.add("is-error");
      els.sttStatusLine.textContent =
        "⚠️ 此網站網域未授權使用 Gemini API Key（僅限本網站 App），目前暫用瀏覽器原生辨識";
      return;
    }
    els.sttStatusLine.textContent =
      "🔑 預設使用 Google Gemini 雲端辨識：請在上方填入 API Key 並按「✅ 驗證並啟用」（未驗證前暫用瀏覽器原生辨識）";
    return;
  }

  if (!useWhisper) {
    els.sttStatusLine.textContent = `ℹ️ 目前引擎：瀏覽器原生即時辨識（${deviceTag}）`;
    return;
  }

  const modelLabel = state.whisperModel.includes("base") ? "Base (75MB)" : "Tiny (41MB)";
  if (state.whisperStatus === "ready") {
    els.sttStatusLine.classList.add("is-ready");
    els.sttStatusLine.textContent = `✅ 目前引擎：離線 Whisper ${modelLabel}（${deviceTag}）— 模型已就緒！`;
  } else if (state.whisperStatus === "loading") {
    els.sttStatusLine.textContent = `⏳ 目前引擎：離線 Whisper ${modelLabel}（${deviceTag}）— 正在下載／載入模型 ${state.whisperLoadPercent}%…`;
  } else if (state.whisperStatus === "error") {
    els.sttStatusLine.classList.add("is-error");
    const errSuffix = state.whisperLastError ? `（${state.whisperLastError}）` : "";
    els.sttStatusLine.textContent = `⚠️ 離線 Whisper 模型載入失敗${errSuffix}，可按下方按鈕重試`;
  } else {
    els.sttStatusLine.textContent = `📦 目前引擎：離線 Whisper ${modelLabel}（${deviceTag}）— 將於開始念故事時自動下載並快取`;
  }
}

function updateWhisperModelVisibility() {
  updateSttStatusUI();
}

function ensureWhisperWorker() {
  if (state.whisperWorker) return state.whisperWorker;
  if (typeof Worker === "undefined") {
    state.whisperStatus = "error";
    state.whisperLastError = "瀏覽器不支援 Web Worker";
    updateSttStatusUI();
    return null;
  }
  try {
    const worker = new Worker("whisper-worker.js?v=20261219-2", { type: "module" });
    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === "status") {
        state.whisperStatus = msg.status || "idle";
        if (typeof msg.percent === "number") state.whisperLoadPercent = msg.percent;
        if (msg.status === "error") {
          state.whisperLastError = msg.message || "模型載入失敗";
        } else if (msg.status === "ready") {
          state.whisperLastError = "";
        }
        updateSttStatusUI();
        refreshAllPendingTranscripts();
      } else if (msg.type === "progress") {
        state.whisperStatus = "loading";
        if (typeof msg.percent === "number") state.whisperLoadPercent = msg.percent;
        updateSttStatusUI();
        refreshAllPendingTranscripts();
      } else if (msg.type === "transcribing") {
        state.whisperStatus = "ready";
        state.whisperLastError = "";
        updateSttStatusUI();
        const rec = state.recordings[msg.sentenceId];
        if (rec && rec.jobId === msg.id) {
          rec.status = "transcribing";
          refreshTranscriptInPlace(msg.sentenceId);
        }
      } else if (msg.type === "result") {
        const rec = state.recordings[msg.sentenceId];
        if (rec && rec.jobId === msg.id) {
          rec.transcript = msg.text || "";
          rec.status = rec.transcript ? "done" : "empty";
          refreshTranscriptInPlace(msg.sentenceId);
        }
      } else if (msg.type === "error") {
        state.whisperLastError = msg.message || "辨識發生錯誤";
        if (msg.sentenceId) {
          const rec = state.recordings[msg.sentenceId];
          if (rec && rec.jobId === msg.id) {
            rec.status = "error";
            rec.errorMsg = msg.message || "";
            refreshTranscriptInPlace(msg.sentenceId);
          }
        } else {
          state.whisperStatus = "error";
          refreshAllPendingTranscripts();
        }
        updateSttStatusUI();
      }
    };
    worker.onerror = (ev) => {
      state.whisperStatus = "error";
      state.whisperLastError = ev?.message || "Worker 啟動失敗";
      updateSttStatusUI();
      Object.keys(state.recordings).forEach((sid) => {
        if (state.recordings[sid]?.status === "transcribing") {
          state.recordings[sid].status = "error";
          state.recordings[sid].errorMsg = state.whisperLastError;
          refreshTranscriptInPlace(sid);
        }
      });
    };
    state.whisperWorker = worker;
    return worker;
  } catch (err) {
    state.whisperStatus = "error";
    state.whisperLastError = err?.message || "無法建立 Worker";
    updateSttStatusUI();
    return null;
  }
}

function warmupWhisper(force = false) {
  if (!shouldUseOfflineWhisper()) return;
  const worker = ensureWhisperWorker();
  if (!worker) return;
  if (force || state.whisperStatus === "idle" || state.whisperStatus === "error") {
    state.whisperStatus = "loading";
    state.whisperLoadPercent = 0;
    state.whisperLastError = "";
    updateSttStatusUI();
    worker.postMessage({ type: "warmup", modelId: state.whisperModel });
  }
}

function linearResample(samples, srcRate, dstRate) {
  if (srcRate === dstRate) return samples;
  const ratio = srcRate / dstRate;
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[idx] || 0;
    const s1 = samples[Math.min(idx + 1, samples.length - 1)] || 0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

async function decodeBlobToMono16k(blob) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    throw new Error("AudioContext unavailable");
  }
  const arrayBuf = await blob.arrayBuffer();
  const decodeCtx = new AudioContextClass();
  try {
    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
    const numChannels = audioBuffer.numberOfChannels || 1;
    const length = audioBuffer.length;
    const mono = new Float32Array(length);
    for (let ch = 0; ch < numChannels; ch++) {
      const chData = audioBuffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += chData[i] / numChannels;
      }
    }

    if (audioBuffer.sampleRate === 16000) {
      return { samples: mono, duration: audioBuffer.duration };
    }

    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (OfflineCtx) {
      try {
        const targetLength = Math.max(1, Math.ceil(audioBuffer.duration * 16000));
        const offline = new OfflineCtx(1, targetLength, 16000);
        const monoBuf = offline.createBuffer(1, length, audioBuffer.sampleRate);
        monoBuf.copyToChannel(mono, 0);
        const src = offline.createBufferSource();
        src.buffer = monoBuf;
        src.connect(offline.destination);
        src.start(0);
        const rendered = await offline.startRendering();
        return {
          samples: new Float32Array(rendered.getChannelData(0)),
          duration: audioBuffer.duration,
        };
      } catch (_) {
        // Fall back to linear resampling below
      }
    }

    return {
      samples: linearResample(mono, audioBuffer.sampleRate, 16000),
      duration: audioBuffer.duration,
    };
  } finally {
    decodeCtx.close().catch(() => {});
  }
}

function computeRms(samples) {
  if (!samples || !samples.length) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / samples.length);
}

async function transcribeRecordingWithWhisper(sentenceId, blob, jobId) {
  const worker = ensureWhisperWorker();
  if (!worker) {
    const rec = state.recordings[sentenceId];
    if (rec && rec.jobId === jobId) {
      rec.status = "error";
      refreshTranscriptInPlace(sentenceId);
    }
    return;
  }

  try {
    const { samples, duration } = await decodeBlobToMono16k(blob);
    const rec = state.recordings[sentenceId];
    if (!rec || rec.jobId !== jobId) return;

    if (duration < 0.15 || computeRms(samples) < 0.0015) {
      rec.transcript = "";
      rec.status = "empty";
      refreshTranscriptInPlace(sentenceId);
      return;
    }

    worker.postMessage(
      {
        type: "transcribe",
        id: jobId,
        sentenceId,
        audio: samples,
        modelId: state.whisperModel,
      },
      [samples.buffer]
    );
  } catch (err) {
    const rec = state.recordings[sentenceId];
    if (rec && rec.jobId === jobId) {
      rec.status = "error";
      rec.errorMsg = err?.message || "";
      refreshTranscriptInPlace(sentenceId);
    }
  }
}

const READING_PUNCT_RE =
  /[，。！？、、「」『』（）()【】《》〈〉\s,.!?:;：；…—\-~～·・"'`]/g;

const READING_CHAR_EQUIV = {
  "0": "零", "1": "一", "2": "二", "3": "三", "4": "四",
  "5": "五", "6": "六", "7": "七", "8": "八", "9": "九",
  "０": "零", "１": "一", "２": "二", "３": "三", "４": "四",
  "５": "五", "６": "六", "７": "七", "８": "八", "９": "九",
  "兩": "二", "两": "二",
  "她": "他", "牠": "他", "它": "他",
  "臺": "台", "裏": "裡", "里": "裡",
  "哦": "喔", "噢": "喔", "嘛": "嗎", "吗": "嗎",
  "着": "著", "么": "麼", "為": "為", "爲": "為", "为": "為", "点": "點",
  // Common Simplified -> Traditional equivalents for offline Whisper output
  "这": "這", "个": "個", "们": "們", "来": "來", "说": "說", "开": "開",
  "见": "見", "门": "門", "车": "車", "马": "馬", "鸟": "鳥", "鱼": "魚",
  "红": "紅", "蓝": "藍", "绿": "綠", "黄": "黃", "学": "學", "画": "畫",
  "书": "書", "听": "聽", "读": "讀", "妈": "媽", "欢": "歡", "乐": "樂",
  "对": "對", "爱": "愛", "给": "給", "时": "時", "间": "間", "头": "頭",
  "长": "長", "张": "張", "只": "隻", "条": "條", "颗": "顆", "块": "塊",
  "动": "動", "进": "進", "过": "過", "还": "還", "没": "沒", "会": "會",
  "请": "請", "谢": "謝", "圆": "圓", "边": "邊", "声": "聲", "飞": "飛",
  "风": "風", "云": "雲", "气": "氣", "阳": "陽", "猫": "貓", "树": "樹",
  "叶": "葉", "贝": "貝", "桥": "橋", "钟": "鐘", "饼": "餅", "面": "麵",
  "几": "幾", "数": "數", "买": "買", "卖": "賣", "让": "讓",
  "问": "問", "双": "雙", "运": "運", "远": "遠", "响": "響", "阴": "陰",
};

function normalizeReadingChar(ch) {
  const lower = String(ch || "").toLowerCase();
  return READING_CHAR_EQUIV[lower] || lower;
}

function normalizeSpokenForReading(text) {
  let s = String(text || "")
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(READING_PUNCT_RE, "");
  // Convert small Arabic numerals (10-20) spoken by STT into Chinese reading forms
  s = s.replace(/\b20\b|20/g, "二十").replace(/1([1-9])/g, "十$1").replace(/10/g, "十");
  return Array.from(s).map(normalizeReadingChar);
}

function findSentenceTextById(sentenceId) {
  const pages = state.currentLesson?.pages || [];
  for (const page of pages) {
    for (const s of page.sentences || []) {
      if (s.id === sentenceId) return s.text || "";
    }
  }
  return "";
}

function evaluateReadingMatch(targetText, transcript) {
  const cleanedTarget = String(targetText || "").replace(READING_PUNCT_RE, "");
  const origChars = Array.from(cleanedTarget);
  if (origChars.length === 0) return null;

  const normTarget = origChars.map(normalizeReadingChar);
  const normSpoken = normalizeSpokenForReading(transcript);

  const m = normTarget.length;
  const n = normSpoken.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (normTarget[i - 1] === normSpoken[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = dp[i - 1][j] >= dp[i][j - 1] ? dp[i - 1][j] : dp[i][j - 1];
      }
    }
  }

  const hitSet = new Set();
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (normTarget[i - 1] === normSpoken[j - 1]) {
      hitSet.add(i - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  const matched = hitSet.size;
  const total = m;
  const score = Math.round((matched / total) * 100);

  let stars;
  let label;
  let tier;
  if (score >= 90) {
    stars = "⭐⭐⭐⭐⭐";
    label = "滿分小主播！";
    tier = "perfect";
  } else if (score >= 75) {
    stars = "⭐⭐⭐⭐";
    label = "念得超棒！";
    tier = "great";
  } else if (score >= 55) {
    stars = "⭐⭐⭐";
    label = "進步很多喔！";
    tier = "good";
  } else {
    stars = "⭐⭐";
    label = "好勇敢開口，再試一次！";
    tier = "try";
  }

  const chars = origChars.map((ch, idx) => ({
    char: ch,
    hit: hitSet.has(idx),
  }));

  return { score, matched, total, chars, stars, label, tier };
}

function buildTranscriptDisplay(rec, charEmoji, charName) {
  if (!rec) return null;
  if (rec.status === "transcribing") {
    let loadingText;
    if (rec.statusNote) {
      loadingText = rec.statusNote;
    } else if (rec.engine === "gemini") {
      loadingText = `☁️ ${charName}正在請 Google Gemini 仔細聽你剛才念的聲音…`;
    } else if (state.whisperStatus === "loading") {
      loadingText = `⏳ 首次下載離線語音模型中 (${state.whisperLoadPercent}%)… 下載完會自動快取並開始辨識`;
    } else {
      loadingText = `🔍 ${charName}正在仔細聽你剛才念的聲音…`;
    }
    return { text: loadingText, extraClass: "is-loading" };
  }
  if (rec.transcript) {
    return {
      text: `${charEmoji} ${charName}聽到你念：「${rec.transcript}」`,
      extraClass: "",
      hasTranscript: true,
    };
  }
  if (rec.status === "empty") {
    return {
      text: `${charEmoji} 聲音有點小沒聽清楚，不過錄音已經存好了！可以按「🎧 聽我的聲音」聽聽看喔！`,
      extraClass: "is-muted",
    };
  }
  if (rec.status === "error") {
    const detail = rec.errorMsg ? `［${rec.errorMsg}］` : "";
    const engineLabel = rec.engine === "gemini" ? "Google Gemini 辨識" : "離線語音辨識";
    return {
      text: `${charEmoji} ${engineLabel}暫時失敗${detail}（沒關係，錄音已經存好，按「🎧 聽我的聲音」一樣可以回放喔！）`,
      extraClass: "is-muted",
    };
  }
  return null;
}

function populateTranscriptEl(tr, rec, targetText, charEmoji, charName) {
  const info = buildTranscriptDisplay(rec, charEmoji, charName);
  if (!info) return false;

  tr.className = "rec-transcript" + (info.extraClass ? ` ${info.extraClass}` : "");
  tr.textContent = "";

  if (!info.hasTranscript) {
    tr.textContent = info.text;
    return true;
  }

  const heardLine = document.createElement("div");
  heardLine.className = "rec-heard-line";
  heardLine.textContent = info.text;
  tr.appendChild(heardLine);

  const effectiveTarget = targetText || rec.targetText || "";
  const ev = evaluateReadingMatch(effectiveTarget, rec.transcript);
  if (ev) {
    const scoreRow = document.createElement("div");
    scoreRow.className = "rec-score-row";

    const pill = document.createElement("span");
    pill.className = `rec-score-pill tier-${ev.tier}`;
    pill.textContent = `${ev.score} 分 ${ev.stars} ${ev.label}（${ev.matched}/${ev.total} 字）`;
    scoreRow.appendChild(pill);

    const diffWrap = document.createElement("div");
    diffWrap.className = "rec-char-diff";
    diffWrap.title = "綠色代表念對的字，橘色虛線代表可以再練一次的字";
    ev.chars.forEach(({ char, hit }) => {
      const chip = document.createElement("span");
      chip.className = `rec-diff-char ${hit ? "hit" : "miss"}`;
      chip.textContent = char;
      diffWrap.appendChild(chip);
    });
    scoreRow.appendChild(diffWrap);

    tr.appendChild(scoreRow);
  }
  return true;
}

function refreshTranscriptInPlace(sentenceId) {
  if (!state.currentLesson || state.currentScreen !== "story") return;
  const card = els.sentencesList.querySelector(`.sentence-card[data-sentence-id="${sentenceId}"]`);
  if (!card) return;

  const charEmoji = state.currentLesson.characterEmoji || "✨";
  const charName = state.currentLesson.characterName || "老師";
  const rec = state.recordings[sentenceId];
  const info = buildTranscriptDisplay(rec, charEmoji, charName);
  let tr = card.querySelector(".rec-transcript");

  if (!info) {
    if (tr) tr.remove();
    return;
  }
  if (!tr) {
    tr = document.createElement("div");
    card.appendChild(tr);
  }
  populateTranscriptEl(tr, rec, findSentenceTextById(sentenceId), charEmoji, charName);
}

function refreshAllPendingTranscripts() {
  Object.keys(state.recordings).forEach((sid) => {
    if (state.recordings[sid]?.status === "transcribing") {
      refreshTranscriptInPlace(sid);
    }
  });
}

/* ========================
   Microphone Recording
   ======================== */
function createVoiceMediaRecorder(stream) {
  const preferredTypes = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  let chosenType = "";
  if (typeof MediaRecorder.isTypeSupported === "function") {
    chosenType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  }
  const opts = { audioBitsPerSecond: 32000 };
  if (chosenType) opts.mimeType = chosenType;
  try {
    return new MediaRecorder(stream, opts);
  } catch (_) {
    try {
      return chosenType ? new MediaRecorder(stream, { mimeType: chosenType }) : new MediaRecorder(stream);
    } catch (__) {
      return new MediaRecorder(stream);
    }
  }
}

async function toggleRecording(sentence, cardEl) {
  if (state.activeRecordingId === sentence.id) {
    stopRecording(true);
    return;
  }
  if (state.activeRecordingId) {
    stopRecording(false);
  }

  stopSpeaking();
  if (state.currentAudioEl) {
    state.currentAudioEl.pause();
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("目前連線環境無法開麥克風（可直接點「念得超棒 ⭐」拿星星，或用 GitHub Pages 網址上課喔！）", 4000);
    return;
  }

  const useGemini = shouldUseGemini();
  const useWhisper = !useGemini && shouldUseOfflineWhisper();
  const usePostRecordStt = useGemini || useWhisper;

  if (useWhisper) {
    // Start loading/verifying the cached Whisper model while Audrey speaks
    warmupWhisper();
  }

  try {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: { ideal: 1 },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (_) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    state.mediaStream = stream;
    state.activeRecordingId = sentence.id;

    const chunks = [];
    const recorder = createVoiceMediaRecorder(stream);
    state.mediaRecorder = recorder;

    let liveTranscript = "";
    let committedTranscript = "";
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    // Only run live SpeechRecognition alongside MediaRecorder when using native mode
    // (on Android, running both simultaneously causes hardware mic contention).
    if (!usePostRecordStt && SpeechRec) {
      const startSpeechRec = () => {
        try {
          const rec = new SpeechRec();
          rec.lang = "zh-TW";
          rec.interimResults = true;
          rec.continuous = true;
          rec.onresult = (ev) => {
            let chunkTxt = "";
            for (let i = 0; i < ev.results.length; i++) {
              chunkTxt += ev.results[i][0].transcript;
            }
            liveTranscript = (committedTranscript + chunkTxt).trim();
          };
          rec.onerror = () => {};
          rec.onend = () => {
            committedTranscript = liveTranscript;
            if (state.activeRecordingId === sentence.id && state.recognition === rec) {
              startSpeechRec();
            }
          };
          rec.start();
          state.recognition = rec;
        } catch (_) {}
      };
      startSpeechRec();
    }

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      // Completing a recording (start -> stop) always unlocks listening for this sentence,
      // regardless of STT outcome or Gemini API key availability.
      unlockSentenceListen(sentence.id);
      const blobType =
        recorder.mimeType || chunks.find((c) => c && c.type)?.type || "audio/webm";
      const blob = new Blob(chunks, { type: blobType });
      if (state.recordings[sentence.id]?.url) {
        URL.revokeObjectURL(state.recordings[sentence.id].url);
      }
      const url = URL.createObjectURL(blob);

      if (useGemini) {
        const jobId = ++state.whisperJobSeq;
        state.recordings[sentence.id] = {
          url,
          transcript: "",
          targetText: sentence.text || "",
          status: "transcribing",
          engine: "gemini",
          jobId,
        };
        // Start upload/transcription immediately before confetti & DOM re-render
        transcribeRecordingWithGemini(sentence.id, blob, jobId);
        awardSentenceStar(sentence.id);
        playSuccessSfx();
        launchConfetti(42);
        renderCurrentPage();
        setTimeout(() => speakText(getPraiseLine()), 350);
      } else if (useWhisper) {
        const jobId = ++state.whisperJobSeq;
        state.recordings[sentence.id] = {
          url,
          transcript: "",
          targetText: sentence.text || "",
          status: "transcribing",
          engine: "whisper",
          jobId,
        };
        awardSentenceStar(sentence.id);
        playSuccessSfx();
        launchConfetti(42);
        renderCurrentPage();
        setTimeout(() => speakText(getPraiseLine()), 350);
        transcribeRecordingWithWhisper(sentence.id, blob, jobId);
      } else {
        state.recordings[sentence.id] = {
          url,
          transcript: liveTranscript,
          targetText: sentence.text || "",
          status: liveTranscript ? "done" : "",
          engine: "native",
        };
        awardSentenceStar(sentence.id);
        playSuccessSfx();
        launchConfetti(42);
        renderCurrentPage();
        setTimeout(() => speakText(getPraiseLine()), 350);
      }
    };

    recorder.start();
    cardEl.classList.add("recording");

    const recBtn = cardEl.querySelector(".btn-record");
    const limitSec = state.maxRecordSeconds;
    const startedAt = Date.now();
    const updateRecLabel = () => {
      if (!recBtn) return;
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      recBtn.textContent =
        limitSec > 0
          ? `⏹️ 念完按這裡！(${elapsed}/${limitSec}秒)`
          : `⏹️ 念完按這裡！(${elapsed}秒)`;
    };
    if (recBtn) {
      recBtn.classList.add("is-recording");
      updateRecLabel();
    }
    state.recordTickInterval = setInterval(updateRecLabel, 1000);

    const meter = cardEl.querySelector(".wave-meter");
    if (meter) {
      meter.classList.remove("hidden");
      startWaveMeter(stream, meter);
    }

    if (limitSec > 0) {
      state.autoStopTimer = setTimeout(() => {
        if (state.activeRecordingId === sentence.id) {
          stopRecording(true);
        }
      }, limitSec * 1000);
    }
  } catch (_) {
    showToast("無法開啟麥克風（沒關係，爸爸媽媽聽完後點「念得超棒 ⭐」也能拿星星！）", 3800);
  }
}

function startWaveMeter(stream, meterEl) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  const ctx = new AudioContextClass();
  state.audioCtx = ctx;
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 32;
  source.connect(analyser);

  const data = new Uint8Array(analyser.frequencyBinCount);
  const bars = Array.from(meterEl.querySelectorAll(".wave-bar"));

  function draw() {
    analyser.getByteFrequencyData(data);
    bars.forEach((bar, i) => {
      const val = data[i + 1] || 0;
      const h = Math.max(5, Math.min(22, Math.round((val / 255) * 24)));
      bar.style.height = `${h}px`;
    });
    state.analyserRAF = requestAnimationFrame(draw);
  }
  draw();
}

function stopRecording(keepResult = true) {
  clearTimeout(state.autoStopTimer);
  clearInterval(state.recordTickInterval);
  state.recordTickInterval = null;
  if (state.analyserRAF) cancelAnimationFrame(state.analyserRAF);
  if (state.audioCtx) {
    state.audioCtx.close().catch(() => {});
    state.audioCtx = null;
  }
  if (state.recognition) {
    const oldRec = state.recognition;
    state.recognition = null;
    try {
      oldRec.onend = null;
      oldRec.stop();
    } catch (_) {}
  }
  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    if (!keepResult) {
      state.mediaRecorder.onstop = null;
    }
    state.mediaRecorder.stop();
  }
  if (state.mediaStream) {
    state.mediaStream.getTracks().forEach((t) => t.stop());
    state.mediaStream = null;
  }
  state.activeRecordingId = null;
}

function playRecordedVoice(sentenceId) {
  const rec = state.recordings[sentenceId];
  if (!rec) return;
  stopSpeaking();
  if (state.currentAudioEl) {
    state.currentAudioEl.pause();
  }
  const audio = new Audio(rec.url);
  state.currentAudioEl = audio;
  audio.play().catch(() => showToast("播放錄音失敗，請再點一次！"));
}

/* ========================
   Screen Switching
   ======================== */
function showScreen(name) {
  stopSpeaking();
  stopRecording(false);
  if (name !== "mode" && window.AudreyHome && typeof window.AudreyHome.ensureUnmounted === "function") {
    window.AudreyHome.ensureUnmounted();
  }
  state.currentScreen = name;
  els.loadingScreen.classList.toggle("hidden", name !== "loading");
  els.homeScreen.classList.toggle("hidden", name !== "home");
  els.coverScreen.classList.toggle("hidden", name !== "cover");
  els.storyScreen.classList.toggle("hidden", name !== "story");
  els.finaleScreen.classList.toggle("hidden", name !== "finale");
  if (els.modeScreen) {
    els.modeScreen.classList.toggle("hidden", name !== "mode");
  }
  els.backToShelfBtn.classList.toggle("hidden", name === "home" || name === "loading");
  updateHeaderStars(false);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ========================
   Home Bookshelf Renderer
   ======================== */
function getSortedLessons() {
  if (!state.manifest || !Array.isArray(state.manifest.lessons)) return [];
  return [...state.manifest.lessons].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.subject === b.subject) return b.id.localeCompare(a.id);
    return SUBJECT_ORDER.indexOf(a.subject) - SUBJECT_ORDER.indexOf(b.subject);
  });
}

const SUBJECT_ORDER = ["zhuyin", "math", "story"];

function formatSubjectLabel(subject) {
  if (subject === "math") return "🔢 趣味數學";
  if (subject === "story") return "📚 說故事";
  return "📖 ㄅㄆㄇ注音";
}

function selectSubjectFilter(filter) {
  state.activeFilter = filter;
  els.subjectTabs.querySelectorAll(".tab-btn").forEach((b) =>
    b.classList.toggle("active", b.dataset.filter === filter)
  );
  renderShelfGrid();
}

function renderHome() {
  const lessons = getSortedLessons();
  els.totalStarsStat.textContent = String(getCumulativeStars());
  els.completedLessonsStat.textContent = String(getCompletedLessonCount());

  // Latest Zhuyin & Latest Math for Today's Dual Spotlight
  const latestZhuyin = lessons.find((l) => l.subject === "zhuyin");
  const latestMath = lessons.find((l) => l.subject === "math");
  const latestStory = lessons.find((l) => l.subject === "story");
  const featured = [latestZhuyin, latestMath, latestStory].filter(Boolean);

  if (featured.length) {
    const newestDate = featured.map((l) => l.date).sort().reverse()[0];
    els.latestDateBadge.textContent = `最新上架：${newestDate}`;
  }

  els.todayGrid.innerHTML = "";
  featured.forEach((item) => {
    const prog = state.savedProgress[item.id];
    const card = document.createElement("article");
    card.className = `featured-card subject-${item.subject}`;
    card.innerHTML = `
      <div class="featured-img-wrap">
        <img src="${item.coverImage}" alt="${item.title}" loading="lazy" />
        <span class="card-subject-pill ${item.subject}">${item.badge || formatSubjectLabel(item.subject)}</span>
        ${prog?.completed ? `<span class="card-done-pill">⭐ 已完成 (${prog.stars}/${prog.totalStars})</span>` : ""}
      </div>
      <div class="featured-body">
        <div class="featured-meta">📅 ${item.date} ・ 主角：${item.mainCharacter || "繪本好朋友"}</div>
        <h3 class="featured-title">${item.title}</h3>
        <div class="tag-row">
          ${(item.focusTags || []).map((t) => `<span class="tag-chip"># ${t}</span>`).join("")}
        </div>
        <div class="featured-footer">
          <span class="featured-meta">📖 ${item.pageCount || 4} 頁互動繪本</span>
          <button type="button" class="card-cta ${item.subject}">
            ${prog?.completed ? "🔄 再上一次" : "▶ 開始上課"}
          </button>
        </div>
      </div>
    `;
    card.addEventListener("click", () => openLesson(item.id));
    els.todayGrid.appendChild(card);
  });

  renderShelfGrid();
  showScreen("home");
}

function renderShelfGrid() {
  const lessons = getSortedLessons().filter((l) =>
    state.activeFilter === "all" ? true : l.subject === state.activeFilter
  );

  els.shelfGrid.innerHTML = "";
  if (!lessons.length) {
    els.shelfGrid.innerHTML = `<div class="empty-shelf">這個分類還沒有繪本喔，每天中午 12:00 會自動上架新課！</div>`;
    return;
  }

  lessons.forEach((item) => {
    const prog = state.savedProgress[item.id];
    const card = document.createElement("article");
    card.className = "shelf-card";
    card.innerHTML = `
      <div class="shelf-thumb">
        <img src="${item.coverImage}" alt="${item.title}" loading="lazy" />
        <span class="card-subject-pill ${item.subject}">${formatSubjectLabel(item.subject)}</span>
        ${prog?.completed ? `<span class="card-done-pill">⭐ 已完成</span>` : ""}
      </div>
      <div class="shelf-body">
        <div class="shelf-date">📅 ${item.date}</div>
        <h3 class="shelf-title">${item.title}</h3>
        <div class="tag-row">
          ${(item.focusTags || []).slice(0, 3).map((t) => `<span class="tag-chip">${t}</span>`).join("")}
        </div>
      </div>
    `;
    card.addEventListener("click", () => openLesson(item.id));
    els.shelfGrid.appendChild(card);
  });
}

/* ========================
   Lesson Loading & Cover
   ======================== */
async function openLesson(lessonId, pushHash = true) {
  const meta = getSortedLessons().find((l) => l.id === lessonId);
  if (!meta) {
    showToast("找不到這堂繪本課，帶你回書架！");
    renderHome();
    return;
  }

  try {
    const res = await fetch(`${meta.dataFile}?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const lesson = await res.json();

    // Cleanup old blob URLs from previous lesson and invalidate in-flight STT jobs
    state.whisperJobSeq++;
    Object.values(state.recordings).forEach((r) => {
      if (r?.url) URL.revokeObjectURL(r.url);
    });

    state.currentLesson = lesson;
    state.currentPage = 0;
    state.sentenceStars = {};
    state.unlockedSentences = {};
    state.recordings = {};
    state.gameStars = {};

    if (pushHash) {
      history.replaceState(null, "", `#lesson=${encodeURIComponent(lesson.id)}`);
    }

    renderCover();
    showScreen("cover");
  } catch (err) {
    showToast("載入繪本資料失敗，請重新整理試試看！");
    console.error(err);
  }
}

function renderCover() {
  const lesson = state.currentLesson;
  els.coverImg.src = lesson.coverImage;
  els.coverImg.alt = `${lesson.title}封面`;
  els.coverBadge.textContent = lesson.badge || formatSubjectLabel(lesson.subject);
  els.coverSubtitle.textContent = lesson.subtitle || `📅 ${lesson.date}`;
  els.coverDesc.textContent = lesson.description || "";

  els.coverTitle.innerHTML = "";
  if (Array.isArray(lesson.titleChars) && lesson.titleChars.length) {
    lesson.titleChars.forEach((item, i) => {
      els.coverTitle.appendChild(buildZhuyinEl(item, i));
    });
  } else {
    els.coverTitle.textContent = lesson.title;
  }

  els.coverFeatures.innerHTML = "";
  (lesson.features || []).forEach((f) => {
    const span = document.createElement("span");
    span.textContent = f;
    els.coverFeatures.appendChild(span);
  });
}

/* ========================
   Story & Mini-Game Renderer
   ======================== */
function renderProgressBar() {
  const lesson = state.currentLesson;
  if (!lesson) return;
  els.progressBar.innerHTML = "";
  lesson.pages.forEach((p, idx) => {
    const dot = document.createElement("div");
    const pageDone =
      p.sentences.every((s) => state.sentenceStars[s.id]) && (!p.game || Boolean(state.gameStars[p.id]));
    dot.className = "progress-dot";
    if (idx === state.currentPage) dot.classList.add("active");
    else if (pageDone) dot.classList.add("done");

    dot.textContent = pageDone ? `第 ${idx + 1} 頁 ⭐` : `第 ${idx + 1} 頁`;
    dot.addEventListener("click", () => {
      state.currentPage = idx;
      renderCurrentPage();
    });
    els.progressBar.appendChild(dot);
  });
}

function renderCurrentPage() {
  stopSpeaking();
  const lesson = state.currentLesson;
  const page = lesson.pages[state.currentPage];
  renderProgressBar();

  els.pageImage.src = page.image;
  els.pageImage.alt = page.tag;
  els.pageTag.textContent = page.tag;

  const charEmoji = lesson.characterEmoji || "✨";
  const charName = lesson.characterName || "老師";
  const isStory = lesson.subject === "story";
  const selfReadMode = isZhuyinSelfReadLesson(lesson);
  els.storyScreen.classList.toggle("story-book-mode", isStory);
  document.getElementById("gameCard").classList.toggle("hidden", isStory || !page.game);

  // Update Read Whole Page button lock state (zhuyin self-read only)
  const pageSentences = Array.isArray(page.sentences) ? page.sentences : [];
  const lockedCount = selfReadMode
    ? pageSentences.filter((s) => !isSentenceListenUnlocked(s.id, lesson)).length
    : 0;
  const pageListenLocked = selfReadMode && lockedCount > 0;
  els.readWholePageBtn.classList.toggle("is-locked", pageListenLocked);
  if (pageListenLocked) {
    els.readWholePageBtn.setAttribute("aria-disabled", "true");
    els.readWholePageBtn.dataset.locked = "true";
    els.readWholePageBtn.textContent = `🔒 先自己念完本頁（還差 ${lockedCount} 句）`;
  } else {
    els.readWholePageBtn.removeAttribute("aria-disabled");
    delete els.readWholePageBtn.dataset.locked;
    els.readWholePageBtn.textContent = "🔊 老師念整頁給我聽";
  }

  if (els.navHint) {
    els.navHint.textContent = selfReadMode
      ? "先按 🎤 自己拼讀念一遍，卡住可以點國字聽單字發音，念完就會解鎖 🔊 聽老師念喔！"
      : "點 🔊 聽老師念，點國字可以單字發音，再點 🎤 換你念喔！";
  }

  // Render Sentences
  els.sentencesList.innerHTML = "";
  page.sentences.forEach((s) => {
    const card = document.createElement("div");
    card.className = "sentence-card";
    card.dataset.sentenceId = s.id;
    const listenUnlocked = isSentenceListenUnlocked(s.id, lesson);
    if (state.sentenceStars[s.id]) card.classList.add("completed");
    if (selfReadMode && !listenUnlocked) card.classList.add("self-read-locked");

    const textRow = document.createElement("div");
    textRow.className = "sentence-text-row";
    s.chars.forEach((item, idx) => {
      const el = buildZhuyinEl(item, idx);
      const prev = textRow.lastElementChild;
      if (prev && !item.z && /[，。！？、；：」』）”’…]/.test(item.c)) {
        // keep closing punctuation glued to the previous character (no orphan line wraps)
        let glue = prev;
        if (!prev.classList.contains("zy-glue")) {
          glue = document.createElement("span");
          glue.className = "zy-glue";
          textRow.replaceChild(glue, prev);
          glue.appendChild(prev);
        }
        glue.appendChild(el);
      } else {
        textRow.appendChild(el);
      }
    });
    card.appendChild(textRow);

    const actions = document.createElement("div");
    actions.className = "sentence-actions";

    const listenBtn = document.createElement("button");
    listenBtn.type = "button";
    listenBtn.className = "act-btn btn-listen" + (listenUnlocked ? "" : " is-locked");
    if (listenUnlocked) {
      listenBtn.textContent = "🔊 聽老師念";
      listenBtn.addEventListener("click", () => readSentenceWithHighlight(s, card));
    } else {
      listenBtn.textContent = "🔒 先自己念一遍";
      listenBtn.setAttribute("aria-disabled", "true");
      listenBtn.dataset.locked = "true";
      listenBtn.addEventListener("click", () => {
        triggerLockedNudge(listenBtn);
        showToast("先試著自己拼拼看，按 🎤 念一遍就能聽老師念囉！", 3200);
      });
    }

    const recordBtn = document.createElement("button");
    recordBtn.type = "button";
    recordBtn.className =
      "act-btn btn-record" + (selfReadMode && !listenUnlocked ? " is-primary-cta" : "");
    recordBtn.textContent = state.recordings[s.id] ? "🎤 再錄一次" : "🎤 換我念！";
    recordBtn.addEventListener("click", () => toggleRecording(s, card));

    if (selfReadMode && !listenUnlocked) {
      actions.appendChild(recordBtn);
      actions.appendChild(listenBtn);
    } else {
      actions.appendChild(listenBtn);
      actions.appendChild(recordBtn);
    }

    const meter = document.createElement("div");
    meter.className = "wave-meter hidden";
    for (let i = 0; i < 6; i++) {
      const b = document.createElement("span");
      b.className = "wave-bar";
      meter.appendChild(b);
    }
    actions.appendChild(meter);

    if (state.recordings[s.id]) {
      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "act-btn btn-playback";
      playBtn.textContent = "🎧 聽我的聲音";
      playBtn.addEventListener("click", () => playRecordedVoice(s.id));
      actions.appendChild(playBtn);
    } else if (!state.sentenceStars[s.id]) {
      const praiseBtn = document.createElement("button");
      praiseBtn.type = "button";
      praiseBtn.className = "act-btn btn-praise";
      praiseBtn.title = "沒有麥克風也能直接給星星喔";
      praiseBtn.textContent = "念得超棒 ⭐";
      praiseBtn.addEventListener("click", () => {
        awardSentenceStar(s.id);
        playSuccessSfx();
        launchConfetti(35);
        renderCurrentPage();
        speakText(getPraiseLine());
      });
      actions.appendChild(praiseBtn);
    }

    const starBadge = document.createElement("span");
    starBadge.className = "sentence-star-badge" + (state.sentenceStars[s.id] ? " earned" : "");
    starBadge.textContent = "⭐";
    actions.appendChild(starBadge);

    card.appendChild(actions);

    const rec = state.recordings[s.id];
    if (buildTranscriptDisplay(rec, charEmoji, charName)) {
      const tr = document.createElement("div");
      populateTranscriptEl(tr, rec, s.text || "", charEmoji, charName);
      card.appendChild(tr);
    }

    els.sentencesList.appendChild(card);
  });

  if (page.game) renderMiniGame(page);

  els.prevPageBtn.disabled = state.currentPage === 0;
  els.nextPageBtn.textContent =
    state.currentPage === lesson.pages.length - 1 ? "去領閃亮獎章 🏆" : "下一頁 ➡️";
}

function createTappableCountItem(emoji, onTap) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = "count-item";
  item.textContent = emoji;
  item.addEventListener("click", () => {
    if (item.classList.contains("counted")) return;
    const num = onTap();
    item.classList.add("counted");
    const tag = document.createElement("span");
    tag.className = "count-num-tag";
    tag.textContent = String(num);
    item.appendChild(tag);
    playPopSfx(num - 1);
    speakText(COUNT_WORDS[num - 1] || String(num), { rateOverride: 0.95 });
  });
  return item;
}

function renderMiniGame(page) {
  const lesson = state.currentLesson;
  const g = page.game;
  const charEmoji = lesson.characterEmoji || "✨";

  els.gameBadge.textContent = state.gameStars[page.id] ? `${g.badge} ✅ 完成！` : g.badge;
  els.gamePrompt.textContent = g.prompt;
  els.gameVisuals.innerHTML = "";
  els.gameOptions.innerHTML = "";
  els.gameFeedback.className = "game-feedback hidden";
  els.gameFeedback.textContent = "";

  els.gameSpeakBtn.onclick = () => speakText(g.speakPrompt || g.prompt);

  // 1) Count / Add visuals
  if ((g.type === "count" || g.type === "add") && g.groups && g.groups.length) {
    let runningCount = 0;
    g.groups.forEach((grp, gIdx) => {
      if (gIdx > 0) {
        const plus = document.createElement("span");
        plus.className = "math-plus";
        plus.textContent = "+";
        els.gameVisuals.appendChild(plus);
      }
      for (let i = 0; i < grp.count; i++) {
        els.gameVisuals.appendChild(
          createTappableCountItem(grp.emoji, () => ++runningCount)
        );
      }
    });
  }

  // 2) Subtract visuals (remaining items tappable, takenAway items crossed out)
  if (g.type === "subtract" && g.totalCount) {
    const remaining = Math.max(0, g.totalCount - (g.takeAwayCount || 0));
    let runningCount = 0;
    for (let i = 0; i < remaining; i++) {
      els.gameVisuals.appendChild(
        createTappableCountItem(g.totalEmoji || "🍎", () => ++runningCount)
      );
    }
    for (let j = 0; j < (g.takeAwayCount || 0); j++) {
      const crossed = document.createElement("div");
      crossed.className = "count-item taken-away";
      crossed.textContent = g.totalEmoji || "🍎";
      crossed.title = "已經拿走囉";
      els.gameVisuals.appendChild(crossed);
    }
  }

  // 3) Compare visuals (two labeled trays side by side)
  if (g.type === "compare" && Array.isArray(g.compareGroups)) {
    const wrap = document.createElement("div");
    wrap.className = "compare-wrap";
    g.compareGroups.forEach((grp) => {
      const tray = document.createElement("div");
      tray.className = "compare-tray";
      const lbl = document.createElement("div");
      lbl.className = "compare-tray-label";
      lbl.textContent = grp.label || "";
      tray.appendChild(lbl);

      const itemsRow = document.createElement("div");
      itemsRow.className = "compare-tray-items";
      let trayCount = 0;
      for (let i = 0; i < grp.count; i++) {
        itemsRow.appendChild(
          createTappableCountItem(grp.emoji || "⭐", () => ++trayCount)
        );
      }
      tray.appendChild(itemsRow);
      wrap.appendChild(tray);
    });
    els.gameVisuals.appendChild(wrap);
  }

  // 4) Pattern sequence visuals
  if (g.type === "pattern" && Array.isArray(g.sequence)) {
    g.sequence.forEach((sym) => {
      const tile = document.createElement("div");
      tile.className = "pattern-tile" + (sym === "?" ? " mystery" : "");
      tile.textContent = sym;
      els.gameVisuals.appendChild(tile);
    });
  }

  // 5) Optional generic visual items for choice/bopomofo
  if (Array.isArray(g.visualItems) && g.visualItems.length) {
    g.visualItems.forEach((sym) => {
      const tile = document.createElement("div");
      tile.className = "pattern-tile";
      tile.textContent = sym;
      els.gameVisuals.appendChild(tile);
    });
  }

  // Answer Options
  g.options.forEach((opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option-btn";
    if (state.gameStars[page.id] && opt.correct) {
      btn.classList.add("correct");
    }
    btn.textContent = opt.label;
    btn.addEventListener("click", () => {
      if (opt.correct) {
        btn.classList.add("correct");
        awardGameStar(page.id);
        els.gameBadge.textContent = `${g.badge} ✅ 完成！`;
        els.gameFeedback.className = "game-feedback ok";
        els.gameFeedback.textContent = `🎉 ${opt.praise}`;
        playSuccessSfx();
        launchConfetti(50);
        speakText(opt.praise);
      } else {
        btn.classList.remove("shake");
        void btn.offsetWidth;
        btn.classList.add("shake");
        els.gameFeedback.className = "game-feedback try-again";
        els.gameFeedback.textContent = `${charEmoji} ${opt.hint}`;
        playTryAgainSfx();
        speakText(opt.hint);
      }
    });
    els.gameOptions.appendChild(btn);
  });
}

/* ========================
   Finale Celebration
   ======================== */
function showFinale() {
  const lesson = state.currentLesson;
  persistCurrentLessonProgress(true);
  showScreen("finale");

  const totalStars = getLessonTotalStars(lesson);
  const stars = getLessonEarnedStars();
  const recsCount = Object.keys(state.recordings).length;
  const gamesCount = Object.keys(state.gameStars).length;

  els.finaleTitle.textContent = `太棒了！《${lesson.title}》完成囉！`;
  els.finaleSubtitle.textContent = `${lesson.mainCharacter || "小夥伴"}送給 Audrey 一枚閃亮亮的貼紙獎章！`;
  els.medalImg.src = lesson.medalImage || lesson.coverImage;
  els.medalRibbon.textContent = lesson.medalRibbon || "✨ 繪本小達人 ✨";

  els.finaleStars.textContent = `${stars} / ${totalStars}`;
  els.finaleRecs.textContent = `${recsCount} 句`;
  els.finaleGames.textContent = `${gamesCount} / ${lesson.pages.length}`;
  if (els.finaleGames.parentElement) {
    els.finaleGames.parentElement.classList.toggle("hidden", lesson.subject === "story");
  }

  const summaryItems = (lesson.parentSummaryPoints || [])
    .map((pt) => `• ${pt}`)
    .join("<br />");

  els.parentSummary.innerHTML = `
    <strong>📋 給爸爸媽媽的本課學習小結：</strong><br />
    ${summaryItems ? summaryItems + "<br />" : ""}
    • <strong>互動紀錄：</strong>本課共獲得 ${stars} 顆星星、留下 ${recsCount} 段可愛跟讀錄音！
  `;

  // Check if there is a paired lesson from the same date (other subject)
  const paired = getSortedLessons().find(
    (l) => l.date === lesson.date && l.subject !== lesson.subject && l.id !== lesson.id
  );
  if (paired) {
    els.nextPairedLessonBtn.classList.remove("hidden");
    els.nextPairedLessonBtn.textContent =
      paired.subject === "math"
        ? `🔢 接著上今日數學課：《${paired.title}》`
        : paired.subject === "story"
          ? `📚 接著讀今日故事：《${paired.title}》`
          : `📖 接著上今日注音課：《${paired.title}》`;
    els.nextPairedLessonBtn.onclick = () => openLesson(paired.id);
  } else {
    els.nextPairedLessonBtn.classList.add("hidden");
  }

  els.replayAllRecsBtn.disabled = recsCount === 0;
  els.replayAllRecsBtn.style.opacity = recsCount === 0 ? "0.45" : "1";

  playFanfareSfx();
  launchConfetti(90);
  setTimeout(() => {
    speakText(
      lesson.celebrationSpeech ||
        `太棒了！Audrey 完成了${lesson.title}，你是超級厲害的小達人！`
    );
  }, 600);
}

/* ========================
   Event Wiring
   ======================== */
function goHome() {
  history.replaceState(null, "", window.location.pathname);
  state.currentLesson = null;
  renderHome();
}

els.homeBtn.addEventListener("click", goHome);
els.backToShelfBtn.addEventListener("click", goHome);
els.coverBackBtn.addEventListener("click", goHome);
els.finaleHomeBtn.addEventListener("click", goHome);

els.subjectTabs.addEventListener("click", (e) => {
  const btn = e.target.closest(".tab-btn");
  if (!btn) return;
  selectSubjectFilter(btn.dataset.filter);
});

document.querySelectorAll(".hub-card").forEach((card) => {
  card.addEventListener("click", () => {
    selectSubjectFilter(card.dataset.filter);
    document.getElementById("shelfSection").scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

els.startStoryBtn.addEventListener("click", () => {
  playSuccessSfx();
  state.currentPage = 0;
  showScreen("story");
  renderCurrentPage();
  if (shouldUseOfflineWhisper()) {
    warmupWhisper();
  }
});

els.prevPageBtn.addEventListener("click", () => {
  if (state.currentPage > 0) {
    state.currentPage--;
    renderCurrentPage();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});

els.nextPageBtn.addEventListener("click", () => {
  if (!state.currentLesson) return;
  if (state.currentPage < state.currentLesson.pages.length - 1) {
    state.currentPage++;
    renderCurrentPage();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    showFinale();
  }
});

els.readWholePageBtn.addEventListener("click", () => {
  if (!state.currentLesson) return;
  const page = state.currentLesson.pages[state.currentPage];
  if (isZhuyinSelfReadLesson(state.currentLesson) && !isPageListenUnlocked(page, state.currentLesson)) {
    triggerLockedNudge(els.readWholePageBtn);
    showToast("把這一頁的句子都先自己念過一遍，就能解鎖聽整頁囉！", 3200);
    return;
  }
  const cards = Array.from(els.sentencesList.querySelectorAll(".sentence-card"));
  let idx = 0;
  function next() {
    state.readPageTimer = null;
    if (idx >= page.sentences.length) return;
    const s = page.sentences[idx];
    const c = cards[idx];
    idx++;
    readSentenceWithHighlight(s, c, () => {
      state.readPageTimer = setTimeout(next, 350);
    });
  }
  next();
});

els.toggleZhuyinBtn.addEventListener("click", () => {
  state.showZhuyin = !state.showZhuyin;
  document.body.classList.toggle("hide-zhuyin", !state.showZhuyin);
  els.toggleZhuyinBtn.textContent = state.showZhuyin ? "ㄅㄆㄇ：開" : "ㄅㄆㄇ：關";
});

els.settingsToggleBtn.addEventListener("click", () => {
  els.settingsDrawer.classList.toggle("hidden");
});

els.closeSettingsBtn.addEventListener("click", () => {
  els.settingsDrawer.classList.add("hidden");
});

els.voiceSelect.addEventListener("change", (e) => {
  state.selectedVoiceURI = e.target.value;
});

function updateRateUI() {
  if (els.rateRange) {
    els.rateRange.value = String(state.rate);
  }
  if (els.rateLabel) {
    const hint =
      state.rate <= 0.75 ? "（慢慢念）" : state.rate <= 0.92 ? "（適合 5～6 歲）" : "（正常速度）";
    els.rateLabel.textContent = `${state.rate.toFixed(2)}x${hint}`;
  }
}

els.rateRange.addEventListener("input", (e) => {
  state.rate = parseFloat(e.target.value);
  updateRateUI();
  saveUserSettings();
});

if (els.recordLimitSelect) {
  els.recordLimitSelect.addEventListener("change", (e) => {
    state.maxRecordSeconds = parseInt(e.target.value, 10) || 0;
    saveUserSettings();
    const label = state.maxRecordSeconds > 0 ? `${state.maxRecordSeconds} 秒` : "不自動停止";
    showToast(`錄音上限已調整為：${label}`);
  });
}

if (els.sttEngineSelect) {
  els.sttEngineSelect.addEventListener("change", (e) => {
    const val = e.target.value;
    if (val === "gemini") {
      if (!isAuthorizedAppHost()) {
        els.sttEngineSelect.value = state.sttMode;
        state.geminiLastError = "此網站網域未授權使用 Gemini API Key（僅限本網站 App）";
        state.showGeminiKeyPanel = true;
        updateSttStatusUI();
        showToast(state.geminiLastError, 4000);
        return;
      }
      state.sttMode = "gemini";
      state.showGeminiKeyPanel = true;
      state.geminiLastError = "";
      saveUserSettings();
      updateSttStatusUI();
      if (!hasValidGeminiKey()) {
        showToast("🔑 請在下方填入 Google Gemini API Key 並按下「✅ 驗證並啟用」喔！", 4000);
        if (els.geminiApiKeyInput) els.geminiApiKeyInput.focus();
        return;
      }
      showToast(`已切換為 Google Gemini 雲端辨識（${state.geminiModel}）`);
      return;
    }

    if (val === "auto" || val === "whisper" || val === "native") {
      state.sttMode = val;
      state.showGeminiKeyPanel = false;
      state.geminiLastError = "";
      saveUserSettings();
      updateSttStatusUI();
      if (shouldUseOfflineWhisper()) {
        showToast("已啟用離線 Whisper：錄完音會自動辨識文字！");
        warmupWhisper();
      } else {
        showToast("已切換為瀏覽器原生即時語音辨識");
      }
    }
  });
}

if (els.verifyGeminiKeyBtn) {
  els.verifyGeminiKeyBtn.addEventListener("click", () => {
    const raw = els.geminiApiKeyInput ? els.geminiApiKeyInput.value : "";
    validateAndSaveGeminiKey(raw);
  });
}

if (els.clearGeminiKeyBtn) {
  els.clearGeminiKeyBtn.addEventListener("click", () => {
    clearGeminiKey();
  });
}

if (els.geminiApiKeyInput) {
  els.geminiApiKeyInput.addEventListener("input", () => {
    const typed = els.geminiApiKeyInput.value.trim();
    if (state.geminiKeyVerified && typed !== state.geminiApiKey) {
      // Editing key invalidates verification until re-verified
      state.geminiKeyVerified = false;
      saveGeminiKeyRecord();
    }
    state.geminiLastError = "";
    updateSttStatusUI();
  });
  els.geminiApiKeyInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      validateAndSaveGeminiKey(els.geminiApiKeyInput.value);
    }
  });
}

if (els.whisperModelSelect) {
  els.whisperModelSelect.addEventListener("change", (e) => {
    const val = e.target.value;
    if (val === "Xenova/whisper-tiny" || val === "Xenova/whisper-base") {
      state.whisperModel = val;
      state.whisperStatus = "idle";
      state.whisperLoadPercent = 0;
      state.whisperLastError = "";
      saveUserSettings();
      updateSttStatusUI();
      const label = val.includes("base") ? "進階準確版 Base" : "輕量快速版 Tiny";
      showToast(`離線辨識模型已切換為：${label}（下次錄音時載入）`);
      if (shouldUseOfflineWhisper() && state.currentScreen === "story") {
        warmupWhisper(true);
      }
    }
  });
}

if (els.preloadWhisperBtn) {
  els.preloadWhisperBtn.addEventListener("click", () => {
    if (!shouldUseOfflineWhisper()) {
      showToast("請先將辨識方式切換為「離線 Whisper」喔！");
      return;
    }
    showToast("開始下載／檢查離線 Whisper 模型…");
    warmupWhisper(true);
  });
}

function loadUserSettings() {
  state.ttsCalibration = loadTtsCalibration();
  loadSavedGeminiKey();
  state.rate = DEFAULT_SPEECH_RATE;
  state.sttMode = DEFAULT_STT_MODE;
  let needsMigrationSave = false;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === "object") {
        const savedVersion = Number(saved.defaultsVersion) || 1;
        if (typeof saved.rate === "number" && saved.rate >= 0.6 && saved.rate <= 1.15) {
          if (savedVersion < SETTINGS_DEFAULTS_VERSION && Math.abs(saved.rate - 0.85) < 0.001) {
            state.rate = DEFAULT_SPEECH_RATE;
            needsMigrationSave = true;
          } else {
            state.rate = saved.rate;
          }
        }
        if (typeof saved.maxRecordSeconds === "number" && saved.maxRecordSeconds >= 0) {
          state.maxRecordSeconds = saved.maxRecordSeconds;
        }
        if (
          saved.sttMode === "auto" ||
          saved.sttMode === "whisper" ||
          saved.sttMode === "native" ||
          saved.sttMode === "gemini"
        ) {
          if (savedVersion < SETTINGS_DEFAULTS_VERSION && saved.sttMode === "auto") {
            state.sttMode = DEFAULT_STT_MODE;
            needsMigrationSave = true;
          } else {
            state.sttMode = saved.sttMode;
          }
        } else {
          state.sttMode = DEFAULT_STT_MODE;
        }
        if (saved.whisperModel === "Xenova/whisper-tiny" || saved.whisperModel === "Xenova/whisper-base") {
          state.whisperModel = saved.whisperModel;
        }
      }
    }
  } catch (_) {}

  updateRateUI();
  if (els.recordLimitSelect) {
    els.recordLimitSelect.value = String(state.maxRecordSeconds);
  }
  if (els.sttEngineSelect) {
    els.sttEngineSelect.value = state.sttMode;
  }
  if (els.whisperModelSelect) {
    els.whisperModelSelect.value = state.whisperModel;
  }
  if (needsMigrationSave) {
    saveUserSettings();
  }
  updateSttStatusUI();
  if (shouldUseGemini() && state.geminiNeedsSpeedUpgrade) {
    maybeUpgradeGeminiModelForSpeed();
  }
}

function saveUserSettings() {
  try {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        defaultsVersion: SETTINGS_DEFAULTS_VERSION,
        rate: state.rate,
        maxRecordSeconds: state.maxRecordSeconds,
        sttMode: state.sttMode,
        whisperModel: state.whisperModel,
      })
    );
  } catch (_) {}
}

loadUserSettings();

els.testVoiceBtn.addEventListener("click", () => {
  speakText("哈囉 Audrey！歡迎來到繪本學堂，一起來念故事玩數學吧！");
});

els.replayAllRecsBtn.addEventListener("click", () => {
  if (!state.currentLesson) return;
  const ids = state.currentLesson.pages
    .flatMap((p) => p.sentences.map((s) => s.id))
    .filter((id) => state.recordings[id]);
  if (!ids.length) {
    showToast("還沒有跟讀錄音喔！");
    return;
  }
  stopSpeaking();
  let i = 0;
  function playNext() {
    if (i >= ids.length) {
      showToast("全部聽完囉！Audrey 念得超可愛的 ✨");
      return;
    }
    const audio = new Audio(state.recordings[ids[i]].url);
    state.currentAudioEl = audio;
    i++;
    audio.onended = () => setTimeout(playNext, 350);
    audio.play().catch(playNext);
  }
  playNext();
});

els.restartBtn.addEventListener("click", () => {
  state.currentPage = 0;
  showScreen("story");
  renderCurrentPage();
});

/* ========================
   Bootstrap
   ======================== */
async function init() {
  if (window.AudreyHome && typeof window.AudreyHome.init === "function") {
    window.AudreyHome.init({
      onEnterModeScreen: () => {
        state.currentLesson = null;
        showScreen("mode");
      },
      onExitModeScreen: () => {
        goHome();
      },
      onSelectStorybook: () => {
        if (state.currentScreen !== "home") {
          goHome();
        }
        const shelf = document.getElementById("shelfSection");
        if (shelf && typeof shelf.scrollIntoView === "function") {
          shelf.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      },
    });
  }
  try {
    const res = await fetch(`lessons/manifest.json?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.manifest = await res.json();

    const hashMatch = window.location.hash.match(/lesson=([^&]+)/);
    if (hashMatch && hashMatch[1]) {
      await openLesson(decodeURIComponent(hashMatch[1]), false);
    } else {
      renderHome();
    }
  } catch (err) {
    console.error(err);
    els.loadingScreen.innerHTML = `
      <div class="loading-card">
        <div class="loading-emoji">😿</div>
        <p class="loading-text">無法載入課程書架（請透過本機伺服器或 GitHub Pages 開啟網頁）。</p>
      </div>
    `;
  }
}

init();
