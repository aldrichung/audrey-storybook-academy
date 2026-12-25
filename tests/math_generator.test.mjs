import test from "node:test";
import assert from "node:assert/strict";
import {
  LEVELS,
  QUESTION_TYPES,
  ROUND_SIZE,
  generateQuestion,
  generateRound,
  getLevelConfig,
} from "../js/math/generator.js";

function assertValidQuestion(q, expectedLevel) {
  assert.equal(q.level, expectedLevel, "question level should match");
  assert.ok(QUESTION_TYPES.includes(q.type), `unknown question type: ${q.type}`);
  assert.equal(typeof q.badge, "string");
  assert.ok(q.badge.length > 0, "badge must be non-empty");
  assert.equal(typeof q.prompt, "string");
  assert.ok(q.prompt.length > 0, "prompt must be non-empty");
  assert.equal(typeof q.speakPrompt, "string");
  assert.ok(q.speakPrompt.length > 0, "speakPrompt must be non-empty");

  assert.ok(Array.isArray(q.options), "options must be array");
  assert.equal(q.options.length, 3, "each question must have exactly 3 options");

  const correctOptions = q.options.filter((opt) => opt.correct === true);
  assert.equal(correctOptions.length, 1, "each question must have exactly 1 correct option");

  const labels = q.options.map((opt) => opt.label);
  assert.equal(new Set(labels).size, 3, `option labels must be unique: ${JSON.stringify(labels)}`);

  const values = q.options.map((opt) => opt.value);
  assert.equal(new Set(values).size, 3, `option values must be unique: ${JSON.stringify(values)}`);

  for (const opt of q.options) {
    assert.equal(typeof opt.label, "string");
    assert.ok(opt.label.length > 0, "option label must be non-empty");
    if (opt.correct) {
      assert.equal(typeof opt.praise, "string");
      assert.ok(opt.praise.length > 0, "correct option must have praise");
    } else {
      assert.equal(typeof opt.hint, "string");
      assert.ok(opt.hint.length > 0, "incorrect option must have gentle hint");
    }
    if (typeof opt.value === "number") {
      assert.ok(opt.value >= 0, `no negative option value allowed: ${opt.value}`);
      if (expectedLevel >= 2 && expectedLevel <= 4) {
        assert.ok(opt.value <= 20, `L2~L4 option value must be <= 20, got ${opt.value}`);
      }
      if (expectedLevel === 1) {
        assert.ok(opt.value <= 10, `L1 option value must be <= 10, got ${opt.value}`);
      }
    }
  }

  if (typeof q.answer === "number") {
    assert.ok(q.answer >= 0, `no negative answer allowed: ${q.answer}`);
    if (expectedLevel >= 2 && expectedLevel <= 4) {
      assert.ok(q.answer <= 20, `L2~L4 answer must be <= 20, got ${q.answer}`);
    }
    if (expectedLevel === 1) {
      assert.ok(q.answer <= 10, `L1 answer must be <= 10, got ${q.answer}`);
    }
  }

  // Type-specific structural checks
  if (q.type === "count" || q.type === "add") {
    assert.ok(Array.isArray(q.groups) && q.groups.length >= 1);
    for (const grp of q.groups) {
      assert.ok(grp.count >= 1);
      if (expectedLevel >= 2 && expectedLevel <= 4) {
        assert.ok(grp.count <= 20);
      }
    }
  }
  if (q.type === "subtract") {
    assert.ok(q.totalCount > q.takeAwayCount && q.takeAwayCount >= 1);
    assert.ok(q.totalCount - q.takeAwayCount >= 0);
  }
  if (q.type === "compare") {
    assert.ok(Array.isArray(q.compareGroups) && q.compareGroups.length === 2);
    for (const grp of q.compareGroups) {
      assert.ok(grp.count >= 11 && grp.count <= 20);
    }
  }
  if (q.type === "number-order") {
    assert.ok(Array.isArray(q.numbers) && q.numbers.length === 3);
    assert.ok(Array.isArray(q.orderedAnswer) && q.orderedAnswer.length === 3);
    assert.ok(q.orderedAnswer[0] < q.orderedAnswer[1] && q.orderedAnswer[1] < q.orderedAnswer[2]);
    for (const n of q.orderedAnswer) {
      assert.ok(n >= 11 && n <= 20);
    }
  }
  if (q.type === "pattern") {
    assert.ok(Array.isArray(q.sequence) && q.sequence[q.sequence.length - 1] === "?");
    assert.ok(["ABAB", "AABB", "ABC"].includes(q.patternRule));
  }
  if (q.type === "choice" && expectedLevel === 5) {
    assert.ok(q.clock && q.clock.hour >= 1 && q.clock.hour <= 12);
    assert.ok(q.clock.minute === 0 || q.clock.minute === 30);
  }
}

test("All levels L1~L5 generate 5 valid questions per round, and L2+ have >= 2 distinct types", () => {
  for (let level = 1; level <= 5; level++) {
    for (let run = 0; run < 50; run++) {
      const round = generateRound(level);
      assert.equal(round.level, level);
      assert.equal(round.total, ROUND_SIZE);
      assert.equal(round.questions.length, 5);

      const types = new Set();
      for (const q of round.questions) {
        assertValidQuestion(q, level);
        types.add(q.type);
      }

      if (level >= 2) {
        assert.ok(
          types.size >= 2,
          `L${level} round must have at least 2 distinct question types, got: ${[...types].join(", ")}`
        );
      }
    }
  }
});

