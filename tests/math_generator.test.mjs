import test from "node:test";
import assert from "node:assert/strict";
import {
  LEVELS,
  LEVEL_ORDER,
  MAX_LEVEL,
  MIN_LEVEL,
  QUESTION_TYPES,
  ROUND_SIZE,
  TYPE_LABELS,
  generateQuestion,
  generateRound,
  getAllLevels,
  getLevelConfig,
} from "../js/math/generator.js";

function assertNoForbiddenWord(text, context) {
  if (typeof text === "string") {
    assert.ok(!text.includes("錯"), `Forbidden word "錯" found in ${context}: "${text}"`);
  }
}

function assertValidQuestion(q, expectedLevel) {
  assert.equal(q.level, expectedLevel, "question level should match");
  assert.ok(QUESTION_TYPES.includes(q.type), `unknown question type: ${q.type}`);
  assert.ok(TYPE_LABELS[q.type], `missing TYPE_LABELS entry for ${q.type}`);
  assert.equal(typeof q.badge, "string");
  assert.ok(q.badge.length > 0, "badge must be non-empty");
  assert.equal(typeof q.prompt, "string");
  assert.ok(q.prompt.length > 0, "prompt must be non-empty");
  assert.equal(typeof q.speakPrompt, "string");
  assert.ok(q.speakPrompt.length > 0, "speakPrompt must be non-empty");

  assertNoForbiddenWord(q.badge, `${q.type}.badge`);
  assertNoForbiddenWord(q.prompt, `${q.type}.prompt`);
  assertNoForbiddenWord(q.speakPrompt, `${q.type}.speakPrompt`);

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
    assertNoForbiddenWord(opt.label, `${q.type}.option.label`);
    if (opt.correct) {
      assert.equal(typeof opt.praise, "string");
      assert.ok(opt.praise.length > 0, "correct option must have praise");
      assertNoForbiddenWord(opt.praise, `${q.type}.option.praise`);
    } else {
      assert.equal(typeof opt.hint, "string");
      assert.ok(opt.hint.length > 0, "incorrect option must have gentle hint");
      assertNoForbiddenWord(opt.hint, `${q.type}.option.hint`);
    }
    if (typeof opt.value === "number") {
      assert.ok(opt.value >= 0, `no negative option value allowed: ${opt.value}`);
      assert.ok(opt.value <= 20, `option value must be <= 20, got ${opt.value}`);
      if (expectedLevel === 1) {
        assert.ok(opt.value <= 10, `L1 option value must be <= 10, got ${opt.value}`);
      }
    }
  }

  if (typeof q.answer === "number") {
    assert.ok(q.answer >= 0, `no negative answer allowed: ${q.answer}`);
    assert.ok(q.answer <= 20, `answer must be <= 20, got ${q.answer}`);
    if (expectedLevel === 1) {
      assert.ok(q.answer <= 10, `L1 answer must be <= 10, got ${q.answer}`);
    }
  }

  // Type-specific structural checks
  if (q.type === "count" || q.type === "add") {
    assert.ok(Array.isArray(q.groups) && q.groups.length >= 1);
    for (const grp of q.groups) {
      assert.ok(grp.count >= 1 && grp.count <= 20);
      if (grp.sealedTen) {
        assert.ok(grp.count > 10 && grp.tenBoxes >= 1, "sealedTen requires count > 10 and tenBoxes >= 1");
        assert.equal(grp.tenBoxes * 10 + grp.ones, grp.count);
      } else {
        assert.equal(grp.tenBoxes, 0);
        assert.equal(grp.ones, grp.count);
      }
    }
  }

  if (q.type === "subtract") {
    assert.ok(q.totalCount > q.takeAwayCount && q.takeAwayCount >= 1);
    assert.ok(q.totalCount - q.takeAwayCount >= 0);
  }

  if (q.type === "compare") {
    assert.ok(Array.isArray(q.compareGroups) && q.compareGroups.length === 2);
    assert.equal(q.sealedTenFrame, true);
    for (const grp of q.compareGroups) {
      assert.ok(grp.count >= 11 && grp.count <= 20);
      assert.equal(grp.sealedTen, true);
      assert.ok(grp.tenBoxes >= 1 && grp.tenBoxes * 10 + grp.ones === grp.count);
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

  if (q.type === "choice" && expectedLevel === 7) {
    assert.ok(q.clock && q.clock.hour >= 1 && q.clock.hour <= 12);
    assert.ok(q.clock.minute === 0 || q.clock.minute === 30);
  }

  if (q.type === "choice" && expectedLevel === 4) {
    assert.equal(q.sealedTenFrame, true);
    assert.ok(Array.isArray(q.groups) && q.groups.length === 2);
    assert.equal(q.groups[0].sealedTen, true);
    assert.equal(q.groups[1].sealedTen, false);
  }

  if (q.type === "pack-ten") {
    assert.ok(q.target >= 11 && q.target <= 20, `pack-ten target out of 11..20: ${q.target}`);
    assert.equal(q.answer, q.target);
    assert.equal(q.tenBoxes, Math.floor(q.target / 10));
    assert.equal(q.ones, q.target % 10);
    assert.ok(q.packTen && q.packTen.target === q.target);
    assert.equal(q.packTen.isTwenty, q.target === 20);
    assertNoForbiddenWord(q.packTen.actionSpeech, "pack-ten.actionSpeech");
    assertNoForbiddenWord(q.packTen.revealSpeech, "pack-ten.revealSpeech");
  }

  if (q.type === "ten-plus") {
    assert.ok(["ten-plus-n", "n-plus-ten", "ten-plus-ten"].includes(q.variant));
    assert.equal(q.left + q.right, q.answer);
    assert.ok(q.tenPlus && q.tenPlus.variant === q.variant);
    if (q.variant === "ten-plus-n") {
      assert.equal(q.left, 10);
      assert.ok(q.right >= 1 && q.right <= 9);
      assert.equal(q.needsSwap, false);
      assert.equal(q.tenBoxes, 1);
    } else if (q.variant === "n-plus-ten") {
      assert.ok(q.left >= 1 && q.left <= 9);
      assert.equal(q.right, 10);
      assert.equal(q.needsSwap, true);
      assert.equal(q.tenBoxes, 1);
      assert.equal(q.tenPlus.swappedEquation, `10 + ${q.left} = ?`);
    } else {
      assert.equal(q.left, 10);
      assert.equal(q.right, 10);
      assert.equal(q.needsSwap, false);
      assert.equal(q.tenBoxes, 2);
      assert.equal(q.answer, 20);
    }
    assertNoForbiddenWord(q.tenPlus.swapSpeech, "ten-plus.swapSpeech");
    assertNoForbiddenWord(q.tenPlus.peekSpeech, "ten-plus.peekSpeech");
  }

  if (q.type === "make-ten") {
    assert.ok(q.filledCount >= 1 && q.filledCount <= 9);
    assert.equal(q.emptyCount, 10 - q.filledCount);
    assert.equal(q.answer, q.emptyCount);
    assert.ok(q.makeTen && q.makeTen.filledCount === q.filledCount);
    assertNoForbiddenWord(q.makeTen.completeSpeech, "make-ten.completeSpeech");
  }

  if (q.type === "bridge-ten") {
    assert.ok(q.leftCount >= 6 && q.leftCount <= 9, `bridge-ten leftCount must be 6..9, got ${q.leftCount}`);
    assert.ok(q.rightCount >= 2 && q.rightCount <= 9, `bridge-ten rightCount must be 2..9, got ${q.rightCount}`);
    const sum = q.leftCount + q.rightCount;
    assert.ok(sum >= 11 && sum <= 18, `bridge-ten sum must be 11..18, got ${sum}`);
    assert.equal(q.needToTen, 10 - q.leftCount);
    assert.equal(q.remainder, q.rightCount - q.needToTen);
    assert.equal(q.needToTen + q.remainder, q.rightCount);
    assert.equal(10 + q.remainder, sum);
    assert.equal(q.answer, sum);
    assert.ok(q.bridgeTen && q.bridgeTen.bridgedEquation.includes(`10 + ${q.remainder}`));
    assertNoForbiddenWord(q.bridgeTen.bridgeSpeech, "bridge-ten.bridgeSpeech");
  }
}

test("LEVELS metadata exposes L1~L7 cleanly via getAllLevels and LEVEL_ORDER", () => {
  assert.equal(MIN_LEVEL, 1);
  assert.equal(MAX_LEVEL, 7);
  assert.deepEqual(LEVEL_ORDER, [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(Object.keys(LEVELS).length, 7);
  assert.equal(QUESTION_TYPES.length, 12);
  const all = getAllLevels();
  assert.equal(all.length, 7);
  all.forEach((cfg, idx) => {
    assert.equal(cfg.level, idx + 1);
    assert.equal(cfg.code, `L${idx + 1}`);
    assert.ok(cfg.title && cfg.shortDesc && cfg.icon);
  });
});

test("L1~L7 each generate 1000 random valid questions with zero violations", () => {
  for (let level = 1; level <= 7; level++) {
    for (let i = 0; i < 1000; i++) {
      const q = generateQuestion(level);
      assertValidQuestion(q, level);

      if (level === 4) {
        const { augend, addend, sum } = q.meta;
        assert.ok(augend >= 11 && augend <= 19, `L4 augend ${augend}`);
        assert.ok(addend >= 1, `L4 addend ${addend}`);
        assert.ok((augend % 10) + addend <= 9, `L4 carry violation: ${augend} + ${addend}`);
        assert.equal(augend + addend, sum);
        assert.ok(sum <= 20);
      }

      if (level === 6) {
        const { minuend, subtrahend, difference } = q.meta;
        assert.ok(minuend >= 11 && minuend <= 19, `L6 minuend ${minuend}`);
        assert.ok(subtrahend >= 1 && subtrahend <= minuend % 10, `L6 borrow violation: ${minuend} - ${subtrahend}`);
        assert.equal(minuend - subtrahend, difference);
        assert.ok(difference >= 10 && difference <= 20);
      }
    }
  }
});

test("pack-ten 1000x covers 11..20 including 20; ten-plus 1000x covers 10+n, n+10 (needsSwap), and 10+10 (tenBoxes=2)", () => {
  const packTargets = new Set();
  for (let i = 0; i < 1000; i++) {
    const q = generateQuestion(2, "pack-ten");
    assertValidQuestion(q, 2);
    packTargets.add(q.target);
  }
  for (let n = 11; n <= 20; n++) {
    assert.ok(packTargets.has(n), `pack-ten 1000x missing target ${n}`);
  }

  const tenPlusVariants = new Set();
  let swapCount = 0;
  let twoBoxCount = 0;
  for (let i = 0; i < 1000; i++) {
    const q = generateQuestion(2, "ten-plus");
    assertValidQuestion(q, 2);
    tenPlusVariants.add(q.variant);
    if (q.needsSwap) swapCount++;
    if (q.tenBoxes === 2) twoBoxCount++;
  }
  assert.deepEqual([...tenPlusVariants].sort(), ["n-plus-ten", "ten-plus-n", "ten-plus-ten"]);
  assert.ok(swapCount > 0, "ten-plus must produce n+10 with needsSwap: true");
  assert.ok(twoBoxCount > 0, "ten-plus must produce 10+10 with tenBoxes: 2");

  const makeTenFilled = new Set();
  for (let i = 0; i < 500; i++) {
    const q = generateQuestion(2, "make-ten");
    assertValidQuestion(q, 2);
    makeTenFilled.add(q.filledCount);
  }
  for (let a = 1; a <= 9; a++) {
    assert.ok(makeTenFilled.has(a), `make-ten 500x missing filledCount=${a}`);
  }
});

test("bridge-ten 1000x strictly obeys 6<=a<=9, 2<=b<=9, 11<=a+b<=18, and L5 rounds never repeat adjacent equations", () => {
  const seenPairs = new Set();
  for (let i = 0; i < 1000; i++) {
    const q = generateQuestion(5, "bridge-ten");
    assertValidQuestion(q, 5);
    seenPairs.add(`${q.leftCount}+${q.rightCount}`);
  }
  assert.equal(seenPairs.size, 26, `bridge-ten should cover all 26 valid pairs, got ${seenPairs.size}`);

  for (let r = 0; r < 400; r++) {
    const round = generateRound(5);
    assert.equal(round.questions.length, 5);
    let bridgeCount = 0;
    for (let idx = 0; idx < round.questions.length; idx++) {
      const q = round.questions[idx];
      assertValidQuestion(q, 5);
      if (q.type === "bridge-ten") bridgeCount++;
      if (idx > 0) {
        assert.notEqual(
          q.equation,
          round.questions[idx - 1].equation,
          `L5 adjacent questions must not share identical equation: ${q.equation}`
        );
      }
    }
    assert.ok(bridgeCount >= 3, `L5 standard round should be bridge-ten primary, got ${bridgeCount}`);

    // Also test L5 with weakTypes boosting bridge-ten to 5/5 -> still no adjacent duplicate equation
    const weakRound = generateRound(5, { weakTypes: { "bridge-ten": 5 } });
    assert.equal(weakRound.questions.length, 5);
    for (let idx = 1; idx < weakRound.questions.length; idx++) {
      assert.notEqual(
        weakRound.questions[idx].equation,
        weakRound.questions[idx - 1].equation,
        `L5 weak-boosted adjacent equations must differ: ${weakRound.questions[idx].equation}`
      );
    }
  }
});

test("General levels (L1, L2, L3, L4, L6, L7) generate 5 valid questions with >= 2 distinct types", () => {
  const generalLevels = [1, 2, 3, 4, 6, 7];
  for (const level of generalLevels) {
    for (let run = 0; run < 60; run++) {
      const round = generateRound(level);
      assert.equal(round.level, level);
      assert.equal(round.total, ROUND_SIZE);
      assert.equal(round.questions.length, 5);

      const types = new Set();
      for (const q of round.questions) {
        assertValidQuestion(q, level);
        types.add(q.type);
      }
      assert.ok(
        types.size >= 2,
        `L${level} round must have at least 2 distinct question types, got: ${[...types].join(", ")}`
      );
    }
  }
});

test("L7 covers add, subtract, pattern (ABAB/AABB/ABC), full/half-hour clocks, and bridge-ten", () => {
  const seenTypes = new Set();
  const seenPatterns = new Set();
  const seenMinutes = new Set();

  for (let i = 0; i < 250; i++) {
    const round = generateRound(7);
    for (const q of round.questions) {
      assertValidQuestion(q, 7);
      seenTypes.add(q.type);
      if (q.type === "pattern") seenPatterns.add(q.patternRule);
      if (q.type === "choice") seenMinutes.add(q.clock.minute);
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

  assert.deepEqual([...seenTypes].sort(), ["add", "bridge-ten", "choice", "pattern", "subtract"]);
  assert.deepEqual([...seenPatterns].sort(), ["AABB", "ABAB", "ABC"]);
  assert.deepEqual([...seenMinutes].sort((a, b) => a - b), [0, 30]);
});

test("weakTypes boosts target question type by at least +1 across L2~L7 while preserving round constraints", () => {
  const sampleSize = 150;
  const cases = [
    { level: 2, target: "make-ten" },
    { level: 3, target: "missing" },
    { level: 4, target: "missing" },
    { level: 5, target: "ten-plus" },
    { level: 6, target: "choice" },
    { level: 7, target: "pattern" },
    { level: 7, target: "bridge-ten" },
  ];

  for (const { level, target } of cases) {
    let baselineCount = 0;
    let boostedCount = 0;

    for (let i = 0; i < sampleSize; i++) {
      const baseRound = generateRound(level);
      baselineCount += baseRound.questions.filter((q) => q.type === target).length;

      const weakRound = generateRound(level, { weakTypes: { [target]: 3 } });
      assert.equal(weakRound.questions.length, 5);
      if (LEVELS[level].minDistinctTypes >= 2) {
        const distinctTypes = new Set(weakRound.questions.map((q) => q.type));
        assert.ok(distinctTypes.size >= 2, `L${level} weakTypes round must keep >= 2 distinct types`);
      }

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
  assert.throws(() => getLevelConfig(8), RangeError);
  assert.throws(() => generateRound(99), RangeError);
  assert.throws(() => generateQuestion(1, "pattern"), RangeError);
  assert.throws(() => generateQuestion(2, "bridge-ten"), RangeError);
  assert.throws(() => generateQuestion(5, "make-ten"), RangeError);
});
