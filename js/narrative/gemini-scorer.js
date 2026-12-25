// 看圖說故事階梯 5：Gemini 多模態語音評分引擎（獨立純模組，無 DOM 依賴）
// 依據 Gemini API 最新文件（Interactions API + gemini-4-hydrogen）：
// - 端點：POST https://generativelanguage.googleapis.com/v1/interactions
// - 認證：一律使用 HTTP Header `x-goog-api-key`（嚴禁將 Key 放入 URL query string）
// - 隱私：明確設定 `store: false`，不於雲端保留幼兒錄音互動紀錄
// - 容錯：不合法 JSON 自動重試 1 次；請求逾時（預設 15 秒）、無 Key、離線或 API 錯誤皆自動切換家長備援

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";
export const FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1/interactions";
export const GEMINI_API_REVISION = "2026-05-20";
export const DEFAULT_TIMEOUT_MS = 15000;
export const MAX_INVALID_JSON_RETRIES = 1;

export const SCORE_RESPONSE_SCHEMA = Object.freeze({
  type: "object",
  properties: {
    who: {
      type: "boolean",
      description: "孩子是否有說出圖片中的人物或角色（誰），採幼兒口語同義寬鬆比對。",
    },
    where: {
      type: "boolean",
      description: "孩子是否有說出地點或場景（在哪裡），採幼兒口語同義寬鬆比對。",
    },
    what: {
      type: "boolean",
      description: "孩子是否有說出動作或事件（做什麼），採幼兒口語同義寬鬆比對。",
    },
    fullSentence: {
      type: "boolean",
      description: "孩子是否說出大致連貫的完整句子（而非單一詞彙）。",
    },
    transcript: {
      type: "string",
      description: "以台灣繁體中文轉寫孩子說出的話；若聽不清楚可留空字串。",
    },
    encouragement: {
      type: "string",
      description: "給 5～6 歲台灣孩子的溫暖口語鼓勵（全程正向，嚴禁出現「錯」字）。",
    },
    hint: {
      type: "string",
      description: "給孩子的溫柔一句提示（指出還能補充哪個要素；全程正向，嚴禁出現「錯」字）。",
    },
  },
  required: ["who", "where", "what", "fullSentence", "transcript", "encouragement", "hint"],
  additionalProperties: false,
});

/**
 * 淨化給幼兒閱讀的回饋文字，確保 100% 正向溫暖且絕對不含「錯」字
 */
export function sanitizePositiveText(text, fallback = "你說得好勇敢，我們一起再試試看喔！") {
  const raw = typeof text === "string" ? text.trim() : "";
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/沒有錯/g, "很棒")
    .replace(/沒錯/g, "沒問題")
    .replace(/不錯/g, "很棒")
    .replace(/答錯了?/g, "再試一次")
    .replace(/說錯了?/g, "可以再補充一下")
    .replace(/講錯了?/g, "可以再補充一下")
    .replace(/錯誤/g, "小地方")
    .replace(/錯了/g, "差一點點")
    .replace(/錯/g, "再調整一下")
    .trim();
  return cleaned || fallback;
}

/**
 * 達標判定：三要素（who / where / what）至少 2 個為 true，且 fullSentence === true
 */
export function evaluateStep5Criteria(score) {
  const safe = score && typeof score === "object" ? score : {};
  const who = safe.who === true;
  const where = safe.where === true;
  const what = safe.what === true;
  const fullSentence = safe.fullSentence === true;
  const missingElements = [];
  if (!who) missingElements.push("who");
  if (!where) missingElements.push("where");
  if (!what) missingElements.push("what");
  const hitCount = 3 - missingElements.length;
  const passed = hitCount >= 2 && fullSentence;
  return {
    passed,
    hitCount,
    missingElements,
    fullSentence,
  };
}

/**
 * 依場景 rubric 組合結構化評分提示詞
 */