test("L3 non-carry addition: 1000 random generations with zero violations", () => {
  for (let i = 0; i < 1000; i++) {
    const round = generateRound(3);
    assert.equal(round.questions.length, 5);

    const types = new Set();
    for (const q of round.questions) {
      assertValidQuestion(q, 3);
      types.add(q.type);

      const { augend, addend, sum } = q.meta;
      assert.ok(augend >= 11 && augend <= 19, `L3 augend must be 11..19, got ${augend}`);
      assert.ok(addend >= 1, `L3 addend must be >= 1, got ${addend}`);
      assert.ok((augend % 10) + addend <= 9, `L3 ones sum must be <= 9: ${augend} + ${addend}`);
      assert.equal(augend + addend, sum, "sum must equal augend + addend");
      assert.ok(sum <= 20, `L3 sum must be <= 20, got ${sum}`);
    }
    assert.ok(types.size >= 2, "L3 round must contain at least 2 distinct question types");
  }
});

test("L4 non-borrow subtraction: 1000 random generations with zero violations", () => {
  for (let i = 0; i < 1000; i++) {
    const round = generateRound(4);
    assert.equal(round.questions.length, 5);

    const types = new Set();
    for (const q of round.questions) {
      assertValidQuestion(q, 4);
      types.add(q.type);

      const { minuend, subtrahend, difference } = q.meta;
      assert.ok(minuend >= 11 && minuend <= 19, `L4 minuend must be 11..19, got ${minuend}`);
      assert.ok(subtrahend >= 1, `L4 subtrahend must be >= 1, got ${subtrahend}`);
      assert.ok(
        subtrahend <= minuend % 10,
        `L4 subtrahend must be <= minuend ones digit: ${minuend} - ${subtrahend}`
      );
      assert.equal(minuend - subtrahend, difference, "difference must equal minuend - subtrahend");
      assert.ok(difference >= 10, `L4 difference must be >= 10, got ${difference}`);
      assert.ok(difference <= 20, `L4 difference must be <= 20, got ${difference}`);
    }
    assert.ok(types.size >= 2, "L4 round must contain at least 2 distinct question types");
  }
});

test("L5 covers add, subtract (non-carry/non-borrow), ABAB/AABB/ABC patterns, and full/half-hour clocks", () => {
  const seenTypes = new Set();
  const seenPatterns = new Set();
  const seenMinutes = new Set();

  for (let i = 0; i < 200; i++) {
    const round = generateRound(5);
    for (const q of round.questions) {
      assertValidQuestion(q, 5);
      seenTypes.add(q.type);
      if (q.type === "pattern") {
        seenPatterns.add(q.patternRule);
      }
      if (q.type === "choice") {
        seenMinutes.add(q.clock.minute);
      }
      if (q.type === "add") {
        assert.ok((q.meta.augend % 10) + q.meta.addend <= 9);
        assert.ok(q.meta.sum <= 20);
      }
      if (q.type === "subtract") {
        assert.ok(q.meta.subtrahend <= q.meta.minuend % 10);
        assert.ok(q.meta.difference >= 10);
      }
    }
  }

  assert.deepEqual([...seenTypes].sort(), ["add", "choice", "pattern", "subtract"]);
  assert.deepEqual([...seenPatterns].sort(), ["AABB", "ABAB", "ABC"]);
  assert.deepEqual([...seenMinutes].sort((a, b) => a - b), [0, 30]);
});

test("weakTypes boosts target question type by at least +1 while keeping 5 questions and >= 2 types", () => {
  const sampleSize = 150;
  const cases = [
    { level: 2, target: "missing" },
    { level: 2, target: "number-order" },
    { level: 3, target: "missing" },
    { level: 4, target: "choice" },
    { level: 5, target: "pattern" },
  ];

  for (const { level, target } of cases) {
    let baselineCount = 0;
    let boostedCount = 0;

    for (let i = 0; i < sampleSize; i++) {
      const baseRound = generateRound(level);
      baselineCount += baseRound.questions.filter((q) => q.type === target).length;

      const weakRound = generateRound(level, { weakTypes: { [target]: 3 } });
      assert.equal(weakRound.questions.length, 5);
      const distinctTypes = new Set(weakRound.questions.map((q) => q.type));
      assert.ok(distinctTypes.size >= 2, `weakTypes boosted round must still keep >= 2 distinct types`);

      const targetInRound = weakRound.questions.filter((q) => q.type === target).length;
      assert.ok(targetInRound >= 2, `boosted weak type "${target}" should appear at least 2 times`);
      boostedCount += targetInRound;
    }

    const baseAvg = baselineCount / sampleSize;
    const boostedAvg = boostedCount / sampleSize;
    assert.ok(
      boostedAvg >= baseAvg + 1.0,
      `L${level} weakType "${target}" expected avg >= baseline+1 (${(baseAvg + 1).toFixed(2)}), got ${boostedAvg.toFixed(2)}`
    );
  }
});

test("Invalid level or unsupported type throws RangeError", () => {
  assert.throws(() => getLevelConfig(0), RangeError);
  assert.throws(() => getLevelConfig(6), RangeError);
  assert.throws(() => generateRound(99), RangeError);
  assert.throws(() => generateQuestion(1, "pattern"), RangeError);
  assert.ok(Object.keys(LEVELS).length === 5);
});
