// Audrey繪本學堂 — 數學題目產生器引擎 (F2 / Issue #56，升級 L1～L7 與十格魔法盒 4 種新題型)
// 純 ES Module，零 UI / DOM 相依，可供瀏覽器與 Node.js (node --test) 共用。

export const ROUND_SIZE = 5;
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 7;
export const LEVEL_ORDER = Object.freeze([1, 2, 3, 4, 5, 6, 7]);

export const QUESTION_TYPES = Object.freeze([
  "count",
  "add",
  "subtract",
  "compare",
  "pattern",
  "choice",
  "missing",
  "number-order",
  "pack-ten",
  "ten-plus",
  "make-ten",
  "bridge-ten",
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
  "pack-ten": "打包成十",
  "ten-plus": "10 加幾魔法",
  "make-ten": "十的好朋友",
  "bridge-ten": "搬過去湊十",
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
    title: "L2・認識 10 與「十幾」魔法",
    shortDesc: "打包成 10、10 加幾不用數、湊十好朋友",
    icon: "📦",
    types: Object.freeze(["pack-ten", "ten-plus", "make-ten"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({ "pack-ten": 1, "ten-plus": 1, "make-ten": 1 }),
  }),
  3: Object.freeze({
    level: 3,
    code: "L3",
    title: "L3・11～20 數感探險",
    shortDesc: "11～20 封箱點數、順序、少了哪個數與比大小",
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
  4: Object.freeze({
    level: 4,
    code: "L4",
    title: "L4・11～20 不進位加法",
    shortDesc: "1 盒 10 加散數的不進位加法",
    icon: "🌷",
    types: Object.freeze(["add", "missing", "choice"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({ add: 3, missing: 1, choice: 1 }),
  }),
  5: Object.freeze({
    level: 5,
    code: "L5",
    title: "L5・跨十進位魔法",
    shortDesc: "搬過去湊滿 10 的跨十進位加法",
    icon: "🚀",
    types: Object.freeze(["bridge-ten", "ten-plus"]),
    minDistinctTypes: 1,
    baseWeights: Object.freeze({ "bridge-ten": 4, "ten-plus": 1 }),
  }),
  6: Object.freeze({
    level: 6,
    code: "L6",
    title: "L6・11～20 不退位減法",
    shortDesc: "個位足夠減的 11～20 不退位減法",
    icon: "🌻",
    types: Object.freeze(["subtract", "missing", "choice"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({ subtract: 3, missing: 1, choice: 1 }),
  }),
  7: Object.freeze({
    level: 7,
    code: "L7",
    title: "L7・綜合小達人",
    shortDesc: "加減混合、跨十進位、規律與整點半點時鐘",
    icon: "🌟",
    types: Object.freeze(["add", "subtract", "pattern", "choice", "bridge-ten"]),
    minDistinctTypes: 2,
    baseWeights: Object.freeze({
      add: 1.2,
      subtract: 1.2,
      pattern: 1,
      choice: 1,
      "bridge-ten": 1.2,
    }),
  }),
});

export function getAllLevels() {
  return LEVEL_ORDER.map((lvl) => LEVELS[lvl]);
}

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

// All 26 valid bridge-ten pairs: a in [6..9], b in [2..9], 11 <= a + b <= 18
const BRIDGE_TEN_PAIRS = Object.freeze(
  (() => {
    const list = [];
    for (let a = 6; a <= 9; a++) {
      for (let b = 2; b <= 9; b++) {
        const sum = a + b;
        if (sum >= 11 && sum <= 18) {
          list.push(Object.freeze({ leftCount: a, rightCount: b, sum }));
        }
      }
    }
    return list;
  })()
);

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
  if (!Number.isInteger(num) || num < MIN_LEVEL || num > MAX_LEVEL) {
    throw new RangeError(
      `Unsupported math level: ${level}. Expected integer ${MIN_LEVEL}..${MAX_LEVEL}.`
    );
  }
  return num;
}

export function getLevelConfig(level) {
  return LEVELS[normalizeLevel(level)];
}

/**
 * Builds an item group object with sealed ten-frame metadata.
 * sealedTen is true strictly when enableSealedTen is true AND count > 10 (so tenBoxes >= 1).
 */
function buildItemGroup(emoji, count, enableSealedTen, extra = null) {
  const useSealed = Boolean(enableSealedTen) && count > 10;
  const tenBoxes = useSealed ? Math.floor(count / 10) : 0;
  const ones = useSealed ? count % 10 : count;
  const grp = {
    emoji,
    count,
    tenBoxes,
    ones,
    sealedTen: useSealed && tenBoxes >= 1,
  };
  return extra ? { ...extra, ...grp } : grp;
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

function buildNumericOptions(answer, min, max, unit, rng, hintBuilder, customPraise = null) {
  const distractors = pickUniqueDistractors(answer, min, max, 2, rng);
  const praise = customPraise || pick(PRAISE_POOL, rng);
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

// ---------- Non-carry L4 & Non-borrow L6 Pair Generators ----------

/**
 * Generates (augend, addend, sum) strictly obeying L4/L7 non-carry addition rules:
 * - augend in [11, 18]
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
 * Generates (minuend, subtrahend, difference) strictly obeying L6/L7 non-borrow subtraction rules:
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

// ---------- New Ten-Frame Question Builders (L2 / L5 / L7) ----------

function buildPackTenQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  // Guarantee stable coverage of target === 20 (~16%) alongside uniform 11..19
  const target = rng() < 0.16 ? 20 : randInt(11, 19, rng);
  const tenBoxes = Math.floor(target / 10);
  const ones = target % 10;
  const isTwenty = target === 20;
  const equation = isTwenty ? "10 + 10 = ?" : `10 + ${ones} = ?`;
  const mergedEquation = isTwenty ? "10 + 10 = 20" : `10 + ${ones} = ${target}`;

  const actionSpeech = isTwenty
    ? `啪！裝滿兩盒 10 囉！1 盒 10 加 1 盒 10，合起來是多少呢？`
    : `啪！裝滿一盒變成 10 囉！1 盒 10 加上 ${ones} ${item.unit}散數，合起來是多少呢？`;
  const revealSpeech = isTwenty
    ? "10 加 10 就是 20！"
    : `10 和 ${ones} 合體就是 ${target}！`;
  const praise = isTwenty
    ? `太棒了！兩盒 10 合起來就是 20！`
    : `太棒了！1 盒 10 加 ${ones} ${item.unit}就是 ${target}！`;

  return {
    level,
    type: "pack-ten",
    badge: "📦 裝滿一盒變 10！",
    prompt: `把${item.name}裝進十格點心盒，裝滿 10 ${item.unit}變一盒，全部有幾${item.unit}呢？`,
    speakPrompt: `把${item.name}裝進十格點心盒！裝滿十${item.unit}就會封箱變成一盒十喔，全部有幾${item.unit}呢？`,
    equation,
    item: { emoji: item.emoji, name: item.name, unit: item.unit },
    target,
    tenBoxes,
    ones,
    packTen: {
      emoji: item.emoji,
      unit: item.unit,
      itemName: item.name,
      target,
      tenBoxes,
      ones,
      isTwenty,
      mergedEquation,
      actionSpeech,
      revealSpeech,
    },
    answer: target,
    meta: { target, tenBoxes, ones, isTwenty },
    options: buildNumericOptions(
      target,
      10,
      20,
      "",
      rng,
      () =>
        isTwenty
          ? "點「裝滿一盒 10！」看看有幾盒 10 喔！1 盒 10 加 1 盒 10，再試一次！"
          : `先點「裝滿一盒 10！」，看看 1 盒 10 旁邊還有幾${item.unit}散數，合起來再選一次喔！`,
      praise
    ),
  };
}

function buildTenPlusQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  const roll = rng();
  let variant;
  let left;
  let right;
  let needsSwap;
  let tenBoxes;
  let ones;
  let answer;

  if (roll < 0.4) {
    variant = "ten-plus-n";
    ones = randInt(1, 9, rng);
    left = 10;
    right = ones;
    needsSwap = false;
    tenBoxes = 1;
    answer = 10 + ones;
  } else if (roll < 0.8) {
    variant = "n-plus-ten";
    ones = randInt(1, 9, rng);
    left = ones;
    right = 10;
    needsSwap = true;
    tenBoxes = 1;
    answer = 10 + ones;
  } else {
    variant = "ten-plus-ten";
    ones = 0;
    left = 10;
    right = 10;
    needsSwap = false;
    tenBoxes = 2;
    answer = 20;
  }

  const equation = `${left} + ${right} = ?`;
  const swappedEquation = needsSwap ? `10 + ${ones} = ?` : null;
  const boxLabel =
    tenBoxes === 2 ? "1 盒 + 1 盒 = 2 盒" : `1 盒 10 + ${ones} ${item.unit}`;

  let prompt;
  let speakPrompt;
  let praise;
  if (variant === "ten-plus-n") {
    prompt = `1 盒封好的 10 ${item.unit}${item.name}，加上 ${ones} ${item.unit}散數，合起來有幾${item.unit}？`;
    speakPrompt = `不用一顆一顆數喔！10 加 ${ones}，把 1 盒 10 和 ${ones} 合起來是多少呢？`;
    praise = `超快超準！10 加 ${ones} 直接合體就是 ${answer}！`;
  } else if (variant === "n-plus-ten") {
    prompt = `${ones} ${item.unit}${item.name}加上 1 盒封好的 10 ${item.unit}，不用從頭數，合起來有幾${item.unit}？`;
    speakPrompt = `不用一顆一顆數喔！${ones} 加 10 可以用交換小魔法變成 10 加 ${ones}，合起來是多少呢？`;
    praise = `太厲害了！${ones} 加 10 交換變成 10 加 ${ones}，就是 ${answer}！`;
  } else {
    prompt = `左邊 1 盒 10 ${item.unit}${item.name}，右邊再加 1 盒 10 ${item.unit}，兩盒合起來有幾${item.unit}？`;
    speakPrompt = `兩盒十合起來是多少呢？1 盒 10 加 1 盒 10，10 加 10 等於多少？`;
    praise = `好棒！1 盒 10 加 1 盒 10 是 2 盒，就是 20！`;
  }

  const swapSpeech = needsSwap
    ? `交換小魔法！${ones} 加 10 換成 10 加 ${ones}，答案一樣喔！`
    : null;
  const peekSpeech = `偷偷看一眼，這盒裡面真的有 10 ${item.unit}喔！`;

  return {
    level,
    type: "ten-plus",
    badge: "⚡ 10 加幾不用數",
    prompt,
    speakPrompt,
    equation,
    item: { emoji: item.emoji, name: item.name, unit: item.unit },
    variant,
    left,
    right,
    needsSwap,
    tenBoxes,
    ones,
    tenPlus: {
      emoji: item.emoji,
      unit: item.unit,
      itemName: item.name,
      variant,
      left,
      right,
      needsSwap,
      tenBoxes,
      ones,
      swappedEquation,
      boxLabel,
      swapSpeech,
      peekSpeech,
    },
    answer,
    meta: {
      operation: "add",
      variant,
      left,
      right,
      needsSwap,
      tenBoxes,
      ones,
      sum: answer,
    },
    options: buildNumericOptions(
      answer,
      10,
      20,
      "",
      rng,
      () => {
        if (needsSwap) {
          return `試試點「🔄 交換小魔法」把 10 移到左邊變成 10 + ${ones}，再想一次喔！`;
        }
        if (tenBoxes === 2) {
          return "1 盒 10 加 1 盒 10 是 2 盒十喔！想想兩個十合起來是多少，再試一次！";
        }
        return `把 1 盒 10 和 ${ones} ${item.unit}直接合體，不用一顆一顆數，再試一次喔！`;
      },
      praise
    ),
  };
}

function buildMakeTenQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  const filledCount = randInt(1, 9, rng);
  const emptyCount = 10 - filledCount;
  const equation = `${filledCount} + ? = 10`;
  const completeEquation = `${filledCount} + ${emptyCount} = 10`;
  const completeSpeech = `太棒了！${filledCount} 和 ${emptyCount} 是十的好朋友，啪！裝滿一盒變成 10 囉！`;

  return {
    level,
    type: "make-ten",
    badge: "🎯 十的好朋友",
    prompt: `盒子裡已經有 ${filledCount} ${item.unit}${item.name}，再放幾${item.unit}就能裝滿 10 ${item.unit}呢？`,
    speakPrompt: `找找十的好朋友！盒子裡已經有 ${filledCount} ${item.unit}${item.name}，看看發光的空格，再放幾${item.unit}就能裝滿 10 ${item.unit}呢？`,
    equation,
    item: { emoji: item.emoji, name: item.name, unit: item.unit },
    filledCount,
    emptyCount,
    makeTen: {
      emoji: item.emoji,
      unit: item.unit,
      itemName: item.name,
      filledCount,
      emptyCount,
      target: 10,
      completeEquation,
      completeSpeech,
    },
    answer: emptyCount,
    meta: { filledCount, emptyCount, a: filledCount, target: 10 },
    options: buildNumericOptions(
      emptyCount,
      1,
      9,
      "",
      rng,
      (picked) =>
        `看看十格盒裡發光的空格還有幾格喔！${filledCount} 加 ${picked} 還沒剛好 10，再數數空格試一次！`,
      completeSpeech
    ),
  };
}

function buildBridgeTenQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  const { leftCount, rightCount, sum } = pick(BRIDGE_TEN_PAIRS, rng);
  const needToTen = 10 - leftCount;
  const remainder = rightCount - needToTen;
  const originalEquation = `${leftCount} + ${rightCount} = ?`;
  const bridgedEquation = `${leftCount} + ${rightCount} ➔ 10 + ${remainder} = ?`;
  const bridgeSpeech = `太棒了！搬 ${needToTen} ${item.unit}過去把 ${leftCount} 補滿變成 10，右邊剩下 ${remainder} ${item.unit}，10 加 ${remainder} 是多少呢？`;
  const praise = `超級厲害！${leftCount} 加 ${rightCount} 搬 ${needToTen} 湊成 10 加 ${remainder}，答案就是 ${sum}！`;

  return {
    level,
    type: "bridge-ten",
    badge: "🚀 搬過去湊十",
    prompt: `左盒有 ${leftCount} ${item.unit}${item.name}，右邊有 ${rightCount} ${item.unit}，搬過去湊滿 10 ${item.unit}，合起來有幾${item.unit}呢？`,
    speakPrompt: `用湊十魔法算算看！${leftCount} 加 ${rightCount}，把右邊的${item.name}搬過去補滿 10 ${item.unit}，合起來是多少呢？`,
    equation: originalEquation,
    item: { emoji: item.emoji, name: item.name, unit: item.unit },
    leftCount,
    rightCount,
    needToTen,
    remainder,
    bridgeTen: {
      emoji: item.emoji,
      unit: item.unit,
      itemName: item.name,
      leftCount,
      rightCount,
      needToTen,
      remainder,
      originalEquation,
      bridgedEquation,
      bridgeSpeech,
    },
    answer: sum,
    meta: {
      operation: "bridge-ten",
      augend: leftCount,
      addend: rightCount,
      leftCount,
      rightCount,
      needToTen,
      remainder,
      sum,
    },
    options: buildNumericOptions(
      sum,
      11,
      20,
      "",
      rng,
      () =>
        `點「✨ 搬過去湊滿 10！」看看喔！先搬 ${needToTen} ${item.unit}把 ${leftCount} 補成 10，右邊剩下 ${remainder} ${item.unit}，10 加 ${remainder} 是多少呢？`,
      praise
    ),
  };
}

// ---------- Existing Question Builders (Updated for L1/L3/L4/L6/L7 & Sealed Ten-Frame) ----------

function buildCountQuestion(level, rng) {
  const item = pick(ITEMS_CATALOG, rng);
  const isL1 = level === 1;
  const minVal = isL1 ? 2 : 11;
  const maxVal = isL1 ? 10 : 20;
  const count = randInt(minVal, maxVal, rng);
  const optMin = isL1 ? 1 : 10;
  const optMax = isL1 ? 10 : 20;
  const sealedTenFrame = !isL1 && count > 10;

  return {
    level,
    type: "count",
    badge: "🔢 點數數數",
    prompt: sealedTenFrame
      ? `先看看有幾盒 10，再數數散開的${item.name}，總共有幾${item.unit}呢？`
      : `點一點畫面上的${item.name}，總共有幾${item.unit}呢？`,
    speakPrompt: sealedTenFrame
      ? `先看封好的 10 盒，再數旁邊散開的${item.name}，總共有幾${item.unit}呢？`
      : `一起來數數看！點一點畫面上的${item.name}，總共有幾${item.unit}呢？`,
    sealedTenFrame,
    groups: [buildItemGroup(item.emoji, count, sealedTenFrame)],
    answer: count,
    meta: {
      count,
      itemName: item.name,
      tenBoxes: sealedTenFrame ? Math.floor(count / 10) : 0,
      ones: sealedTenFrame ? count % 10 : count,
    },
    options: buildNumericOptions(count, optMin, optMax, item.unit, rng, (picked, ans) =>
      picked < ans
        ? `再多數幾個喔！試著看看 10 盒和散開的${item.name}，不只 ${picked} ${item.unit} 喔！`
        : `好像多算了一點點喔！慢慢再數一次${item.name}！`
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
  const isL1 = level === 1;

  if (isL1) {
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

  const sealedTenFrame = !isL1 && a > 10;

  return {
    level,
    type: "add",
    badge: "➕ 加法小挑戰",
    prompt: `左邊有 ${a} ${item.unit}${item.name}，加上右邊 ${b} ${item.unit}，合起來有幾${item.unit}？`,
    speakPrompt: `算算看！${a} 加 ${b} 等於多少？左邊有 ${a} ${item.unit}${item.name}，再加上 ${b} ${item.unit}，合起來有幾${item.unit}呢？`,
    equation: `${a} + ${b} = ?`,
    sealedTenFrame,
    groups: [
      buildItemGroup(item.emoji, a, sealedTenFrame),
      buildItemGroup(item.emoji, b, false),
    ],
    answer: sum,
    meta: { operation: "add", augend: a, addend: b, sum, onesSum },
    options: buildNumericOptions(sum, optMin, optMax, "", rng, (picked, ans) =>
      level >= 4
        ? `先保留 1 盒 10，算散數 ${a % 10} 加 ${b}，再合起來喔！不是 ${picked}，再試一次！`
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
      level >= 6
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
    sealedTenFrame: true,
    compareGroups: [
      buildItemGroup(item.emoji, leftCount, true, { label: `左邊盤子（${leftCount}）` }),
      buildItemGroup(item.emoji, rightCount, true, { label: `右邊盤子（${rightCount}）` }),
    ],
    answer: correctSide,
    meta: { leftCount, rightCount, askMore },
    options: shuffle(rawOptions, rng),
  };
}

function buildMissingQuestion(level, rng) {
  if (level === 3) {
    // L3 (was L2): 11~20 sequence with one missing number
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

  if (level === 4) {
    // L4 (was L3): Non-carry addition missing addend: a + ? = sum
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

  // L6 (was L4): Non-borrow subtraction missing subtrahend: a - ? = diff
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
  if (level === 4) {
    // L4 (was L3): Contextual non-carry addition choice question with sealed ten-frame groups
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
      sealedTenFrame: true,
      groups: [
        buildItemGroup(item.emoji, augend, true),
        buildItemGroup(item.emoji, addend, false),
      ],
      answer: sum,
      meta: { operation: "add", augend, addend, sum, onesSum },
      options: buildNumericOptions(sum, 11, 20, item.unit, rng, (picked) =>
        `想想看 ${augend} 加 ${addend}，先保留 1 盒 10，算散數 ${augend % 10} 加 ${addend} 喔！不是 ${picked} ${item.unit}，再試一次！`
      ),
    };
  }

  if (level === 6) {
    // L6 (was L4): Contextual non-borrow subtraction choice question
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

  // L7 (was L5): Full-hour & half-hour clock reading
  const hour = randInt(1, 12, rng);
  const minute = rng() < 0.5 ? 0 : 30;
  const formatTime = (h, m) => (m === 0 ? `${h} 點整` : `${h} 點半`);
  const formatKey = (h, m) => `${h}:${m === 0 ? "00" : "30"}`;
  const clockEmoji = minute === 0 ? CLOCK_EMOJI_FULL[hour] : CLOCK_EMOJI_HALF[hour];
  const answerLabel = formatTime(hour, minute);
  const answerKey = formatKey(hour, minute);

  const distractorTimes = [];
  const candidateTimes = [];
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

  switch (resolvedType) {
    case "count":
      return buildCountQuestion(lvl, rng);
    case "add":
      return buildAddQuestion(lvl, rng);
    case "subtract":
      return buildSubtractQuestion(lvl, rng);
    case "compare":
      return buildCompareQuestion(lvl, rng);
    case "missing":
      return buildMissingQuestion(lvl, rng);
    case "number-order":
      return buildNumberOrderQuestion(lvl, rng);
    case "pattern":
      return buildPatternQuestion(lvl, rng);
    case "choice":
      return buildChoiceQuestion(lvl, rng);
    case "pack-ten":
      return buildPackTenQuestion(lvl, rng);
    case "ten-plus":
      return buildTenPlusQuestion(lvl, rng);
    case "make-ten":
      return buildMakeTenQuestion(lvl, rng);
    case "bridge-ten":
      return buildBridgeTenQuestion(lvl, rng);
    default:
      throw new RangeError(`Unknown question type: ${resolvedType}`);
  }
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

  const totalBaseWeight = allowed.reduce((acc, t) => acc + (levelConfig.baseWeights[t] || 1), 0);
  const selected = [];

  if (weakKeys.length > 0 && count >= 2) {
    const primaryWeak = weakKeys[0];
    const expectedBaseline = Math.ceil(
      (count * (levelConfig.baseWeights[primaryWeak] || 1)) / totalBaseWeight
    );
    const maxForPrimary = levelConfig.minDistinctTypes >= 2 ? count - 1 : count;
    const boostedCount = Math.min(maxForPrimary, Math.max(2, expectedBaseline + 1));
    for (let i = 0; i < boostedCount; i++) {
      selected.push(primaryWeak);
    }

    const otherTypes = allowed.filter((t) => t !== primaryWeak);
    if (levelConfig.minDistinctTypes >= 2 && otherTypes.length > 0 && selected.length < count) {
      const secondaryWeak = weakKeys.find((t) => t !== primaryWeak);
      selected.push(secondaryWeak || pick(otherTypes, rng));
    }

    const combinedWeights = {};
    for (const t of allowed) {
      combinedWeights[t] = (levelConfig.baseWeights[t] || 1) + (weakMap[t] || 0) * 2.5;
    }
    while (selected.length < count) {
      selected.push(pickWeightedType(allowed, combinedWeights, rng));
    }
  } else {
    // Standard balanced round (no weakTypes)
    if (levelConfig.level === 4 || levelConfig.level === 6) {
      const primaryType = levelConfig.level === 4 ? "add" : "subtract";
      const secondaryTypes = allowed.filter((t) => t !== primaryType);
      const primaryCount = Math.min(count - 1, 3);
      for (let i = 0; i < primaryCount; i++) selected.push(primaryType);
      const shuffledSecondary = shuffle(secondaryTypes, rng);
      let idx = 0;
      while (selected.length < count) {
        selected.push(shuffledSecondary[idx % shuffledSecondary.length]);
        idx++;
      }
    } else if (levelConfig.level === 5) {
      // L5: bridge-ten primary (4/5), supplemented by ten-plus (1/5)
      const bridgeCount = count >= 2 ? Math.max(1, count - 1) : count;
      for (let i = 0; i < bridgeCount; i++) selected.push("bridge-ten");
      while (selected.length < count) selected.push("ten-plus");
    } else {
      // L1, L2, L3, L7: cover distinct types first, then weighted fill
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
    const alt = pick(
      allowed.filter((t) => t !== existing),
      rng
    );
    selected[selected.length - 1] = alt;
  }

  return shuffle(selected, rng);
}

function getEquationKey(q) {
  if (q.type === "bridge-ten") {
    return `bridge-ten:${q.leftCount}+${q.rightCount}`;
  }
  if (q.type === "ten-plus") {
    return `ten-plus:${q.left}+${q.right}`;
  }
  if (q.type === "pack-ten") {
    return `pack-ten:${q.target}`;
  }
  if (q.type === "make-ten") {
    return `make-ten:${q.filledCount}+${q.emptyCount}`;
  }
  if (q.equation) {
    return `${q.type}:${q.equation}`;
  }
  return "";
}

function getQuestionSignature(q) {
  return `${q.type}|${q.equation || ""}|${q.answer}|${JSON.stringify(
    q.sequence || q.numbers || q.groups || q.compareGroups || q.clock || q.target || ""
  )}`;
}

export function generateRound(level, options = {}) {
  const lvl = normalizeLevel(level);
  const cfg = LEVELS[lvl];
  const count = Number.isInteger(options.count) && options.count > 0 ? options.count : ROUND_SIZE;
  const rng = typeof options.rng === "function" ? options.rng : Math.random;
  const plannedTypes = planRoundTypes(cfg, count, options.weakTypes, rng);

  const seen = new Set();
  let prevEqKey = "";

  const questions = plannedTypes.map((type, index) => {
    let q = null;
    for (let attempt = 0; attempt < 24; attempt++) {
      const candidate = generateQuestion(lvl, type, { rng });
      const sig = getQuestionSignature(candidate);
      const eqKey = getEquationKey(candidate);
      const sameAdjacentEq = Boolean(prevEqKey && eqKey && eqKey === prevEqKey);
      q = candidate;
      if (!seen.has(sig) && !sameAdjacentEq) {
        seen.add(sig);
        break;
      }
      // If all signatures were somehow seen, still avoid adjacent identical equation
      if (attempt >= 16 && !sameAdjacentEq) {
        seen.add(sig);
        break;
      }
    }
    prevEqKey = getEquationKey(q);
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
