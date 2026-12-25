// Audrey繪本學堂 — 數學題目產生器引擎 (F1 / Issue #22)
// 純 ES Module，零 UI / DOM 相依，可供瀏覽器與 Node.js (node --test) 共用。

export const ROUND_SIZE = 5;

export const QUESTION_TYPES = Object.freeze([
  "count",
  "add",
  "subtract",
  "compare",
  "pattern",
  "choice",
  "missing",
  "number-order",
]);

export const TYPE_LABELS = Object.freeze({
  count: "點數數數",
  add: "加法算一算",
  subtract: "減法算一算",
  compare: "比大小",
  pattern: "規律接龍",
  choice: "生活與時鐘",
  missing: "少了哪個數",
  "number-order": "數字排順序",
});

export const LEVELS = Object.freeze({
  1: Object.freeze({
    level: 1,
    code: "L1",
    title: "L1・10 以內複習",
    shortDesc: "10 以內點數、加法與減法",
    icon: "🌱",
    types: Object.freeze(["count", "add", "subtract"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({ count: 1, add: 1, subtract: 1 }),
  }),
  2: Object.freeze({
    level: 2,
    code: "L2",
    title: "L2・11～20 數感探險",
    shortDesc: "11～20 點數、順序、少了哪個數與比大小",
    icon: "🌿",
    types: Object.freeze(["count", "number-order", "missing", "compare"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({
      count: 1,
      "number-order": 1,
      missing: 1,
      compare: 1,
    }),
  }),
  3: Object.freeze({
    level: 3,
    code: "L3",
    title: "L3・11～20 不進位加法",
    shortDesc: "個位相加不超過 9 的 11～20 加法",
    icon: "🌷",
    types: Object.freeze(["add", "missing", "choice"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({ add: 3, missing: 1, choice: 1 }),
  }),
  4: Object.freeze({
    level: 4,
    code: "L4",
    title: "L4・11～20 不退位減法",
    shortDesc: "個位足夠減的 11～20 減法",
    icon: "🌻",
    types: Object.freeze(["subtract", "missing", "choice"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({ subtract: 3, missing: 1, choice: 1 }),
  }),
  5: Object.freeze({
    level: 5,
    code: "L5",
    title: "L5・綜合小達人",
    shortDesc: "加減混合、規律 ABAB/AABB/ABC、整點半點時鐘",
    icon: "🌟",
    types: Object.freeze(["add", "subtract", "pattern", "choice"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({ add: 1.5, subtract: 1.5, pattern: 1, choice: 1 }),
  }),
});

const ITEMS_CATALOG = Object.freeze([
  { emoji: "🍎", name: "蘋果", unit: "顆" },
  { emoji: "🍓", name: "草莓", unit: "顆" },
  { emoji: "🍊", name: "橘子", unit: "顆" },
  { emoji: "🧁", name: "杯子蛋糕", unit: "個" },
  { emoji: "🍪", name: "小餅乾", unit: "片" },
  { emoji: "⭐", name: "星星", unit: "顆" },
  { emoji: "🌸", name: "小花", unit: "朵" },
  { emoji: "🎈", name: "氣球", unit: "顆" },
  { emoji: "🦋", name: "蝴蝶", unit: "隻" },
  { emoji: "🐚", name: "貝殼", unit: "個" },
  { emoji: "🍒", name: "櫻桃", unit: "顆" },
  { emoji: "🥕", name: "紅蘿蔔", unit: "根" },
]);

const PATTERN_POOLS = Object.freeze([
  ["🩷", "💛", "💙", "💚"],
  ["🌸", "🌻", "🍀", "🌷"],
  ["🍎", "🍌", "🍇", "🍊"],
  ["⭐", "🌙", "☁️", "🌈"],
  ["🐱", "🐶", "🐰", "🐻"],
  ["🔴", "🟡", "🔵", "🟢"],
]);

const CLOCK_EMOJI_FULL = Object.freeze({
  1: "🕐",
  2: "🕑",
  3: "🕒",
  4: "🕓",
  5: "🕔",
  6: "🕕",
  7: "🕖",
  8: "🕗",
  9: "🕘",
  10: "🕙",
  11: "🕚",
  12: "🕛",
});

const CLOCK_EMOJI_HALF = Object.freeze({
  1: "🕜",
  2: "🕝",
  3: "🕞",
  4: "🕟",
  5: "🕠",
  6: "🕡",
  7: "🕢",
  8: "🕣",
  9: "🕤",
  10: "🕥",
  11: "🕦",
  12: "🕧",
});

const PRAISE_POOL = Object.freeze([
  "太棒了！Audrey 算得好準喔！",
  "哇！答對了，送你一顆閃亮亮星星！",
  "好聰明喔！一下就找到正確答案了！",
  "超級厲害！繼續加油喔！",
]);

function randInt(min, max, rng) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

function shuffle(list, rng) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function normalizeLevel(level) {
  const num = Number(level);
  if (!Number.isInteger(num) || num < 1 || num > 5) {
    throw new RangeError(`Unsupported math level: ${level}. Expected integer 1..5.`);
  }
  return num;
}

export function getLevelConfig(level) {
  return LEVELS[normalizeLevel(level)];
}

function pickUniqueDistractors(correct, min, max, count, rng) {
  const candidates = [];
  // Prefer nearby distractors first so choices are meaningful for 5-6 year olds
  const nearbyOffsets = [-3, -2, -1, 1, 2, 3];
  for (const offset of nearbyOffsets) {
    const v = correct + offset;
    if (v >= min && v <= max && v !== correct) {
      candidates.push(v);
    }
  }
  const chosen = [];
  for (const v of shuffle(candidates, rng)) {
    if (chosen.length >= count) break;
    if (!chosen.includes(v)) chosen.push(v);
  }
  if (chosen.length < count) {
    const fallback = [];
    for (let v = min; v <= max; v++) {
      if (v !== correct && !chosen.includes(v)) fallback.push(v);
    }
    for (const v of shuffle(fallback, rng)) {
      if (chosen.length >= count) break;
      chosen.push(v);
    }
  }
  return chosen;
}

function buildNumericOptions(answer, min, max, unit, rng, hintBuilder) {
  const distractors = pickUniqueDistractors(answer, min, max, 2, rng);
  const praise = pick(PRAISE_POOL, rng);
  const rawOptions = [
    {
      label: unit ? `${answer} ${unit}` : String(answer),
      value: answer,
      correct: true,
      praise,
    },
    ...distractors.map((val) => ({
      label: unit ? `${val} ${unit}` : String(val),
      value: val,
      correct: false,
      hint: hintBuilder(val, answer),
    })),
  ];
  return shuffle(rawOptions, rng);
}

// ---------- Non-carry L3 & Non-borrow L4 Pair Generators ----------

/**
 * Generates (augend, addend, sum) strictly obeying L3 non-carry addition rules:
 * - augend in [11, 19] (actually [11, 18] since ones + addend <= 9 and addend >= 1)
 * - addend >= 1
 * - (augend % 10) + addend <= 9
 * - sum = augend + addend <= 20
 */
function generateNonCarryAdditionPair(rng) {
  const augend = randInt(11, 18, rng);
  const ones = augend % 10;
  const maxAddend = Math.min(9 - ones, 20 - augend);
  const addend = randInt(1, maxAddend, rng);
  const sum = augend + addend;
  return { augend, addend, sum, onesSum: ones + addend };
}

/**
 * Generates (minuend, subtrahend, difference) strictly obeying L4 non-borrow subtraction rules:
 * - minuend in [11, 19]
 * - 1 <= subtrahend <= (minuend % 10)
 * - difference = minuend - subtrahend >= 10
 */
function generateNonBorrowSubtractionPair(rng) {
  const minuend = randInt(11, 19, rng);
  const ones = minuend % 10;
  const subtrahend = randInt(1, ones, rng);
  const difference = minuend - subtrahend;
  return { minuend, subtrahend, difference, minuendOnes: ones };
}

// ---------- Per-Type Question Builders ----------

function buildCountQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  const minVal = level === 1 ? 2 : 11;
  const maxVal = level === 1 ? 10 : 20;
  const count = randInt(minVal, maxVal, rng);
  const optMin = level === 1 ? 1 : 10;
  const optMax = level === 1 ? 10 : 20;

  return {
    level,
    type: "count",
    badge: "🔢 點數數數",
    prompt: `點一點畫面上的${item.name}，總共有幾${item.unit}呢？`,
    speakPrompt: `一起來數數看！點一點畫面上的${item.name}，總共有幾${item.unit}呢？`,
    groups: [{ emoji: item.emoji, count }],
    answer: count,
    meta: { count, itemName: item.name },
    options: buildNumericOptions(count, optMin, optMax, item.unit, rng, (picked, ans) =>
      picked < ans
        ? `再多數幾個喔！試著一個一個點點看，不只 ${picked} ${item.unit} 喔！`
        : `好像多算了一點點喔！慢慢一個一個點${item.name}再數一次！`
    ),
  };
}

function buildAddQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  let a;
  let b;
  let sum;
  let onesSum;
  let optMin;
  let optMax;

  if (level === 1) {
    a = randInt(1, 8, rng);
    b = randInt(1, 10 - a, rng);
    sum = a + b;
    onesSum = sum;
    optMin = 1;
    optMax = 10;
  } else {
    const pair = generateNonCarryAdditionPair(rng);
    a = pair.augend;
    b = pair.addend;
    sum = pair.sum;
    onesSum = pair.onesSum;
    optMin = 11;
    optMax = 20;
  }

  return {
    level,
    type: "add",
    badge: "➕ 加法小挑戰",
    prompt: `左邊有 ${a} ${item.unit}${item.name}，加上右邊 ${b} ${item.unit}，合起來有幾${item.unit}？`,
    speakPrompt: `算算看！${a} 加 ${b} 等於多少？左邊有 ${a} ${item.unit}${item.name}，再加上 ${b} ${item.unit}，合起來有幾${item.unit}呢？`,
    equation: `${a} + ${b} = ?`,
    groups: [
      { emoji: item.emoji, count: a },
      { emoji: item.emoji, count: b },
    ],
    answer: sum,
    meta: { operation: "add", augend: a, addend: b, sum, onesSum },
    options: buildNumericOptions(sum, optMin, optMax, "", rng, (picked, ans) =>
      level >= 3
        ? `先算個位數 ${a % 10} 加 ${b}，再加上 10 喔！答案不是 ${picked}，再試一次！`
        : `把兩邊的${item.name}合起來慢慢數一數，答案比 ${picked < ans ? `${picked} 再多一點` : `${picked} 再少一點`}喔！`
    ),
  };
}

function buildSubtractQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  let a;
  let b;
  let diff;
  let optMin;
  let optMax;

  if (level === 1) {
    a = randInt(3, 10, rng);
    b = randInt(1, a - 1, rng);
    diff = a - b;
    optMin = 1;
    optMax = 10;
  } else {
    const pair = generateNonBorrowSubtractionPair(rng);
    a = pair.minuend;
    b = pair.subtrahend;
    diff = pair.difference;
    optMin = 10;
    optMax = 20;
  }

  return {
    level,
    type: "subtract",
    badge: "➖ 減法小挑戰",
    prompt: `原本有 ${a} ${item.unit}${item.name}，拿走 ${b} ${item.unit}，還剩下幾${item.unit}？`,
    speakPrompt: `算算看！${a} 減 ${b} 等於多少？原本有 ${a} ${item.unit}${item.name}，拿走 ${b} ${item.unit}，還剩下幾${item.unit}呢？`,
    equation: `${a} − ${b} = ?`,
    totalEmoji: item.emoji,
    totalCount: a,
    takeAwayCount: b,
    answer: diff,
    meta: {
      operation: "subtract",
      minuend: a,
      subtrahend: b,
      difference: diff,
      minuendOnes: a % 10,
    },
    options: buildNumericOptions(diff, optMin, optMax, "", rng, (picked) =>
      level >= 4
        ? `先用個位數 ${a % 10} 減掉 ${b}，十位數還是 10 喔！不是 ${picked}，再算一次看看！`
        : `數一數沒有被打叉的${item.name}還有幾${item.unit}喔！不是 ${picked}，再試一次！`
    ),
  };
}

function buildCompareQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  const askMore = rng() < 0.6;
  const leftCount = randInt(11, 20, rng);
  // Allow occasional equal (about 15%) so all 3 options are genuinely possible
  let rightCount;
  if (rng() < 0.15) {
    rightCount = leftCount;
  } else {
    const candidates = [];
    for (let v = 11; v <= 20; v++) {
      if (v !== leftCount) candidates.push(v);
    }
    rightCount = pick(candidates, rng);
  }

  let correctSide;
  if (leftCount === rightCount) {
    correctSide = "equal";
  } else if (askMore) {
    correctSide = leftCount > rightCount ? "left" : "right";
  } else {
    correctSide = leftCount < rightCount ? "left" : "right";
  }

  const questionWord = askMore ? "比較多" : "比較少";
  const praise = pick(PRAISE_POOL, rng);
  const rawOptions = [
    {
      label: `左邊盤子（${leftCount}）`,
      value: "left",
      correct: correctSide === "left",
      praise: `答對了！左邊有 ${leftCount} ${item.unit}，右邊有 ${rightCount} ${item.unit}，左邊${questionWord}！`,
      hint: `再看看喔！左邊是 ${leftCount}，右邊是 ${rightCount}，想一想哪一邊${questionWord}？`,
    },
    {
      label: `右邊盤子（${rightCount}）`,
      value: "right",
      correct: correctSide === "right",
      praise: `答對了！左邊有 ${leftCount} ${item.unit}，右邊有 ${rightCount} ${item.unit}，右邊${questionWord}！`,
      hint: `再看看喔！左邊是 ${leftCount}，右邊是 ${rightCount}，想一想哪一邊${questionWord}？`,
    },
    {
      label: "兩邊一樣多",
      value: "equal",
      correct: correctSide === "equal",
      praise: `好棒！兩邊都是 ${leftCount} ${item.unit}，一樣多喔！`,
      hint: `左邊有 ${leftCount} ${item.unit}、右邊有 ${rightCount} ${item.unit}，兩邊數量不一樣喔，再比比看！`,
    },
  ].map((opt) => {
    if (opt.correct) {
      return { label: opt.label, value: opt.value, correct: true, praise: opt.praise || praise };
    }
    return { label: opt.label, value: opt.value, correct: false, hint: opt.hint };
  });

  return {
    level,
    type: "compare",
    badge: "⚖️ 比大小小任務",
    prompt: `比一比左右兩邊的${item.name}，哪一邊${questionWord}呢？`,
    speakPrompt: `比一比！左邊有 ${leftCount} ${item.unit}${item.name}，右邊有 ${rightCount} ${item.unit}${item.name}，哪一邊${questionWord}呢？`,
    compareGroups: [
      { label: `左邊盤子（${leftCount}）`, emoji: item.emoji, count: leftCount },
      { label: `右邊盤子（${rightCount}）`, emoji: item.emoji, count: rightCount },
    ],
    answer: correctSide,
    meta: { leftCount, rightCount, askMore },
    options: shuffle(rawOptions, rng),
  };
}

function buildMissingQuestion(level, rng) {
  if (level === 2) {
    // 11~20 sequence with one missing number
    const start = randInt(11, 16, rng);
    const seqLen = 5; // stays within [11..20]
    const fullSeq = Array.from({ length: seqLen }, (_, idx) => start + idx);
    const holeIdx = randInt(1, seqLen - 2, rng); // keep endpoints visible as anchors
    const answer = fullSeq[holeIdx];
    const sequence = fullSeq.map((n, idx) => (idx === holeIdx ? "?" : n));

    return {
      level,
      type: "missing",
      badge: "🔍 少了哪個數",
      prompt: "數一數這排數字，問號的地方少了哪一個數呢？",
      speakPrompt: `念念看這排數字，${sequence.map((x) => (x === "?" ? "什麼" : x)).join("、")}，問號的地方少了哪一個數呢？`,
      sequence,
      answer,
      meta: { start, holeIdx, fullSeq },
      options: buildNumericOptions(answer, 11, 20, "", rng, (picked) =>
        `從 ${start} 開始順著數數看：${start}、${start + 1}… 問號的位置不是 ${picked} 喔，再數一次！`
      ),
    };
  }

  if (level === 3) {
    // Non-carry addition missing addend: a + ? = sum
    const pair = generateNonCarryAdditionPair(rng);
    const { augend, addend, sum, onesSum } = pair;
    return {
      level,
      type: "missing",
      badge: "🔍 加法少了哪個數",
      prompt: `想一想：${augend} 加上多少，會等於 ${sum} 呢？`,
      speakPrompt: `想一想！${augend} 加上多少，會等於 ${sum} 呢？`,
      sequence: [augend, "+", "?", "=", sum],
      equation: `${augend} + ? = ${sum}`,
      answer: addend,
      meta: { operation: "add", augend, addend, sum, onesSum },
      options: buildNumericOptions(addend, 1, 9, "", rng, (picked) =>
        `從 ${augend} 往上數到 ${sum}，看看多數了幾個喔！${augend} 加 ${picked} 等於 ${augend + picked}，再試一次！`
      ),
    };
  }

  // level === 4: Non-borrow subtraction missing subtrahend: a - ? = diff
  const pair = generateNonBorrowSubtractionPair(rng);
  const { minuend, subtrahend, difference, minuendOnes } = pair;
  return {
    level,
    type: "missing",
    badge: "🔍 減法少了哪個數",
    prompt: `想一想：${minuend} 減掉多少，會剩下 ${difference} 呢？`,
    speakPrompt: `想一想！${minuend} 減掉多少，會剩下 ${difference} 呢？`,
    sequence: [minuend, "−", "?", "=", difference],
    equation: `${minuend} − ? = ${difference}`,
    answer: subtrahend,
    meta: {
      operation: "subtract",
      minuend,
      subtrahend,
      difference,
      minuendOnes,
    },
    options: buildNumericOptions(subtrahend, 1, 9, "", rng, (picked) =>
      `試試看從 ${minuend} 往下倒數到 ${difference}！減掉 ${picked} 不是 ${difference} 喔，再想一想！`
    ),
  };
}

function buildNumberOrderQuestion(level, rng) {
  // Pick 3 distinct numbers from 11..20
  const pool = [];
  for (let n = 11; n <= 20; n++) pool.push(n);
  const picked = shuffle(pool, rng).slice(0, 3);
  const sortedAsc = picked.slice().sort((a, b) => a - b);
  const [n1, n2, n3] = sortedAsc;

  // Generate display numbers (ensure not already sorted if possible)
  let displayNums = shuffle(sortedAsc, rng);
  if (displayNums[0] === n1 && displayNums[1] === n2 && displayNums[2] === n3) {
    displayNums = [n2, n3, n1];
  }

  const formatSeq = (arr) => arr.join(" → ");
  const correctLabel = formatSeq(sortedAsc);
  const allWrongPerms = [
    [n1, n3, n2],
    [n2, n1, n3],
    [n2, n3, n1],
    [n3, n1, n2],
    [n3, n2, n1],
  ];
  const wrongTwo = shuffle(allWrongPerms, rng).slice(0, 2);
  const praise = pick(PRAISE_POOL, rng);

  const rawOptions = [
    {
      label: correctLabel,
      value: correctLabel,
      order: sortedAsc,
      correct: true,
      praise: `${praise} 從小排到大就是 ${correctLabel}！`,
    },
    ...wrongTwo.map((perm) => ({
      label: formatSeq(perm),
      value: formatSeq(perm),
      order: perm,
      correct: false,
      hint: `先找三個數裡面最小的是 ${n1}，再找下一個喔！再排排看！`,
    })),
  ];

  return {
    level,
    type: "number-order",
    badge: "📶 數字排順序",
    prompt: `把這三個數字「從小排到大」，哪一個排得最正確呢？`,
    speakPrompt: `看看這三個數字，${displayNums.join("、")}，請把他們從最小排到最大喔！`,
    numbers: displayNums,
    direction: "asc",
    orderedAnswer: sortedAsc,
    answer: correctLabel,
    meta: { numbers: displayNums, orderedAnswer: sortedAsc },
    options: shuffle(rawOptions, rng),
  };
}

function buildPatternQuestion(level, rng) {
  const pool = pick(PATTERN_POOLS, rng);
  const [a, b, c] = shuffle(pool, rng);
  const rule = pick(["ABAB", "AABB", "ABC"], rng);

  let sequence;
  let answer;
  let hintRuleDesc;

  if (rule === "ABAB") {
    if (rng() < 0.5) {
      sequence = [a, b, a, b, "?"];
      answer = a;
    } else {
      sequence = [a, b, a, b, a, "?"];
      answer = b;
    }
    hintRuleDesc = "兩個兩個輪流出現喔";
  } else if (rule === "AABB") {
    if (rng() < 0.5) {
      sequence = [a, a, b, b, a, "?"];
      answer = a;
    } else {
      sequence = [a, a, b, b, "?"];
      answer = a;
    }
    hintRuleDesc = "每種圖案會連續出現兩次喔";
  } else {
    if (rng() < 0.5) {
      sequence = [a, b, c, a, b, "?"];
      answer = c;
    } else {
      sequence = [a, b, c, a, "?"];
      answer = b;
    }
    hintRuleDesc = "三個圖案一組輪流排隊喔";
  }

  const praise = pick(PRAISE_POOL, rng);
  const candidates = [a, b, c];
  const rawOptions = candidates.map((sym) =>
    sym === answer
      ? {
          label: sym,
          value: sym,
          correct: true,
          praise: `${praise} 照著規律下一個就是 ${answer}！`,
        }
      : {
          label: sym,
          value: sym,
          correct: false,
          hint: `小提示：${hintRuleDesc}！從頭念念看順序，再試一次！`,
        }
  );

  return {
    level,
    type: "pattern",
    badge: "🎨 規律接龍",
    prompt: "觀察這排圖案的規律，問號的地方要放哪一個呢？",
    speakPrompt: "看看這排圖案的排列規律，想一想問號的地方應該接哪一個圖案呢？",
    sequence,
    patternRule: rule,
    answer,
    meta: { patternRule: rule },
    options: shuffle(rawOptions, rng),
  };
}

function buildChoiceQuestion(level, rng) {
  if (level === 3) {
    // Contextual non-carry addition choice question
    const item = pick(ITEMS_CATALOG, rng);
    const { augend, addend, sum, onesSum } = generateNonCarryAdditionPair(rng);
    return {
      level,
      type: "choice",
      badge: "🎯 生活加法挑戰",
      prompt: `籃子裡原本有 ${augend} ${item.unit}${item.name}，媽媽又放進 ${addend} ${item.unit}，現在共有幾${item.unit}？`,
      speakPrompt: `聽題目喔！籃子裡原本有 ${augend} ${item.unit}${item.name}，又放進 ${addend} ${item.unit}，現在一共有幾${item.unit}呢？`,
      visualItems: [item.emoji, `${augend} + ${addend} = ?`],
      equation: `${augend} + ${addend} = ?`,
      answer: sum,
      meta: { operation: "add", augend, addend, sum, onesSum },
      options: buildNumericOptions(sum, 11, 20, item.unit, rng, (picked) =>
        `想想看 ${augend} 加 ${addend}，先算個位 ${augend % 10} 加 ${addend} 喔！不是 ${picked} ${item.unit}，再試一次！`
      ),
    };
  }

  if (level === 4) {
    // Contextual non-borrow subtraction choice question
    const item = pick(ITEMS_CATALOG, rng);
    const { minuend, subtrahend, difference, minuendOnes } = generateNonBorrowSubtractionPair(rng);
    return {
      level,
      type: "choice",
      badge: "🎯 生活減法挑戰",
      prompt: `桌上原本有 ${minuend} ${item.unit}${item.name}，分給好朋友 ${subtrahend} ${item.unit}，還剩下幾${item.unit}？`,
      speakPrompt: `聽題目喔！桌上原本有 ${minuend} ${item.unit}${item.name}，分給好朋友 ${subtrahend} ${item.unit}，還剩下幾${item.unit}呢？`,
      visualItems: [item.emoji, `${minuend} − ${subtrahend} = ?`],
      equation: `${minuend} − ${subtrahend} = ?`,
      answer: difference,
      meta: {
        operation: "subtract",
        minuend,
        subtrahend,
        difference,
        minuendOnes,
      },
      options: buildNumericOptions(difference, 10, 20, item.unit, rng, (picked) =>
        `想想看 ${minuend} 減 ${subtrahend}，先算個位 ${minuend % 10} 減 ${subtrahend} 喔！不是 ${picked} ${item.unit}，再試一次！`
      ),
    };
  }

  // level === 5: Full-hour & half-hour clock reading
  const hour = randInt(1, 12, rng);
  const minute = rng() < 0.5 ? 0 : 30;
  const formatTime = (h, m) => (m === 0 ? `${h} 點整` : `${h} 點半`);
  const formatKey = (h, m) => `${h}:${m === 0 ? "00" : "30"}`;
  const clockEmoji = minute === 0 ? CLOCK_EMOJI_FULL[hour] : CLOCK_EMOJI_HALF[hour];
  const answerLabel = formatTime(hour, minute);
  const answerKey = formatKey(hour, minute);

  const distractorTimes = [];
  const candidateTimes = [];
  // Opposite half/full at same hour + nearby hours
  candidateTimes.push({ h: hour, m: minute === 0 ? 30 : 0 });
  const hPlus = hour === 12 ? 1 : hour + 1;
  const hMinus = hour === 1 ? 12 : hour - 1;
  const hPlus2 = ((hour + 1) % 12) + 1;
  candidateTimes.push({ h: hPlus, m: minute });
  candidateTimes.push({ h: hMinus, m: minute });
  candidateTimes.push({ h: hPlus2, m: minute === 0 ? 30 : 0 });

  for (const cand of shuffle(candidateTimes, rng)) {
    const key = formatKey(cand.h, cand.m);
    if (key !== answerKey && !distractorTimes.some((t) => formatKey(t.h, t.m) === key)) {
      distractorTimes.push(cand);
    }
    if (distractorTimes.length === 2) break;
  }

  const handDesc =
    minute === 0
      ? `短針指著 ${hour}、長針指著最上面的 12`
      : `短針在 ${hour} 和 ${hour === 12 ? 1 : hour + 1} 中間、長針指著最下面的 6`;
  const praise = pick(PRAISE_POOL, rng);

  const rawOptions = [
    {
      label: `${clockEmoji} ${answerLabel}`,
      value: answerKey,
      correct: true,
      praise: `${praise} 現在就是 ${answerLabel} 喔！`,
    },
    ...distractorTimes.map((t) => {
      const emoji = t.m === 0 ? CLOCK_EMOJI_FULL[t.h] : CLOCK_EMOJI_HALF[t.h];
      return {
        label: `${emoji} ${formatTime(t.h, t.m)}`,
        value: formatKey(t.h, t.m),
        correct: false,
        hint:
          minute === 0
            ? `長針指著 12 是「整點」，再看看短針指著哪個數字喔！`
            : `長針指著 6 是「半點（點半）」，再看看短針剛走過哪個數字喔！`,
      };
    }),
  ];

  return {
    level,
    type: "choice",
    badge: "🕒 時鐘小任務",
    prompt: `看看時鐘（${handDesc}），現在是幾點呢？`,
    speakPrompt: `看看這個時鐘！${handDesc}，現在是幾點呢？`,
    visualItems: [clockEmoji],
    clock: { hour, minute },
    answer: answerKey,
    meta: { clock: { hour, minute }, isHalfHour: minute === 30 },
    options: shuffle(rawOptions, rng),
  };
}

// ---------- Public Question & Round Generators ----------

export function generateQuestion(level, type, options = {}) {
  const lvl = normalizeLevel(level);
  const rng = typeof options.rng === "function" ? options.rng : Math.random;
  const cfg = LEVELS[lvl];
  const resolvedType = type || pick(cfg.types, rng);

  if (!cfg.types.includes(resolvedType)) {
    throw new RangeError(
      `Question type "${resolvedType}" is not supported for level L${lvl}. Allowed: ${cfg.types.join(", ")}`
    );
  }

  let q;
  switch (resolvedType) {
    case "count":
      q = buildCountQuestion(lvl, rng);
      break;
    case "add":
      q = buildAddQuestion(lvl, rng);
      break;
    case "subtract":
      q = buildSubtractQuestion(lvl, rng);
      break;
    case "compare":
      q = buildCompareQuestion(lvl, rng);
      break;
    case "missing":
      q = buildMissingQuestion(lvl, rng);
      break;
    case "number-order":
      q = buildNumberOrderQuestion(lvl, rng);
      break;
    case "pattern":
      q = buildPatternQuestion(lvl, rng);
      break;
    case "choice":
      q = buildChoiceQuestion(lvl, rng);
      break;
    default:
      throw new RangeError(`Unknown question type: ${resolvedType}`);
  }

  return q;
}

function normalizeWeakTypes(weakTypes, allowedTypes) {
  const weights = {};
  if (Array.isArray(weakTypes)) {
    weakTypes.forEach((t) => {
      if (allowedTypes.includes(t)) {
        weights[t] = (weights[t] || 0) + 1;
      }
    });
  } else if (weakTypes && typeof weakTypes === "object") {
    Object.keys(weakTypes).forEach((t) => {
      const val = Number(weakTypes[t]);
      if (allowedTypes.includes(t) && Number.isFinite(val) && val > 0) {
        weights[t] = val;
      }
    });
  }
  return weights;
}

function pickWeightedType(types, weightMap, rng) {
  let total = 0;
  for (const t of types) {
    total += Math.max(0.01, weightMap[t] || 1);
  }
  let roll = rng() * total;
  for (const t of types) {
    roll -= Math.max(0.01, weightMap[t] || 1);
    if (roll <= 0) return t;
  }
  return types[types.length - 1];
}

function planRoundTypes(levelConfig, count, weakTypes, rng) {
  const allowed = levelConfig.types;
  const weakMap = normalizeWeakTypes(weakTypes, allowed);
  const weakKeys = Object.keys(weakMap).sort((a, b) => weakMap[b] - weakMap[a]);

  // Compute expected baseline count per type (without weakTypes) so weak-type boosting guarantees +1 over baseline
  const totalBaseWeight = allowed.reduce((acc, t) => acc + (levelConfig.baseWeights[t] || 1), 0);
  const selected = [];

  if (weakKeys.length > 0 && count >= 2) {
    // Boost the top weak type by at least +1 over its expected baseline share,
    // while reserving at least 1 slot for another type so minDistinctTypes >= 2 is always satisfied.
    const primaryWeak = weakKeys[0];
    const expectedBaseline = Math.ceil((count * (levelConfig.baseWeights[primaryWeak] || 1)) / totalBaseWeight);
    const boostedCount = Math.min(count - 1, Math.max(2, expectedBaseline + 1));
    for (let i = 0; i < boostedCount; i++) {
      selected.push(primaryWeak);
    }

    // Reserve at least 1 non-primary type for variety (essential for L2~L5 >= 2 distinct types)
    const otherTypes = allowed.filter((t) => t !== primaryWeak);
    if (otherTypes.length > 0 && selected.length < count) {
      const secondaryWeak = weakKeys.find((t) => t !== primaryWeak);
      selected.push(secondaryWeak || pick(otherTypes, rng));
    }

    // Fill any remaining slots with boosted weighted random draw
    const combinedWeights = {};
    for (const t of allowed) {
      combinedWeights[t] = (levelConfig.baseWeights[t] || 1) + (weakMap[t] || 0) * 2.5;
    }
    while (selected.length < count) {
      selected.push(pickWeightedType(allowed, combinedWeights, rng));
    }
  } else {
    // Standard balanced round (no weakTypes): guarantee variety across level types
    if (levelConfig.level === 3 || levelConfig.level === 4) {
      const primaryType = levelConfig.level === 3 ? "add" : "subtract";
      const secondaryTypes = allowed.filter((t) => t !== primaryType);
      // 3 core calculation + 2 varied forms (missing / choice)
      const primaryCount = Math.min(count - 1, 3);
      for (let i = 0; i < primaryCount; i++) selected.push(primaryType);
      const shuffledSecondary = shuffle(secondaryTypes, rng);
      let idx = 0;
      while (selected.length < count) {
        selected.push(shuffledSecondary[idx % shuffledSecondary.length]);
        idx++;
      }
    } else {
      // L1, L2, L5: cover distinct types first, then weighted fill
      const shuffledAllowed = shuffle(allowed, rng);
      for (const t of shuffledAllowed) {
        if (selected.length < count) selected.push(t);
      }
      while (selected.length < count) {
        selected.push(pickWeightedType(allowed, levelConfig.baseWeights, rng));
      }
    }
  }

  // Final safeguard: ensure at least minDistinctTypes when allowed.length >= 2 and count >= 2
  const distinct = new Set(selected);
  if (allowed.length >= 2 && count >= 2 && distinct.size < levelConfig.minDistinctTypes) {
    const existing = selected[0];
    const alt = pick(allowed.filter((t) => t !== existing), rng);
    selected[selected.length - 1] = alt;
  }

  return shuffle(selected, rng);
}

function getQuestionSignature(q) {
  return `${q.type}|${q.equation || ""}|${q.answer}|${JSON.stringify(q.sequence || q.numbers || q.groups || q.compareGroups || q.clock || "")}`;
}

export function generateRound(level, options = {}) {
  const lvl = normalizeLevel(level);
  const cfg = LEVELS[lvl];
  const count = Number.isInteger(options.count) && options.count > 0 ? options.count : ROUND_SIZE;
  const rng = typeof options.rng === "function" ? options.rng : Math.random;
  const plannedTypes = planRoundTypes(cfg, count, options.weakTypes, rng);

  const seen = new Set();
  const questions = plannedTypes.map((type, index) => {
    let q = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = generateQuestion(lvl, type, { rng });
      const sig = getQuestionSignature(candidate);
      q = candidate;
      if (!seen.has(sig)) {
        seen.add(sig);
        break;
      }
    }
    return {
      id: `L${lvl}-Q${index + 1}-${q.type}`,
      index: index + 1,
      ...q,
    };
  });

  return {
    level: lvl,
    levelCode: cfg.code,
    levelTitle: cfg.title,
    total: questions.length,
    questions,
  };
}