export function buildRubricPrompt(rubric = {}) {
  const whoList = Array.isArray(rubric.who) ? rubric.who.filter(Boolean).join("、") : "";
  const whereList = Array.isArray(rubric.where) ? rubric.where.filter(Boolean).join("、") : "";
  const whatList = Array.isArray(rubric.what) ? rubric.what.filter(Boolean).join("、") : "";
  const desc = typeof rubric.sceneDescription === "string" ? rubric.sceneDescription.trim() : "";

  return [
    "你是一位溫柔、充滿耐心的台灣幼兒園語言老師，正在聽 5～6 歲的小女孩（Audrey）看著一張圖片練習「自由說故事」。",
    "請聆聽這段音檔，根據下方的評分參考（rubric），以寬鬆、鼓勵幼兒口語表達的標準評估她有沒有說出「誰」、「在哪裡」、「做什麼」以及是否說出完整句。",
    "",
    `【參考圖片描述】${desc || "請依下列關鍵詞判斷"}`,
    `【誰（who）可接受說法】${whoList || "圖中主要人物或動物"}`,
    `【在哪裡（where）可接受說法】${whereList || "圖中主要場景地點"}`,
    `【做什麼（what）可接受說法】${whatList || "圖中主要動作或事件"}`,
    "",
    "【評分與回饋規則】",
    "1. 只要孩子說出合理同義詞或相近表達，即視為該要素 true。",
    "2. fullSentence：只要有主詞＋動作或地點＋動作等連貫句子即為 true；若只說單一個詞則為 false。",
    "3. encouragement 與 hint 請用台灣繁體中文口語，語氣溫暖正向，絕對不可以出現「錯」字或責備語氣。",
    "4. 僅回傳符合 JSON Schema 的純 JSON 物件，不要加任何額外說明文字。",
  ].join("\n");
}

/**
 * 建構最新 Gemini Interactions API（POST /v1/interactions）請求 Body
 */
export function buildScoreRequestBody({
  audioBase64,
  mimeType = "audio/webm",
  rubric = {},
  model = DEFAULT_GEMINI_MODEL,
}) {
  const cleanMime = String(mimeType || "audio/webm").split(";")[0].trim() || "audio/webm";
  const cleanData = String(audioBase64 || "").replace(/^data:[^,]+,/, "").trim();
  return {
    model: model || DEFAULT_GEMINI_MODEL,
    store: false,
    input: [
      {
        type: "audio",
        mime_type: cleanMime,
        data: cleanData,
      },
      {
        type: "text",
        text: buildRubricPrompt(rubric),
      },
    ],
    generation_config: {
      thinking_level: "low",
    },
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "narrative_step5_score",
        schema: SCORE_RESPONSE_SCHEMA,
      },
    },
  };
}

/**
 * 從 Gemini Interactions API（或相容格式）JSON 回應中提取文字內容
 */
export function extractResponseText(payload) {
  if (!payload || typeof payload !== "object") return "";

  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  // Interactions API steps 格式：從最後一個 model_output step 擷取文字
  if (Array.isArray(payload.steps)) {
    for (let i = payload.steps.length - 1; i >= 0; i -= 1) {
      const step = payload.steps[i];
      if (!step || step.type !== "model_output") continue;
      if (Array.isArray(step.content)) {
        const text = step.content
          .filter((part) => part && part.type === "text" && typeof part.text === "string")
          .map((part) => part.text)
          .join("")
          .trim();
        if (text) return text;
      }
    }
  }

  // 相容 outputs 陣列格式（部分早期 Interactions API 範例）
  if (Array.isArray(payload.outputs)) {
    const text = payload.outputs
      .filter((part) => part && part.type === "text" && typeof part.text === "string")
      .map((part) => part.text)
      .join("")
      .trim();
    if (text) return text;
  }

  // 相容 generateContent candidates 格式（以防代理或測試回應使用）
  if (Array.isArray(payload.candidates) && payload.candidates.length > 0) {
    const parts = payload.candidates[0]?.content?.parts;
    if (Array.isArray(parts)) {
      const text = parts
        .filter((part) => part && typeof part.text === "string")
        .map((part) => part.text)
        .join("")
        .trim();
      if (text) return text;
    }
  }

  return "";
}

