import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_TIMEOUT_MS,
  GEMINI_INTERACTIONS_ENDPOINT,
  buildScoreRequestBody,
  evaluateStep5Criteria,
  parseGeminiScorePayload,
  sanitizePositiveText,
  scoreNarrativeRecording,
  testGeminiConnection,
} from "../js/narrative/gemini-scorer.js";
import {
  STEP5_HINT_MODES,
  clearGeminiApiKey,
  getGeminiApiKey,
  getNarrativeRecord,
  getStep5HintMode,
  isStep5Unlocked,
  recordNarrativePass,
  recordStep5Miss,
  recordStep5Pass,
  setGeminiApiKey,
} from "../js/narrative/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const SAMPLE_RUBRIC = {
  who: ["小朋友", "女孩", "小孩"],
  where: ["海邊", "沙灘"],
  what: ["看夕陽", "散步"],
  sceneDescription: "傍晚橘紅色的天空下，小朋友在海邊沙灘上看夕陽。",
};

function makeInteractionsOkResponse(jsonText) {
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        id: "int_mock_1",
        status: "completed",
        steps: [
          {
            type: "model_output",
            content: [{ type: "text", text: jsonText }],
          },
        ],
      };
    },
  };
}

function captureConsoleCalls() {
  const logs = [];
  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;
  console.log = (...args) => logs.push(args.map(String).join(" "));
  console.warn = (...args) => logs.push(args.map(String).join(" "));
  console.error = (...args) => logs.push(args.map(String).join(" "));
  return {
    logs,
    restore() {
      console.log = origLog;
      console.warn = origWarn;
      console.error = origError;
    },
  };
}

