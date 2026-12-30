import test from "node:test";
import assert from "node:assert/strict";
import {
  LEVEL_UP_STREAK_REQUIRED,
  MAX_LEVEL,
  applyLevelUp,
  clampLevel,
  createEmptyMathState,
  getLevelUpSuggestion,
  getRecentHistory,
  getWeakTypeSummary,
  normalizeMathState,
  recordMathRound,
} from "../js/math/adaptive.js";
import { generateRound } from "../js/math/generator.js";

function makeItems(specs) {
  return specs.map(([type, correct, retries = 0]) => ({ type, correct, retries }));
}

test("MAX_LEVEL is 7 and legacy audrey.progress.v2 L1~L5 math states load losslessly", () => {
  assert.equal(MAX_LEVEL, 7);
  assert.equal(clampLevel(7), 7);
  assert.equal(clampLevel(8), 1);
  assert.equal(clampLevel(0), 1);

  for (let legacyLevel = 1; legacyLevel <= 5; legacyLevel++) {
    const legacyRaw = {
      level: legacyLevel,
      totalStars: 42,
      roundsCompleted: 11,
      lastPlayed: "2026-12-28T09:00:00.000Z",
      history: [
        {
          date: "2026-12-28T09:00:00.000Z",
          level: legacyLevel,
          total: 5,
          correct: 4,
          accuracy: 80,
          stars: 4,
          wrongTypes: ["missing"],
          items: makeItems([
            ["missing", false, 2],
            ["count", true, 0],
            ["count", true, 0],
            ["compare", true, 0],
            ["number-order", true, 0],
          ]),
        },
      ],
      weakTypes: { missing: 3, compare: 1 },
      streakPassCount: 2,
    };

    const restored = normalizeMathState(legacyRaw);
    assert.equal(restored.level, legacyLevel, `legacy L${legacyLevel} must remain intact`);
    assert.equal(restored.totalStars, 42);
    assert.equal(restored.roundsCompleted, 11);
    assert.equal(restored.streakPassCount, 2);
    assert.equal(restored.history.length, 1);
    assert.deepEqual(restored.weakTypes, { missing: 3, compare: 1 });

    // Even when legacy weakTypes contains types not in the new L2, generateRound(2) must not crash
    const safeRound = generateRound(restored.level, { weakTypes: restored.weakTypes });
    assert.equal(safeRound.questions.length, 5);
  }
});

test("recordMathRound records history, retries, and boosts weakTypes including new L2/L5 types", () => {
  const initial = createEmptyMathState(2);
  const { mathState, roundRecord, levelUpSuggestion } = recordMathRound(
    initial,
    {
      level: 2,
      date: "2026-12-31T10:00:00.000Z",
      items: makeItems([
        ["make-ten", false, 2],
        ["ten-plus", true, 1],
        ["pack-ten", true, 0],
        ["pack-ten", true, 0],
        ["ten-plus", true, 0],
      ]),
    },
    { autoLevelUp: true }
  );

  assert.equal(roundRecord.correct, 4);
  assert.equal(roundRecord.accuracy, 80);
  assert.equal(roundRecord.stars, 4);
  assert.equal(mathState.totalStars, 4);
  assert.equal(mathState.roundsCompleted, 1);
  assert.equal(mathState.history.length, 1);
  assert.equal(mathState.weakTypes["make-ten"], 2);
  assert.equal(mathState.weakTypes["ten-plus"], 1);
  assert.equal(mathState.weakTypes["pack-ten"], undefined);
  assert.equal(mathState.streakPassCount, 1);
  assert.equal(levelUpSuggestion, null);

  const summary = getWeakTypeSummary(mathState);
  assert.equal(summary[0].type, "make-ten");
  assert.equal(summary[0].label, "十的好朋友");

  // Feed recorded weakTypes into next L2 round -> make-ten must be boosted by >= +1 over baseline
  let baseCount = 0;
  let weakCount = 0;
  const N = 120;
  for (let i = 0; i < N; i++) {
    baseCount += generateRound(2).questions.filter((q) => q.type === "make-ten").length;
    const nextRound = generateRound(2, { weakTypes: mathState.weakTypes });
    assert.equal(nextRound.questions.length, 5);
    assert.ok(new Set(nextRound.questions.map((q) => q.type)).size >= 2);
    weakCount += nextRound.questions.filter((q) => q.type === "make-ten").length;
  }
  assert.ok(
    weakCount / N >= baseCount / N + 1.0,
    `Recorded weakTypes should boost next round by >= +1 (got ${(weakCount / N).toFixed(2)} vs ${(baseCount / N).toFixed(2)})`
  );
});

