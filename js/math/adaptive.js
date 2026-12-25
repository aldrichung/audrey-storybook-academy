// Audrey繪本學堂 — 數學錯題追蹤、弱項加權與自動升級引擎 (F1 / Issue #24)
// 純 ES Module，零 DOM 相依，可供前端 UI 與 Node.js (node --test) 共用。

import { LEVELS, TYPE_LABELS } from "./generator.js";

export const MAX_LEVEL = 5;
export const MIN_LEVEL = 1;
export const LEVEL_UP_STREAK_REQUIRED = 3;
export const LEVEL_UP_ACCURACY_THRESHOLD = 80;
export const MAX_HISTORY_RECORDS = 50;
export const RECENT_HISTORY_LIMIT = 10;
export const MAX_WEAK_WEIGHT = 10;

export function clampLevel(val) {
  const n = Number(val);
  if (Number.isInteger(n) && n >= MIN_LEVEL && n <= MAX_LEVEL) return n;
  return MIN_LEVEL;
}

export function createEmptyMathState(level = 1) {
  return {
    level: clampLevel(level),
    totalStars: 0,
    roundsCompleted: 0,
    lastPlayed: null,
    history: [],
    weakTypes: {},
    streakPassCount: 0,
  };
}

export function normalizeMathState(raw) {
  const base = createEmptyMathState(1);
  if (!raw || typeof raw !== "object") return base;
  const cleanWeak = {};
  if (raw.weakTypes && typeof raw.weakTypes === "object" && !Array.isArray(raw.weakTypes)) {
    Object.keys(raw.weakTypes).forEach((k) => {
      const v = Number(raw.weakTypes[k]);
      if (Number.isFinite(v) && v > 0) {
        cleanWeak[k] = Math.min(MAX_WEAK_WEIGHT, Math.round(v));
      }
    });
  }
  return {
    ...base,
    ...raw,
    level: clampLevel(raw.level),
    totalStars: Math.max(0, Number(raw.totalStars) || 0),
    roundsCompleted: Math.max(0, Number(raw.roundsCompleted) || 0),
    lastPlayed: raw.lastPlayed || null,
    history: Array.isArray(raw.history) ? raw.history.slice(-MAX_HISTORY_RECORDS) : [],
    weakTypes: cleanWeak,
    streakPassCount: Math.max(0, Number(raw.streakPassCount) || 0),
  };
}

export function isAutoLevelUpEnabled(settings) {
  if (!settings || typeof settings !== "object") return true;
  return settings.autoLevelUp !== false;
}

export function getLevelUpSuggestion(mathState, settings = {}) {
  const state = normalizeMathState(mathState);
  if (!isAutoLevelUpEnabled(settings)) return null;
  if (state.level >= MAX_LEVEL) return null;
  if (state.streakPassCount < LEVEL_UP_STREAK_REQUIRED) return null;
  const toLevel = state.level + 1;
  return {
    fromLevel: state.level,
    toLevel,
    fromCode: LEVELS[state.level].code,
    toCode: LEVELS[toLevel].code,
    toTitle: LEVELS[toLevel].title,
    streak: state.streakPassCount,
  };
}

/**
 * Updates weakTypes weights based on a completed round's question outcomes:
 * - Unsolved (wrong after max retries): +2 weight (guaranteed at least >= 1 after round)
 * - Solved after retry (retries > 0): +1 weight
 * - Solved on first try (retries === 0): -1 decay if previously weak (removed at <= 0)
 */