describe("Issue #28 Gemini Step 5 Scorer (gemini-scorer.js)", () => {
  it("uses latest Gemini 4 Hydrogen model and Interactions API endpoint without legacy models", () => {
    assert.equal(DEFAULT_GEMINI_MODEL, "gemini-4-hydrogen");
    assert.equal(GEMINI_INTERACTIONS_ENDPOINT, "https://generativelanguage.googleapis.com/v1/interactions");
    assert.equal(DEFAULT_TIMEOUT_MS, 15000);

    const body = buildScoreRequestBody({
      audioBase64: "UklGRg==",
      mimeType: "audio/webm;codecs=opus",
      rubric: SAMPLE_RUBRIC,
    });
    assert.equal(body.model, "gemini-4-hydrogen");
    assert.equal(body.store, false);
    assert.equal(body.input[0].type, "audio");
    assert.equal(body.input[0].mime_type, "audio/webm");
    assert.equal(body.input[0].data, "UklGRg==");
    assert.equal(body.response_format.type, "json_schema");
    assert.deepEqual(body.response_format.json_schema.schema.required, [
      "who",
      "where",
      "what",
      "fullSentence",
      "transcript",
      "encouragement",
      "hint",
    ]);
  });

  it("evaluates pass criteria: >= 2 of (who/where/what) AND fullSentence === true", () => {
    assert.equal(evaluateStep5Criteria({ who: true, where: true, what: false, fullSentence: true }).passed, true);
    assert.equal(evaluateStep5Criteria({ who: true, where: true, what: true, fullSentence: true }).passed, true);
    assert.equal(evaluateStep5Criteria({ who: true, where: false, what: false, fullSentence: true }).passed, false);
    assert.equal(evaluateStep5Criteria({ who: true, where: true, what: true, fullSentence: false }).passed, false);
  });

  it("passes on valid Gemini structured JSON and sends API key strictly in x-goog-api-key header (never URL/console)", async () => {
    const fakeKey = "AIzaSyMockSecretKeyForUnitTest999999";
    const captured = [];
    const spyConsole = captureConsoleCalls();

    try {
      const res = await scoreNarrativeRecording({
        apiKey: fakeKey,
        audioBase64: "AAAA",
        mimeType: "audio/webm",
        rubric: SAMPLE_RUBRIC,
        isOnline: true,
        fetchImpl: async (url, init) => {
          captured.push({ url, init });
          return makeInteractionsOkResponse(
            JSON.stringify({
              who: true,
              where: true,
              what: false,
              fullSentence: true,
              transcript: "小朋友在海邊。",
              encouragement: "很不錯！你說出小朋友在海邊囉！",
              hint: "下次可以加上小朋友在做什麼，沒有錯喔！",
            })
          );
        },
      });

      assert.equal(res.ok, true);
      assert.equal(res.fallbackToParent, false);
      assert.equal(res.passed, true);
      assert.equal(res.hitCount, 2);
      assert.deepEqual(res.missingElements, ["what"]);
      assert.equal(res.attempts, 1);

      // 確認回饋絕對不含「錯」字
      assert.equal(res.result.encouragement.includes("錯"), false);
      assert.equal(res.result.hint.includes("錯"), false);

      // 安全檢查：Key 僅出現在 x-goog-api-key header，不出現在 URL 與 console
      assert.equal(captured.length, 1);
      assert.equal(captured[0].url.includes(fakeKey), false);
      assert.equal(captured[0].url.includes("?key="), false);
      assert.equal(captured[0].init.headers["x-goog-api-key"], fakeKey);
      assert.equal(spyConsole.logs.join("\n").includes(fakeKey), false);
    } finally {
      spyConsole.restore();
    }
  });

  it("marks fail (passed: false) when fewer than 2 elements or not full sentence, with positive non-錯 feedback", async () => {
    const res = await scoreNarrativeRecording({
      apiKey: "AIzaSyMockUnitKey12345678",
      audioBase64: "AAAA",
      rubric: SAMPLE_RUBRIC,
      isOnline: true,
      fetchImpl: async () =>
        makeInteractionsOkResponse(
          JSON.stringify({
            who: true,
            where: false,
            what: false,
            fullSentence: false,
            transcript: "小朋友",
            encouragement: "答錯沒關係，你有說出小朋友！",
            hint: "說錯了嗎？再看看在哪裡和做什麼！",
          })
        ),
    });

    assert.equal(res.ok, true);
    assert.equal(res.fallbackToParent, false);
    assert.equal(res.passed, false);
    assert.deepEqual(res.missingElements, ["where", "what"]);
    assert.equal(res.result.encouragement.includes("錯"), false);
    assert.equal(res.result.hint.includes("錯"), false);
  });

  it("retries once on invalid JSON and succeeds if second response is valid", async () => {
    let callCount = 0;
    const res = await scoreNarrativeRecording({
      apiKey: "AIzaSyMockUnitKey12345678",
      audioBase64: "AAAA",
      rubric: SAMPLE_RUBRIC,
      isOnline: true,
      fetchImpl: async () => {
        callCount += 1;
        if (callCount === 1) {
          return makeInteractionsOkResponse("{broken-json!!!");
        }
        return makeInteractionsOkResponse(
          JSON.stringify({
            who: true,
            where: true,
            what: true,
            fullSentence: true,
            transcript: "小朋友在海邊看夕陽",
            encouragement: "太棒了！說得非常完整！",
            hint: "可以再多說說天空的顏色喔！",
          })
        );
      },
    });

    assert.equal(callCount, 2);
    assert.equal(res.ok, true);
    assert.equal(res.passed, true);
    assert.equal(res.attempts, 2);
  });

  it("retries once on invalid JSON and falls back to parent buttons when retry also fails", async () => {
    let callCount = 0;
    const res = await scoreNarrativeRecording({
      apiKey: "AIzaSyMockUnitKey12345678",
      audioBase64: "AAAA",
      rubric: SAMPLE_RUBRIC,
      isOnline: true,
      fetchImpl: async () => {
        callCount += 1;
        return makeInteractionsOkResponse("not valid json at all");
      },
    });

    assert.equal(callCount, 2);
    assert.equal(res.ok, false);
    assert.equal(res.fallbackToParent, true);
    assert.equal(res.reason, "invalid-json");
    assert.equal(res.attempts, 2);
    assert.equal(res.message.includes("錯"), false);
  });

  it("aborts and falls back to parent buttons on timeout (15s default, parameterized fast in unit test)", async () => {
    let aborted = false;
    const res = await scoreNarrativeRecording({
      apiKey: "AIzaSyMockUnitKey12345678",
      audioBase64: "AAAA",
      rubric: SAMPLE_RUBRIC,
      isOnline: true,
      timeoutMs: 40,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          if (init && init.signal) {
            init.signal.addEventListener("abort", () => {
              aborted = true;
              const err = new Error("Aborted");
              err.name = "AbortError";
              reject(err);
            });
          }
        }),
    });

    assert.equal(aborted, true);
    assert.equal(res.ok, false);
    assert.equal(res.fallbackToParent, true);
    assert.equal(res.reason, "timeout");
    assert.equal(res.message.includes("錯"), false);
  });

  it("immediately falls back to parent buttons without API key or while offline (zero fetch calls)", async () => {
    let fetchCalled = false;
    const mockFetch = async () => {
      fetchCalled = true;
      return makeInteractionsOkResponse("{}");
    };

    const noKeyRes = await scoreNarrativeRecording({
      apiKey: "",
      audioBase64: "AAAA",
      rubric: SAMPLE_RUBRIC,
      fetchImpl: mockFetch,
    });
    assert.equal(noKeyRes.ok, false);
    assert.equal(noKeyRes.fallbackToParent, true);
    assert.equal(noKeyRes.reason, "no-key");
    assert.equal(fetchCalled, false);

    const offlineRes = await scoreNarrativeRecording({
      apiKey: "AIzaSyMockUnitKey12345678",
      audioBase64: "AAAA",
      rubric: SAMPLE_RUBRIC,
      isOnline: false,
      fetchImpl: mockFetch,
    });
    assert.equal(offlineRes.ok, false);
    assert.equal(offlineRes.fallbackToParent, true);
    assert.equal(offlineRes.reason, "offline");
    assert.equal(fetchCalled, false);
  });

  it("testGeminiConnection passes key only via header and never leaks key in URL, message, or console", async () => {
    const secret = "AIzaSyConnectionProbeSecret77777";
    const spyConsole = captureConsoleCalls();
    let seenUrl = "";
    let seenHeader = "";

    try {
      const okRes = await testGeminiConnection(secret, {
        isOnline: true,
        fetchImpl: async (url, init) => {
          seenUrl = url;
          seenHeader = init.headers["x-goog-api-key"];
          return makeInteractionsOkResponse("OK");
        },
      });
      assert.equal(okRes.ok, true);
      assert.equal(seenUrl.includes(secret), false);
      assert.equal(seenUrl.includes("?key="), false);
      assert.equal(seenHeader, secret);
      assert.equal(okRes.message.includes(secret), false);

      const failRes = await testGeminiConnection(secret, {
        isOnline: true,
        fetchImpl: async () => ({ ok: false, status: 403, async json() { return {}; } }),
      });
      assert.equal(failRes.ok, false);
      assert.equal(failRes.reason, "auth-failed");
      assert.equal(failRes.message.includes(secret), false);
      assert.equal(failRes.message.includes("錯"), false);
      assert.equal(spyConsole.logs.join("\n").includes(secret), false);
    } finally {
      spyConsole.restore();
    }
  });

  it("sanitizes any occurrence of 錯 from positive feedback text", () => {
    const samples = [
      "答錯了沒關係",
      "錯誤的地方再想想",
      "很不錯喔",
      "沒有錯！",
      "錯",
    ];
    for (const s of samples) {
      const out = sanitizePositiveText(s);
      assert.equal(out.includes("錯"), false, `Expected no 錯 in: ${out}`);
    }
    const parsed = parseGeminiScorePayload('{"who":true,"where":true}');
    assert.equal(parsed.ok, false);
  });
});

