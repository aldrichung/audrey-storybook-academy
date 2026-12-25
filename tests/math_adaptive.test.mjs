import test from "node:test";
import assert from "node:assert/strict";
import {
  LEVEL_UP_STREAK_REQUIRED,
  applyLevelUp,
  createEmptyMathState,
  getLevelUpSuggestion,
  getRecentHistory,
  getWeakTypeSummary,
  recordMathRound,
} from "../js/math/adaptive.js";
import { generateRound } from "../js/math/generator.js";

function makeItems(specs) {
  return specs.map(([type, correct, retries = 0]) => ({ type, correct, retries }));
}

test("recordMathRound records history, retries, and boosts weakTypes for wrong/retried questions", () => {
  const initial = createEmptyMathState(2);
  const { mathState, roundRecord, levelUpSuggestion } = recordMathRound(
    initial,
    {
      level: 2,
      date: "2026-12-25T10:00:00.000Z",
      items: makeItems([
        ["missing", false, 2],
        ["compare", true, 1],
        ["count", true, 0],
        ["number-order", true, 0],
        ["count", true, 0],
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
  assert.equal(mathState.weakTypes.missing, 2);
  assert.equal(mathState.weakTypes.compare, 1);
  assert.equal(mathState.weakTypes.count, undefined);
  assert.equal(mathState.streakPassCount, 1);
  assert.equal(levelUpSuggestion, null);

  // Feed recorded weakTypes into next round generator -> missing must appear boosted (+1 over baseline)
  let baseCount = 0;
  let weakCount = 0;
  const N = 120;
  for (let i = 0; i < N; i++) {
    baseCount += generateRound(2).questions.filter((q) => q.type === "missing").length;
    const nextRound = generateRound(2, { weakTypes: mathState.weakTypes });
    assert.equal(nextRound.questions.length, 5);
    assert.ok(new Set(nextRound.questions.map((q) => q.type)).size >= 2);
    weakCount += nextRound.questions.filter((q) => q.type === "missing").length;
  }
  assert.ok(
    weakCount / N >= baseCount / N + 1.0,
    `Recorded weakTypes should boost next round by >= +1 (got ${(weakCount / N).toFixed(2)} vs ${(baseCount / N).toFixed(2)})`
  );
});

test("First-try correct answers gradually decay weakTypes back to zero", () => {
  let state = createEmptyMathState(3);
  state = recordMathRound(state, {
    level: 3,
    items: makeItems([
      ["missing", false, 2],
      ["add", true, 0],
      ["add", true, 0],
      ["add", true, 0],
      ["choice", true, 0],
    ]),
  }).mathState;
  assert.equal(state.weakTypes.missing, 2);

  // Round 2: missing solved on first try twice -> decays 2 -> 0 (removed)
  state = recordMathRound(state, {
    level: 3,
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

test("3 consecutive rounds >= 80% triggers auto level-up suggestion; < 80% resets streak", () => {
  let state = createEmptyMathState(2);
  const passItems = makeItems([
    ["count", true, 0],
    ["compare", true, 0],
    ["missing", true, 0],
    ["number-order", true, 0],
    ["count", false, 2], // 4/5 = 80%
  ]);
  const failItems = makeItems([
    ["count", true, 0],
    ["compare", true, 0],
    ["missing", true, 0],
    ["number-order", false, 2],
    ["count", false, 2], // 3/5 = 60%
  ]);

  // 2 passes -> not yet suggested
  state = recordMathRound(state, { level: 2, items: passItems }, { autoLevelUp: true }).mathState;
  let res = recordMathRound(state, { level: 2, items: passItems }, { autoLevelUp: true });
  state = res.mathState;
  assert.equal(state.streakPassCount, 2);
  assert.equal(res.levelUpSuggestion, null);

  // Fail breaks streak -> resets to 0
  res = recordMathRound(state, { level: 2, items: failItems }, { autoLevelUp: true });
  state = res.mathState;
  assert.equal(state.streakPassCount, 0);
  assert.equal(res.levelUpSuggestion, null);

  // Now 3 consecutive >= 80% rounds -> triggers suggestion to L3
  for (let i = 1; i <= LEVEL_UP_STREAK_REQUIRED; i++) {
    res = recordMathRound(state, { level: 2, items: passItems }, { autoLevelUp: true });
    state = res.mathState;
    if (i < LEVEL_UP_STREAK_REQUIRED) {
      assert.equal(res.levelUpSuggestion, null);
    } else {
      assert.ok(res.levelUpSuggestion, "expected level-up suggestion on 3rd consecutive >=80% round");
      assert.equal(res.levelUpSuggestion.fromLevel, 2);
      assert.equal(res.levelUpSuggestion.toLevel, 3);
    }
  }

  // Applying level-up advances level and resets streak
  const upgraded = applyLevelUp(state, 3);
  assert.equal(upgraded.level, 3);
  assert.equal(upgraded.streakPassCount, 0);
});

test("Disabling settings.autoLevelUp suppresses level-up suggestion; L5 never suggests L6", () => {
  let state = createEmptyMathState(3);
  const perfectItems = makeItems([
    ["add", true, 0],
    ["add", true, 0],
    ["add", true, 0],
    ["missing", true, 0],
    ["choice", true, 0],
  ]);

  for (let i = 0; i < 3; i++) {
    state = recordMathRound(state, { level: 3, items: perfectItems }, { autoLevelUp: false }).mathState;
  }

  assert.equal(state.streakPassCount, 3);
  assert.equal(getLevelUpSuggestion(state, { autoLevelUp: false }), null);
  // Turning it back on should immediately surface suggestion
  const restored = getLevelUpSuggestion(state, { autoLevelUp: true });
  assert.ok(restored && restored.toLevel === 4);

  // At L5 (max level), never suggest upgrading even with 3+ streak
  let maxState = createEmptyMathState(5);
  for (let i = 0; i < 4; i++) {
    maxState = recordMathRound(maxState, { level: 5, items: perfectItems }, { autoLevelUp: true }).mathState;
  }
  assert.equal(getLevelUpSuggestion(maxState, { autoLevelUp: true }), null);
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