export function computeNextWeakTypes(prevWeakTypes, items) {
  const next = {};
  if (prevWeakTypes && typeof prevWeakTypes === "object") {
    Object.keys(prevWeakTypes).forEach((k) => {
      const v = Number(prevWeakTypes[k]);
      if (Number.isFinite(v) && v > 0) {
        next[k] = v;
      }
    });
  }

  const struggledThisRound = new Set();
  const safeItems = Array.isArray(items) ? items : [];

  for (const item of safeItems) {
    if (!item || !item.type) continue;
    const t = String(item.type);
    const retries = Math.max(0, Number(item.retries) || 0);
    if (!item.correct) {
      next[t] = Math.min(MAX_WEAK_WEIGHT, (next[t] || 0) + 2);
      struggledThisRound.add(t);
    } else if (retries > 0) {
      next[t] = Math.min(MAX_WEAK_WEIGHT, (next[t] || 0) + 1);
      struggledThisRound.add(t);
    } else if (next[t] > 0 && !struggledThisRound.has(t)) {
      next[t] = Math.max(0, next[t] - 1);
    }
  }

  // Ensure any type struggled with in this round remains active (>= 1) for next round boosting
  for (const t of struggledThisRound) {
    if (!next[t] || next[t] < 1) {
      next[t] = 1;
    }
  }

  // Clean out zero weights
  Object.keys(next).forEach((k) => {
    if (!next[k] || next[k] <= 0) {
      delete next[k];
    }
  });

  return next;
}

/**
 * Records a completed round into AudreyProgress.math state and computes level-up suggestion.
 * Pure function: returns { mathState, roundRecord, levelUpSuggestion }.
 */
export function recordMathRound(prevMathState, roundPayload, settings = {}) {
  const prev = normalizeMathState(prevMathState);
  const items = Array.isArray(roundPayload && roundPayload.items)
    ? roundPayload.items.map((it) => ({
        type: String(it.type),
        correct: Boolean(it.correct),
        retries: Math.max(0, Number(it.retries) || 0),
      }))
    : [];

  const total = Number(roundPayload && roundPayload.total) || items.length || 5;
  const correctCount = items.filter((it) => it.correct).length;
  const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const stars = correctCount;
  const playedLevel = clampLevel((roundPayload && roundPayload.level) || prev.level);
  const date = (roundPayload && roundPayload.date) || new Date().toISOString();

  const wrongTypesInRound = Array.from(
    new Set(items.filter((it) => !it.correct || it.retries > 0).map((it) => it.type))
  );

  const roundRecord = {
    date,
    level: playedLevel,
    total,
    correct: correctCount,
    accuracy,
    stars,
    wrongTypes: wrongTypesInRound,
    items,
  };

  const nextWeakTypes = computeNextWeakTypes(prev.weakTypes, items);

  // Streak tracking: counts consecutive rounds at or above current recommended level with >= 80% accuracy
  let nextStreak = prev.streakPassCount;
  if (playedLevel >= prev.level) {
    if (accuracy >= LEVEL_UP_ACCURACY_THRESHOLD) {
      nextStreak = prev.streakPassCount + 1;
    } else {
      nextStreak = 0;
    }
  }

  const nextMathState = {
    ...prev,
    level: prev.level,
    totalStars: prev.totalStars + stars,
    roundsCompleted: prev.roundsCompleted + 1,
    lastPlayed: date,
    history: [...prev.history, roundRecord].slice(-MAX_HISTORY_RECORDS),
    weakTypes: nextWeakTypes,
    streakPassCount: nextStreak,
  };

  const levelUpSuggestion = getLevelUpSuggestion(nextMathState, settings);

  return {
    mathState: nextMathState,
    roundRecord,
    levelUpSuggestion,
  };
}

export function applyLevelUp(prevMathState, targetLevel) {
  const prev = normalizeMathState(prevMathState);
  const nextLevel =
    targetLevel !== undefined
      ? clampLevel(targetLevel)
      : clampLevel(Math.min(MAX_LEVEL, prev.level + 1));
  return {
    ...prev,
    level: nextLevel,
    streakPassCount: 0,
  };
}

export function getRecentHistory(mathState, limit = RECENT_HISTORY_LIMIT) {
  const state = normalizeMathState(mathState);
  const maxItems = Math.max(1, Number(limit) || RECENT_HISTORY_LIMIT);
  return state.history.slice(-maxItems).reverse();
}

export function getWeakTypeSummary(mathState) {
  const state = normalizeMathState(mathState);
  return Object.keys(state.weakTypes)
    .map((type) => ({
      type,
      label: TYPE_LABELS[type] || type,
      weight: state.weakTypes[type],
    }))
    .filter((entry) => entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.type.localeCompare(b.type));
}