/**
 * 嚴格解析並驗證評分 JSON（四個布林欄位必須明確存在且為 boolean）
 */
export function parseGeminiScorePayload(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { ok: false, error: "empty-response" };
  }

  let candidate = rawText.trim();
  const fenceMatch = candidate.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    candidate = fenceMatch[1].trim();
  }

  let parsed;
  try {
    parsed = JSON.parse(candidate);
  } catch (_) {
    return { ok: false, error: "invalid-json" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "invalid-shape" };
  }

  const boolKeys = ["who", "where", "what", "fullSentence"];
  for (const key of boolKeys) {
    if (typeof parsed[key] !== "boolean") {
      return { ok: false, error: `missing-or-invalid-${key}` };
    }
  }

  if (parsed.transcript !== undefined && typeof parsed.transcript !== "string") {
    return { ok: false, error: "invalid-transcript" };
  }
  if (parsed.encouragement !== undefined && typeof parsed.encouragement !== "string") {
    return { ok: false, error: "invalid-encouragement" };
  }
  if (parsed.hint !== undefined && typeof parsed.hint !== "string") {
    return { ok: false, error: "invalid-hint" };
  }

  const criteria = evaluateStep5Criteria(parsed);
  const defaultEncouragement = criteria.passed
    ? "哇！你把圖片說得好清楚，真是小小說故事達人！"
    : "你很勇敢開口說故事喔，已經說得很棒了！";
  const defaultHint = buildGentleMissingHint(criteria.missingElements, criteria.fullSentence);

  return {
    ok: true,
    value: {
      who: parsed.who,
      where: parsed.where,
      what: parsed.what,
      fullSentence: parsed.fullSentence,
      transcript: typeof parsed.transcript === "string" ? parsed.transcript.trim() : "",
      encouragement: sanitizePositiveText(parsed.encouragement, defaultEncouragement),
      hint: sanitizePositiveText(parsed.hint, defaultHint),
    },
  };
}

export function buildGentleMissingHint(missingElements = [], fullSentence = true) {
  const labels = { who: "誰", where: "在哪裡", what: "做什麼" };
  const missingNames = missingElements.map((k) => labels[k]).filter(Boolean);
  if (missingNames.length > 0 && !fullSentence) {
    return `再看看圖片，試著把「${missingNames.join("、")}」連成一句完整的話說出來喔！`;
  }
  if (missingNames.length > 0) {
    return `再看看閃爍的小提示卡，加上「${missingNames.join("、")}」會更精彩喔！`;
  }
  if (!fullSentence) {
    return "你已經想到重點囉！試著把詞連成一句完整的話說出來喔！";
  }
  return "可以試著再多描述一個你最喜歡的小細節喔！";
}