test("First-try correct answers gradually decay weakTypes back to zero", () => {
  let state = createEmptyMathState(4);
  state = recordMathRound(state, {
    level: 4,
    items: makeItems([
      ["missing", false, 2],
      ["add", true, 0],
      ["add", true, 0],
      ["add", true, 0],
      ["choice", true, 0],
    ]),
  }).mathState;
  assert.equal(state.weakTypes.missing, 2);

  state = recordMathRound(state, {
    level: 4,
    items: makeItems([
      ["missing", true, 0],
      ["missing", true, 0],
      ["add", true, 0],
      ["add", true, 0],
      ["choice", true, 0],
    ]),
  }).mathState;
  assert.equal(state.weakTypes.missing, undefined);
  assert.equal(getWeakTypeSummary(state).length, 0);
});

test("3 consecutive rounds >= 80% upgrades sequentially through L1~L7; L7 never suggests L8", () => {
  let state = createEmptyMathState(1);
  const passItems = makeItems([
    ["count", true, 0],
    ["add", true, 0],
    ["subtract", true, 0],
    ["add", true, 0],
    ["count", false, 2], // 4/5 = 80%
  ]);
  const failItems = makeItems([
    ["count", true, 0],
    ["add", true, 0],
    ["subtract", true, 0],
    ["add", false, 2],
    ["count", false, 2], // 3/5 = 60%
  ]);

  // Verify fail resets streak
  state = recordMathRound(state, { level: 1, items: passItems }, { autoLevelUp: true }).mathState;
  state = recordMathRound(state, { level: 1, items: passItems }, { autoLevelUp: true }).mathState;
  assert.equal(state.streakPassCount, 2);
  state = recordMathRound(state, { level: 1, items: failItems }, { autoLevelUp: true }).mathState;
  assert.equal(state.streakPassCount, 0);

  // Climb from L1 -> L2 -> L3 -> L4 -> L5 -> L6 -> L7
  for (let currentLevel = 1; currentLevel < MAX_LEVEL; currentLevel++) {
    let res = null;
    for (let i = 1; i <= LEVEL_UP_STREAK_REQUIRED; i++) {
      res = recordMathRound(state, { level: currentLevel, items: passItems }, { autoLevelUp: true });
      state = res.mathState;
      if (i < LEVEL_UP_STREAK_REQUIRED) {
        assert.equal(res.levelUpSuggestion, null);
      } else {
        assert.ok(res.levelUpSuggestion, `expected level-up suggestion from L${currentLevel}`);
        assert.equal(res.levelUpSuggestion.fromLevel, currentLevel);
        assert.equal(res.levelUpSuggestion.toLevel, currentLevel + 1);
        assert.equal(res.levelUpSuggestion.toCode, `L${currentLevel + 1}`);
      }
    }
    state = applyLevelUp(state);
    assert.equal(state.level, currentLevel + 1);
    assert.equal(state.streakPassCount, 0);
  }

  assert.equal(state.level, 7);

  // At L7 (max level), never suggest upgrading even with 4+ streak
  for (let i = 0; i < 4; i++) {
    const res = recordMathRound(state, { level: 7, items: passItems }, { autoLevelUp: true });
    state = res.mathState;
    assert.equal(res.levelUpSuggestion, null);
  }
  assert.equal(getLevelUpSuggestion(state, { autoLevelUp: true }), null);
});

test("Disabling settings.autoLevelUp suppresses level-up suggestion until re-enabled", () => {
  let state = createEmptyMathState(5);
  const perfectItems = makeItems([
    ["bridge-ten", true, 0],
    ["bridge-ten", true, 0],
    ["bridge-ten", true, 0],
    ["bridge-ten", true, 0],
    ["ten-plus", true, 0],
  ]);

  for (let i = 0; i < 3; i++) {
    state = recordMathRound(state, { level: 5, items: perfectItems }, { autoLevelUp: false }).mathState;
  }

  assert.equal(state.streakPassCount, 3);
  assert.equal(getLevelUpSuggestion(state, { autoLevelUp: false }), null);
  const restored = getLevelUpSuggestion(state, { autoLevelUp: true });
  assert.ok(restored && restored.toLevel === 6 && restored.toCode === "L6");
});

test("getRecentHistory returns at most 10 latest rounds in reverse chronological order", () => {
  let state = createEmptyMathState(1);
  const items = makeItems([
    ["count", true, 0],
    ["add", true, 0],
    ["subtract", true, 0],
    ["add", true, 0],
    ["count", true, 0],
  ]);

  for (let i = 1; i <= 14; i++) {
    const day = String(i).padStart(2, "0");
    state = recordMathRound(state, {
      level: 1,
      date: `2026-12-${day}T12:00:00.000Z`,
      items,
    }).mathState;
  }

  const recent10 = getRecentHistory(state, 10);
  assert.equal(recent10.length, 10);
  assert.equal(recent10[0].date, "2026-12-14T12:00:00.000Z");
  assert.equal(recent10[9].date, "2026-12-05T12:00:00.000Z");
});