describe("Issue #28 Step 5 Hint Fading, Retreat & Key Storage (store.js)", () => {
  function createMockProgress() {
    const state = { narrative: {}, settings: { autoLevelUp: true } };
    return {
      state,
      get(pathArg, def) {
        const segs = Array.isArray(pathArg) ? pathArg : String(pathArg).split(".");
        let cur = state;
        for (const s of segs) {
          if (cur == null || !(s in cur)) return def;
          cur = cur[s];
        }
        return structuredClone(cur);
      },
      set(pathArg, val) {
        const segs = Array.isArray(pathArg) ? pathArg : String(pathArg).split(".");
        let cur = state;
        for (let i = 0; i < segs.length - 1; i += 1) {
          if (!cur[segs[i]] || typeof cur[segs[i]] !== "object") cur[segs[i]] = {};
          cur = cur[segs[i]];
        }
        cur[segs[segs.length - 1]] = structuredClone(val);
        return val;
      },
    };
  }

  it("fades hints: cards -> (2 consecutive passes) question-only -> (next pass) hidden; miss retreats to step 4", () => {
    const store = createMockProgress();
    const sceneId = "sunset-beach-walk";

    assert.equal(isStep5Unlocked(getNarrativeRecord(sceneId, store)), false);

    // Completing Step 4 unlocks Step 5 while preserving step=4 & passes=1
    const afterStep4 = recordNarrativePass(sceneId, store);
    assert.equal(afterStep4.step, 4);
    assert.equal(afterStep4.passes, 1);
    assert.equal(isStep5Unlocked(afterStep4), true);
    assert.equal(getStep5HintMode(afterStep4.step5Streak), STEP5_HINT_MODES.CARDS);

    // Step 5 pass #1 -> still cards
    const p1 = recordStep5Pass(sceneId, store);
    assert.equal(p1.step, 5);
    assert.equal(p1.step5Streak, 1);
    assert.equal(p1.hintMode, STEP5_HINT_MODES.CARDS);

    // Step 5 pass #2 (consecutive 2 passes) -> question-only
    const p2 = recordStep5Pass(sceneId, store);
    assert.equal(p2.step, 5);
    assert.equal(p2.step5Streak, 2);
    assert.equal(p2.hintMode, STEP5_HINT_MODES.QUESTION_ONLY);

    // Step 5 pass #3 -> hidden
    const p3 = recordStep5Pass(sceneId, store);
    assert.equal(p3.step, 5);
    assert.equal(p3.step5Streak, 3);
    assert.equal(p3.hintMode, STEP5_HINT_MODES.HIDDEN);

    // Step 5 miss -> retreats to step 4 and resets hint cards
    const missed = recordStep5Miss(sceneId, store);
    assert.equal(missed.step, 4);
    assert.equal(missed.step5Streak, 0);
    assert.equal(missed.hintMode, STEP5_HINT_MODES.CARDS);
  });

  it("stores and clears geminiKey via AudreyProgress settings.geminiKey", () => {
    const store = createMockProgress();
    assert.equal(getGeminiApiKey(store), "");
    setGeminiApiKey("  AIzaSyLocalOnlyKey12345  ", store);
    assert.equal(getGeminiApiKey(store), "AIzaSyLocalOnlyKey12345");
    assert.equal(store.state.settings.geminiKey, "AIzaSyLocalOnlyKey12345");
    clearGeminiApiKey(store);
    assert.equal(getGeminiApiKey(store), "");
    assert.equal("geminiKey" in store.state.settings, false);
  });

  it("static security audit: js/narrative/* never uses ?key= query string or console logging", () => {
    const dir = path.join(ROOT, "js", "narrative");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
    for (const file of files) {
      const content = fs.readFileSync(path.join(dir, file), "utf8");
      assert.equal(content.includes("?key="), false, `${file} must never pass API key in URL query`);
      assert.equal(/\bconsole\.(log|warn|error|info|debug)\s*\(/.test(content), false, `${file} must not log to console`);
    }
  });
});