function buildAuthHeaders(apiKey) {
  return {
    "Content-Type": "application/json",
    "x-goog-api-key": apiKey,
    "Api-Revision": GEMINI_API_REVISION,
  };
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs) {
  const hasAbort = typeof AbortController === "function";
  const controller = hasAbort ? new AbortController() : null;
  let timedOut = false;
  let timerId = null;

  const timeoutPromise = new Promise((_, reject) => {
    if (timeoutMs > 0) {
      timerId = setTimeout(() => {
        timedOut = true;
        if (controller) {
          try {
            controller.abort();
          } catch (_) {}
        }
        const err = new Error("Request timed out");
        err.name = "TimeoutError";
        reject(err);
      }, timeoutMs);
    }
  });

  const reqInit = controller ? { ...init, signal: controller.signal } : init;
  try {
    const response = await Promise.race([fetchImpl(url, reqInit), timeoutPromise]);
    return response;
  } catch (err) {
    if (timedOut || (err && (err.name === "AbortError" || err.name === "TimeoutError"))) {
      const timeoutErr = new Error("Request timed out");
      timeoutErr.name = "TimeoutError";
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

function detectOnline(explicitOnline) {
  if (typeof explicitOnline === "boolean") return explicitOnline;
  if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
    return navigator.onLine;
  }
  return true;
}

/**
 * 呼叫 Gemini Interactions API 進行階梯 5 自由說評分
 * - 絕不將 apiKey 寫入 URL 或輸出到 console
 * - 不合法 JSON 自動重試 1 次；仍失敗則回傳 fallbackToParent: true
 * - 逾時（預設 15 秒）、無 Key、離線、HTTP/網路錯誤皆回傳 fallbackToParent: true
 */
export async function scoreNarrativeRecording({
  apiKey,
  audioBase64,
  mimeType = "audio/webm",
  rubric = {},
  model = DEFAULT_GEMINI_MODEL,
  endpoint = GEMINI_INTERACTIONS_ENDPOINT,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxInvalidJsonRetries = MAX_INVALID_JSON_RETRIES,
  fetchImpl = typeof globalThis !== "undefined" ? globalThis.fetch : undefined,
  isOnline,
} = {}) {
  const cleanKey = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!cleanKey) {
    return {
      ok: false,
      fallbackToParent: true,
      reason: "no-key",
      attempts: 0,
      message: "尚未設定 Gemini API Key，已自動切換為家長幫忙打氣模式！",
    };
  }

  if (!detectOnline(isOnline)) {
    return {
      ok: false,
      fallbackToParent: true,
      reason: "offline",
      attempts: 0,
      message: "目前處於離線狀態，已自動切換為家長幫忙打氣模式！",
    };
  }

  const cleanAudio = String(audioBase64 || "").replace(/^data:[^,]+,/, "").trim();
  if (!cleanAudio) {
    return {
      ok: false,
      fallbackToParent: true,
      reason: "no-audio",
      attempts: 0,
      message: "沒有收到錄音內容，你可以重錄一次或請家長幫忙按下按鈕喔！",
    };
  }

  if (typeof fetchImpl !== "function") {
    return {
      ok: false,
      fallbackToParent: true,
      reason: "no-fetch",
      attempts: 0,
      message: "目前環境無法連線語音評分，已自動切換為家長幫忙打氣模式！",
    };
  }

  const maxAttempts = 1 + Math.max(0, Math.floor(Number(maxInvalidJsonRetries) || 0));
  const bodyObj = buildScoreRequestBody({
    audioBase64: cleanAudio,
    mimeType,
    rubric,
    model,
  });
  const bodyJson = JSON.stringify(bodyObj);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let response;
    try {
      response = await fetchWithTimeout(
        fetchImpl,
        endpoint,
        {
          method: "POST",
          headers: buildAuthHeaders(cleanKey),
          body: bodyJson,
        },
        timeoutMs
      );
    } catch (err) {
      if (err && (err.name === "TimeoutError" || err.name === "AbortError")) {
        return {
          ok: false,
          fallbackToParent: true,
          reason: "timeout",
          attempts: attempt,
          message: "等待語音評分超過時間囉，已自動切換為家長幫忙打氣模式！",
        };
      }
      return {
        ok: false,
        fallbackToParent: true,
        reason: "network-error",
        attempts: attempt,
        message: "網路暫時連線不順暢，已自動切換為家長幫忙打氣模式！",
      };
    }

    if (!response || !response.ok) {
      const status = response ? response.status : 0;
      return {
        ok: false,
        fallbackToParent: true,
        reason: "api-error",
        status,
        attempts: attempt,
        message:
          status === 401 || status === 403
            ? "Gemini API Key 驗證未通過，已自動切換為家長幫忙打氣模式！"
            : status === 429
            ? "今天語音評分配額暫時用完囉，已自動切換為家長幫忙打氣模式！"
            : "語音評分服務暫時忙碌中，已自動切換為家長幫忙打氣模式！",
      };
    }

    let payload;
    try {
      payload = await response.json();
    } catch (_) {
      if (attempt < maxAttempts) continue;
      return {
        ok: false,
        fallbackToParent: true,
        reason: "invalid-json",
        attempts: attempt,
        message: "語音評分回應暫時無法判讀，已自動切換為家長幫忙打氣模式！",
      };
    }

    const rawText = extractResponseText(payload);
    const parsed = parseGeminiScorePayload(rawText);
    if (!parsed.ok) {
      if (attempt < maxAttempts) continue;
      return {
        ok: false,
        fallbackToParent: true,
        reason: "invalid-json",
        attempts: attempt,
        message: "語音評分回應格式暫時不完整，已自動切換為家長幫忙打氣模式！",
      };
    }

    const criteria = evaluateStep5Criteria(parsed.value);
    return {
      ok: true,
      fallbackToParent: false,
      passed: criteria.passed,
      hitCount: criteria.hitCount,
      missingElements: criteria.missingElements,
      attempts: attempt,
      model: model || DEFAULT_GEMINI_MODEL,
      result: parsed.value,
    };
  }

  return {
    ok: false,
    fallbackToParent: true,
    reason: "invalid-json",
    attempts: maxAttempts,
    message: "語音評分暫時無法判讀，已自動切換為家長幫忙打氣模式！",
  };
}

