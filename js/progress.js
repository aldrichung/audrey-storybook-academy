// Audrey繪本學堂 — 統一進度儲存模組 (M0)
// 提供 window.AudreyProgress (get / set / update / export)
// 儲存於 localStorage["audrey.progress.v2"]，並自動無損遷移舊版 v1 星星與徽章資料。

(function (global) {
  "use strict";

  const STORAGE_KEY = "audrey.progress.v2";
  const LEGACY_STORAGE_KEY = "audrey_storybook_academy_progress_v1";
  const SCHEMA_VERSION = 2;
  const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
  const SECRET_SETTING_KEYS = ["geminiKey", "geminiApiKey", "apiKey"];

  function deepClone(value) {
    if (value === null || typeof value !== "object") {
      return value;
    }
    if (value instanceof Date) {
      return new Date(value.getTime());
    }
    if (Array.isArray(value)) {
      return value.map((item) => deepClone(item));
    }
    const out = {};
    Object.keys(value).forEach((key) => {
      out[key] = deepClone(value[key]);
    });
    return out;
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function createDefaultState() {
    return {
      version: SCHEMA_VERSION,
      migratedFromV1: false,
      lessons: {},
      badges: {},
      math: {
        level: 1,
        history: [],
        weakTypes: {},
        streakPassCount: 0,
      },
      concepts: {},
      narrative: {},
      settings: {
        autoLevelUp: true,
      },
    };
  }

  function normalizePath(path, allowEmpty) {
    if (path === undefined || path === null || path === "") {
      if (allowEmpty) return [];
      throw new Error("AudreyProgress: path is required");
    }

    let segments;
    if (Array.isArray(path)) {
      segments = path.map((seg) => String(seg));
    } else if (typeof path === "string") {
      segments = path.split(".");
    } else {
      throw new TypeError("AudreyProgress: path must be a string or string[]");
    }

    if (segments.length === 0) {
      if (allowEmpty) return [];
      throw new Error("AudreyProgress: path cannot be empty");
    }

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg) {
        throw new Error(`AudreyProgress: invalid empty segment in path "${String(path)}"`);
      }
      if (FORBIDDEN_KEYS.has(seg)) {
        throw new Error(`AudreyProgress: forbidden path segment "${seg}"`);
      }
    }
    return segments;
  }

  function mergeLessonRecord(existing, incoming) {
    const base = isPlainObject(existing) ? deepClone(existing) : {};
    const next = isPlainObject(incoming) ? deepClone(incoming) : {};
    const merged = Object.assign({}, base, next);

    const baseStars = Number(base.stars) || 0;
    const nextStars = Number(next.stars) || 0;
    merged.stars = Math.max(baseStars, nextStars);

    const baseTotal = Number(base.totalStars) || 0;
    const nextTotal = Number(next.totalStars) || 0;
    if (baseTotal || nextTotal) {
      merged.totalStars = Math.max(baseTotal, nextTotal);
    }

    merged.completed = Boolean(base.completed || next.completed);

    if (base.lastPlayed && next.lastPlayed) {
      merged.lastPlayed =
        String(next.lastPlayed) >= String(base.lastPlayed)
          ? next.lastPlayed
          : base.lastPlayed;
    } else if (base.lastPlayed || next.lastPlayed) {
      merged.lastPlayed = next.lastPlayed || base.lastPlayed;
    }

    return merged;
  }

  function normalizeState(raw) {
    const defaults = createDefaultState();
    if (!isPlainObject(raw)) {
      return defaults;
    }

    const state = Object.assign({}, defaults, deepClone(raw));
    state.version = SCHEMA_VERSION;
    state.migratedFromV1 = Boolean(raw.migratedFromV1);
    state.lessons = isPlainObject(raw.lessons) ? deepClone(raw.lessons) : {};
    state.badges = isPlainObject(raw.badges) ? deepClone(raw.badges) : {};
    state.concepts = isPlainObject(raw.concepts) ? deepClone(raw.concepts) : {};
    state.narrative = isPlainObject(raw.narrative) ? deepClone(raw.narrative) : {};

    const rawMath = isPlainObject(raw.math) ? raw.math : {};
    state.math = Object.assign({}, defaults.math, deepClone(rawMath));
    if (!Array.isArray(state.math.history)) {
      state.math.history = [];
    }
    if (!isPlainObject(state.math.weakTypes)) {
      state.math.weakTypes = {};
    }

    const rawSettings = isPlainObject(raw.settings) ? raw.settings : {};
    state.settings = Object.assign({}, defaults.settings, deepClone(rawSettings));

    return state;
  }

  function isLikelyLessonRecord(val) {
    if (!isPlainObject(val)) return false;
    return (
      typeof val.stars === "number" ||
      typeof val.totalStars === "number" ||
      typeof val.completed === "boolean" ||
      typeof val.lastPlayed === "string"
    );
  }

  function createStore(storageAdapter) {
    let storage = storageAdapter;
    if (storage === undefined) {
      try {
        storage = global.localStorage || null;
      } catch (_) {
        storage = null;
      }
    }

    const listeners = new Set();
    let state = createDefaultState();

    function readJson(key) {
      if (!storage || typeof storage.getItem !== "function") return null;
      try {
        const raw = storage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw);
      } catch (_) {
        return null;
      }
    }

    function writeState() {
      if (!storage || typeof storage.setItem !== "function") return false;
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(state));
        return true;
      } catch (_) {
        return false;
      }
    }

    function notify(path, value) {
      if (listeners.size === 0) return;
      const snapshot = deepClone(state);
      const valCopy = deepClone(value);
      listeners.forEach((fn) => {
        try {
          fn({ path, value: valCopy, state: snapshot });
        } catch (_) {}
      });
    }

    function migrateLegacyInternal(forcePersist) {
      const legacy = readJson(LEGACY_STORAGE_KEY);
      if (!isPlainObject(legacy)) {
        if (forcePersist) {
          writeState();
        }
        return { migrated: false, lessonCount: 0, badgeCount: 0 };
      }

      let lessonCount = 0;
      let badgeCount = 0;

      // Support legacy top-level badges object/array if present
      if (isPlainObject(legacy.badges)) {
        Object.keys(legacy.badges).forEach((badgeKey) => {
          if (FORBIDDEN_KEYS.has(badgeKey)) return;
          if (!(badgeKey in state.badges)) {
            state.badges[badgeKey] = deepClone(legacy.badges[badgeKey]);
            badgeCount++;
          }
        });
      } else if (Array.isArray(legacy.badges)) {
        legacy.badges.forEach((badge) => {
          const key = typeof badge === "string" ? badge : badge && badge.id;
          if (key && !FORBIDDEN_KEYS.has(String(key)) && !(String(key) in state.badges)) {
            state.badges[String(key)] = deepClone(badge);
            badgeCount++;
          }
        });
      }

      // Support legacy nested lessons map if present
      if (isPlainObject(legacy.lessons)) {
        Object.keys(legacy.lessons).forEach((lessonId) => {
          if (FORBIDDEN_KEYS.has(lessonId)) return;
          const record = legacy.lessons[lessonId];
          if (isPlainObject(record)) {
            state.lessons[lessonId] = mergeLessonRecord(state.lessons[lessonId], record);
            lessonCount++;
          }
        });
      }

      // Standard v1 format: { [lessonId]: { stars, totalStars, completed, lastPlayed } }
      Object.keys(legacy).forEach((key) => {
        if (FORBIDDEN_KEYS.has(key) || key === "badges" || key === "lessons") return;
        const entry = legacy[key];
        if (isLikelyLessonRecord(entry)) {
          state.lessons[key] = mergeLessonRecord(state.lessons[key], entry);
          lessonCount++;
        }
      });

      state.migratedFromV1 = true;
      writeState();
      return { migrated: true, lessonCount, badgeCount };
    }

    function loadAndMigrate() {
      const existingV2 = readJson(STORAGE_KEY);
      const hasV2 = isPlainObject(existingV2);
      state = hasV2 ? normalizeState(existingV2) : createDefaultState();

      if (!hasV2 || !state.migratedFromV1) {
        const legacy = readJson(LEGACY_STORAGE_KEY);
        if (isPlainObject(legacy)) {
          migrateLegacyInternal(true);
        } else if (!hasV2) {
          writeState();
        }
      }
      return deepClone(state);
    }

    function get(path, defaultValue) {
      const segments = normalizePath(path, true);
      if (segments.length === 0) {
        return deepClone(state);
      }
      let cursor = state;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (cursor === null || cursor === undefined || typeof cursor !== "object") {
          return defaultValue;
        }
        if (!Object.prototype.hasOwnProperty.call(cursor, seg)) {
          return defaultValue;
        }
        cursor = cursor[seg];
      }
      return cursor === undefined ? defaultValue : deepClone(cursor);
    }

    function set(path, value) {
      const segments = normalizePath(path, false);
      let cursor = state;
      for (let i = 0; i < segments.length - 1; i++) {
        const seg = segments[i];
        if (!isPlainObject(cursor[seg])) {
          cursor[seg] = {};
        }
        cursor = cursor[seg];
      }
      const lastSeg = segments[segments.length - 1];
      const cloned = deepClone(value);
      cursor[lastSeg] = cloned;
      writeState();
      notify(Array.isArray(path) ? segments.join(".") : String(path), cloned);
      return deepClone(cloned);
    }

    function update(path, fn) {
      if (typeof fn !== "function") {
        throw new TypeError("AudreyProgress.update: updater must be a function");
      }
      const current = get(path);
      const next = fn(current);
      return set(path, next);
    }

    function exportProgress(options) {
      const opts = isPlainObject(options) ? options : {};
      const snapshot = deepClone(state);
      if (!opts.includeSecrets && isPlainObject(snapshot.settings)) {
        SECRET_SETTING_KEYS.forEach((secretKey) => {
          if (secretKey in snapshot.settings) {
            delete snapshot.settings[secretKey];
          }
        });
      }
      if (opts.asJson) {
        return JSON.stringify(snapshot, null, 2);
      }
      return snapshot;
    }

    function subscribe(listener) {
      if (typeof listener !== "function") {
        throw new TypeError("AudreyProgress.subscribe: listener must be a function");
      }
      listeners.add(listener);
      return function unsubscribe() {
        listeners.delete(listener);
      };
    }

    loadAndMigrate();

    return {
      STORAGE_KEY,
      LEGACY_STORAGE_KEY,
      SCHEMA_VERSION,
      get,
      set,
      update,
      export: exportProgress,
      reload: loadAndMigrate,
      migrateLegacy: function () {
        return migrateLegacyInternal(true);
      },
      subscribe,
      createStore,
    };
  }

  const defaultStore = createStore();
  global.AudreyProgress = defaultStore;
})(typeof window !== "undefined" ? window : globalThis);
