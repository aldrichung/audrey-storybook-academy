// 概念小卡進度狀態、7 天複習規則、分類資訊與安全路徑解析

export const STATE_RANK = {
  unseen: 0,
  seen: 1,
  matched: 2,
  used: 3,
};

export const STATE_META = {
  unseen: { label: "還沒看過", icon: "🌱", badgeClass: "is-unseen" },
  seen: { label: "看過了", icon: "👀", badgeClass: "is-seen" },
  matched: { label: "會配對", icon: "🧩", badgeClass: "is-matched" },
  used: { label: "會使用", icon: "🌟", badgeClass: "is-used" },
};

export const CATEGORY_META = {
  all: { label: "全部", icon: "🌈" },
  sky: { label: "天空與天氣", icon: "🌤️" },
  place: { label: "地點", icon: "🏡" },
  transport: { label: "交通", icon: "🚌" },
  occupation: { label: "職業", icon: "👩‍🚒" },
  object: { label: "生活用品", icon: "🎒" },
  food: { label: "食物", icon: "🍎" },
  nature: { label: "大自然", icon: "🌿" },
  emotion: { label: "情緒", icon: "😊" },
};

export const REVIEW_THRESHOLD_DAYS = 7;

/**
 * 取得本地日期 YYYY-MM-DD
 */
export function getTodayDateStr(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * 計算 YYYY-MM-DD 到 now 的天數差（整數天，不計時分秒誤差）
 */
export function getDaysSince(dateStr, now = new Date()) {
  if (typeof dateStr !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const pastUtc = Date.UTC(year, month, day);
  const nowUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((nowUtc - pastUtc) / 86400000);
}

/**
 * 判斷單一概念是否應排入「需要複習」：
 * 「不熟」（非 used，且已有 lastSeen）超過 7 天（diffDays > 7）
 */
export function isConceptDueForReview(record, now = new Date()) {
  if (!record || typeof record !== "object") return false;
  if (record.state === "used") return false;
  if (!record.lastSeen) return false;
  const days = getDaysSince(record.lastSeen, now);
  return typeof days === "number" && days > REVIEW_THRESHOLD_DAYS;
}

/**
 * 讀取所有概念進度 map
 */
export function getAllConceptProgress(progressStore = window.AudreyProgress) {
  if (!progressStore || typeof progressStore.get !== "function") return {};
  const data = progressStore.get("concepts", {});
  return data && typeof data === "object" ? data : {};
}

/**
 * 讀取單一概念狀態物件 { state, lastSeen }
 */
export function getConceptRecord(conceptId, progressStore = window.AudreyProgress) {
  const all = getAllConceptProgress(progressStore);
  const rec = all[conceptId];
  if (!rec || typeof rec !== "object") {
    return { state: "unseen", lastSeen: null };
  }
  const state = Object.prototype.hasOwnProperty.call(STATE_RANK, rec.state) ? rec.state : "unseen";
  return { state, lastSeen: typeof rec.lastSeen === "string" ? rec.lastSeen : null };
}

/**
 * 升級概念狀態（只升不降），並更新 lastSeen 為今日 YYYY-MM-DD
 */
export function upgradeConceptState(
  conceptId,
  targetState,
  progressStore = window.AudreyProgress,
  now = new Date()
) {
  if (!conceptId || !Object.prototype.hasOwnProperty.call(STATE_RANK, targetState)) {
    return null;
  }
  const current = getConceptRecord(conceptId, progressStore);
  const nextState =
    STATE_RANK[targetState] >= STATE_RANK[current.state] ? targetState : current.state;
  const nextRecord = {
    state: nextState,
    lastSeen: getTodayDateStr(now),
  };
  if (progressStore && typeof progressStore.set === "function") {
    progressStore.set(["concepts", conceptId], nextRecord);
  }
  return nextRecord;
}

/**
 * 組合概念資料夾內的圖片相對路徑，並阻擋路徑穿越
 */
export function resolveConceptAsset(conceptId, relPath) {
  if (typeof relPath !== "string" || !relPath.trim()) return "";
  const cleaned = relPath.trim().replace(/\\/g, "/");
  if (cleaned.includes("..") || cleaned.startsWith("/") || /^[a-zA-Z]+:/.test(cleaned)) {
    return "";
  }
  if (cleaned.startsWith(`concepts/${conceptId}/`)) {
    return cleaned;
  }
  return `concepts/${conceptId}/${cleaned}`;
}

/**
 * 依進度統計各狀態與待複習數量
 */
export function summarizeConceptsProgress(manifestConcepts, progressStore = window.AudreyProgress, now = new Date()) {
  const all = getAllConceptProgress(progressStore);
  const counts = { total: 0, unseen: 0, seen: 0, matched: 0, used: 0, dueReview: 0 };
  const dueList = [];

  for (const item of manifestConcepts || []) {
    counts.total += 1;
    const raw = all[item.id];
    const state = raw && Object.prototype.hasOwnProperty.call(STATE_RANK, raw.state) ? raw.state : "unseen";
    counts[state] += 1;
    if (isConceptDueForReview(raw, now)) {
      counts.dueReview += 1;
      dueList.push(item);
    }
  }
  return { counts, dueList };
}