/**
 * 設定頁「測試連線」：以 x-goog-api-key header 發送輕量請求驗證 API Key 可用性
 * 絕不將 Key 寫入 URL 或輸出至 console
 */
export async function testGeminiConnection(
  apiKey,
  {
    model = DEFAULT_GEMINI_MODEL,
    endpoint = GEMINI_INTERACTIONS_ENDPOINT,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetchImpl = typeof globalThis !== "undefined" ? globalThis.fetch : undefined,
    isOnline,
  } = {}
) {
  const cleanKey = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!cleanKey) {
    return {
      ok: false,
      reason: "no-key",
      message: "請先貼上 Google Gemini API Key 再測試連線喔！",
    };
  }
  if (cleanKey.length < 12 || /\s/.test(cleanKey)) {
    return {
      ok: false,
      reason: "invalid-format",
      message: "API Key 格式看起來不太完整，請確認沒有多餘空白或漏字喔！",
    };
  }
  if (!detectOnline(isOnline)) {
    return {
      ok: false,
      reason: "offline",
      message: "目前沒有網路連線，請連上網路後再測試連線。",
    };
  }
  if (typeof fetchImpl !== "function") {
    return {
      ok: false,
      reason: "no-fetch",
      message: "目前瀏覽器環境不支援連線測試。",
    };
  }

  const probeBody = JSON.stringify({
    model: model || DEFAULT_GEMINI_MODEL,
    store: false,
    input: "請只回覆「OK」。",
    generation_config: {
      thinking_level: "low",
    },
  });

  try {
    const response = await fetchWithTimeout(
      fetchImpl,
      endpoint,
      {
        method: "POST",
        headers: buildAuthHeaders(cleanKey),
        body: probeBody,
      },
      timeoutMs
    );

    if (response && response.ok) {
      return {
        ok: true,
        status: response.status,
        model: model || DEFAULT_GEMINI_MODEL,
        message: `✅ 連線成功！已確認可使用最新模型（${model || DEFAULT_GEMINI_MODEL}），自由說評分已就緒。`,
      };
    }

    const status = response ? response.status : 0;
    if (status === 401 || status === 403) {
      return {
        ok: false,
        status,
        reason: "auth-failed",
        message: "連線未通過（401/403）：請確認 API Key 是否正確，或網站 referrer 限制是否包含目前網址。",
      };
    }
    if (status === 429) {
      return {
        ok: false,
        status,
        reason: "quota-exceeded",
        message: "目前已達 API 配額上限（429），請稍後再試或檢查 Google AI Studio 配額設定。",
      };
    }
    return {
      ok: false,
      status,
      reason: "api-error",
      message: `連線暫時未成功（HTTP ${status || "未知"}），請稍後再試。`,
    };
  } catch (err) {
    if (err && (err.name === "TimeoutError" || err.name === "AbortError")) {
      return {
        ok: false,
        reason: "timeout",
        message: "連線測試逾時，請檢查網路狀態後再試一次。",
      };
    }
    return {
      ok: false,
      reason: "network-error",
      message: "無法連線至 Gemini 伺服器，請確認網路連線或稍後再試。",
    };
  }
}
