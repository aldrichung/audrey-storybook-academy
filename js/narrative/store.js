// 看圖說故事（階梯 1～4）狀態管理、進度寫入、退階規則與判分純函式

export const MIN_STEP = 1;
export const MAX_STEP = 4;
export const STEP_DOWN_THRESHOLD = 2;

export const BLOCK_ROLES = Object.freeze({
  who: Object.freeze({
    role: "who",
    label: "誰",
    icon: "👤",
    colorName: "blue",
    slotHint: "第 1 塊：誰",
  }),
  where: Object.freeze({
    role: "where",
    label: "在哪裡",
    icon: "📍",
    colorName: "green",
    slotHint: "第 2 塊：在哪裡",
  }),
  what: Object.freeze({
    role: "what",
    label: "做什麼",
    icon: "✨",
    colorName: "orange",
    slotHint: "第 3 塊：做什麼",
  }),
});

export const EXPECTED_BLOCK_ORDER = Object.freeze(["who", "where", "what"]);

export const STEP_META = Object.freeze([
  { step: 1, label: "選擇題", shortTitle: "階梯 1：選擇題", icon: "🔎" },
  { step: 2, label: "三句選一句", shortTitle: "階梯 2：三句選一句", icon: "💬" },
  { step: 3, label: "句子積木", shortTitle: "階梯 3：句子積木", icon: "🧱" },
  { step: 4, label: "詞庫填空", shortTitle: "階梯 4：詞庫填空", icon: "✏️" },
]);

export function clampStep(step) {
  const num = Number(step);
  if (!Number.isFinite(num)) return MIN_STEP;
  return Math.max(MIN_STEP, Math.min(MAX_STEP, Math.floor(num)));
}

export function getTodayDateStr(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getNarrativeRecord(sceneId, progressStore = window.AudreyProgress) {
  if (!sceneId || !progressStore || typeof progressStore.get !== "function") {
    return { step: 1, passes: 0, lastPlayed: null };
  }
  const all = progressStore.get("narrative", {});
  const raw = all && typeof all === "object" ? all[sceneId] : null;
  if (!raw || typeof raw !== "object") {
    return { step: 1, passes: 0, lastPlayed: null };
  }
  return {
    step: clampStep(raw.step || 1),
    passes: Number.isFinite(Number(raw.passes)) && Number(raw.passes) >= 0 ? Math.floor(Number(raw.passes)) : 0,
    lastPlayed: typeof raw.lastPlayed === "string" ? raw.lastPlayed : null,
  };
}

/**
 * 推進階梯進度（階梯 1→2→3→4），寫入 AudreyProgress.narrative[sceneId]
 */
export function advanceNarrativeStep(sceneId, nextStep, progressStore = window.AudreyProgress, now = new Date()) {
  if (!sceneId) return null;
  const current = getNarrativeRecord(sceneId, progressStore);
  const clamped = clampStep(nextStep);
  const nextRecord = {
    step: Math.max(current.step, clamped),
    passes: current.passes,
    lastPlayed: getTodayDateStr(now),
  };
  if (progressStore && typeof progressStore.set === "function") {
    progressStore.set(["narrative", sceneId], nextRecord);
  }
  return nextRecord;
}

/**
 * 退階規則：在階梯 2~4 連續答錯／未達標時，step 降 1 階（最低為 1），保留 passes
 */
export function stepDownNarrative(sceneId, fromStep, progressStore = window.AudreyProgress, now = new Date()) {
  if (!sceneId) return null;
  const current = getNarrativeRecord(sceneId, progressStore);
  const baseStep = typeof fromStep === "number" ? clampStep(fromStep) : current.step;
  const loweredStep = Math.max(MIN_STEP, baseStep - 1);
  const nextRecord = {
    step: loweredStep,
    passes: current.passes,
    lastPlayed: getTodayDateStr(now),
  };
  if (progressStore && typeof progressStore.set === "function") {
    progressStore.set(["narrative", sceneId], nextRecord);
  }
  return nextRecord;
}

/**
 * 完成階梯 4 通關：step 設為 4、passes + 1
 */
export function recordNarrativePass(sceneId, progressStore = window.AudreyProgress, now = new Date()) {
  if (!sceneId) return null;
  const current = getNarrativeRecord(sceneId, progressStore);
  const nextRecord = {
    step: MAX_STEP,
    passes: current.passes + 1,
    lastPlayed: getTodayDateStr(now),
  };
  if (progressStore && typeof progressStore.set === "function") {
    progressStore.set(["narrative", sceneId], nextRecord);
  }
  return nextRecord;
}

/**
 * 驗證階梯 3 積木順序是否為 ["who", "where", "what"]
 * 順序不符時一律回傳正向提示並明確包含「想一想：先說誰？」（不含「錯」字）
 */
export function evaluateStep3Order(placedRoles) {
  if (!Array.isArray(placedRoles) || placedRoles.length !== 3) {
    return {
      ok: false,
      hint: "想一想：先說誰？請把三塊積木都放進格子裡喔！",
    };
  }
  const ok =
    placedRoles[0] === "who" &&
    placedRoles[1] === "where" &&
    placedRoles[2] === "what";
  if (ok) {
    return {
      ok: true,
      praise: "太棒了！你用「誰 → 在哪裡 → 做什麼」拼出完整句子囉！",
    };
  }
  if (placedRoles[0] !== "who") {
    return {
      ok: false,
      hint: "想一想：先說誰？把藍色的「誰」放在第一格試試看喔！",
    };
  }
  return {
    ok: false,
    hint: "想一想：先說誰？再說綠色的「在哪裡」，最後說橘色的「做什麼」喔！",
  };
}

/**
 * 驗證階梯 4 填空組合是否與 blocks.answer 一致
 */
export function evaluateStep4Fill(selected, answer) {
  const safeSel = selected || {};
  const safeAns = answer || {};
  const wrongRoles = [];
  if (safeSel.who !== safeAns.who) wrongRoles.push("who");
  if (safeSel.where !== safeAns.where) wrongRoles.push("where");
  if (safeSel.what !== safeAns.what) wrongRoles.push("what");

  if (wrongRoles.length === 0) {
    return {
      ok: true,
      wrongRoles: [],
      praise: "太厲害了！你把整句話完整填出來了！",
    };
  }
  const roleNames = wrongRoles.map((r) => BLOCK_ROLES[r].label).join("、");
  return {
    ok: false,
    wrongRoles,
    hint: `再看看圖片喔！檢查看看「${roleNames}」這格，換一個詞試試看！`,
  };
}

/**
 * 安全解析場景相對圖片路徑，阻擋路徑穿越與外部 URL（確保 100% 離線）
 */
export function resolveSceneAsset(sceneId, relPath) {
  if (typeof relPath !== "string" || !relPath.trim()) return "";
  const cleaned = relPath.trim().replace(/\\/g, "/");
  if (cleaned.includes("..") || cleaned.startsWith("/") || /^[a-zA-Z]+:/.test(cleaned)) {
    return "";
  }
  if (cleaned.startsWith(`narrative/${sceneId}/`)) {
    return cleaned;
  }
  return `narrative/${sceneId}/${cleaned}`;
}

/**
 * 組合自然完整句（避免「在」重複）
 */
export function composeNarrativeSentence(who, where, what) {
  const w1 = String(who ?? "").trim();
  const w2 = String(where ?? "").trim();
  const w3 = String(what ?? "").trim();
  if (!w1 && !w2 && !w3) return "";
  return `${w1}${w2}${w3}。`;
}
