// 概念小卡注音渲染器 — 重用共用台灣直排右側注音工具（js/zhuyin.js + style.css .zy-*）
// 同時支援 JSON 提供的逐字 chars 陣列與介面說明文字自動注音

const CHAR_ZHUYIN = {
  一: "ㄧ", 二: "ㄦˋ", 三: "ㄙㄢ", 四: "ㄙˋ", 五: "ㄨˇ",
  六: "ㄌㄧㄡˋ", 七: "ㄑㄧ", 八: "ㄅㄚ", 九: "ㄐㄧㄡˇ", 十: "ㄕˊ",
  零: "ㄌㄧㄥˊ", 幾: "ㄐㄧˇ", 兩: "ㄌㄧㄤˇ", 雙: "ㄕㄨㄤ", 半: "ㄅㄢˋ",
  認: "ㄖㄣˋ", 識: "ㄕˋ", 新: "ㄒㄧㄣ", 事: "ㄕˋ", 物: "ㄨˋ",
  挑: "ㄊㄧㄠ", 張: "ㄓㄤ", 小: "ㄒㄧㄠˇ", 卡: "ㄎㄚˇ", 跟: "ㄍㄣ",
  著: "˙ㄓㄜ", 照: "ㄓㄠˋ", 片: "ㄆㄧㄢˋ", 生: "ㄕㄥ", 活: "ㄏㄨㄛˊ",
  裡: "ㄌㄧˇ", 的: "˙ㄉㄜ", 詞: "ㄘˊ", 彙: "ㄏㄨㄟˋ", 吧: "˙ㄅㄚ",
  全: "ㄑㄩㄢˊ", 部: "ㄅㄨˋ", 天: "ㄊㄧㄢ", 空: "ㄎㄨㄥ", 與: "ㄩˇ",
  氣: "ㄑㄧˋ", 地: "ㄉㄧˋ", 點: "ㄉㄧㄢˇ", 交: "ㄐㄧㄠ", 通: "ㄊㄨㄥ",
  職: "ㄓˊ", 業: "ㄧㄝˋ", 用: "ㄩㄥˋ", 品: "ㄆㄧㄣˇ", 食: "ㄕˊ",
  大: "ㄉㄚˋ", 自: "ㄗˋ", 然: "ㄖㄢˊ", 情: "ㄑㄧㄥˊ", 緒: "ㄒㄩˋ",
  需: "ㄒㄩ", 要: "ㄧㄠˋ", 複: "ㄈㄨˋ", 習: "ㄒㄧˊ", 這: "ㄓㄜˋ",
  些: "ㄒㄧㄝ", 超: "ㄔㄠ", 過: "ㄍㄨㄛˋ", 沒: "ㄇㄟˊ", 囉: "˙ㄌㄨㄛ",
  起: "ㄑㄧˇ", 再: "ㄗㄞˋ", 看: "ㄎㄢˋ", 次: "ㄘˋ", 馬: "ㄇㄚˇ",
  上: "ㄕㄤˋ", 總: "ㄗㄨㄥˇ", 共: "ㄍㄨㄥˋ", 個: "˙ㄍㄜ", 概: "ㄍㄞˋ",
  念: "ㄋㄧㄢˋ", 還: "ㄏㄞˊ", 了: "˙ㄌㄜ", 會: "ㄏㄨㄟˋ", 配: "ㄆㄟˋ",
  對: "ㄉㄨㄟˋ", 使: "ㄕˇ", 回: "ㄏㄨㄟˊ", 到: "ㄉㄠˋ", 清: "ㄑㄧㄥ",
  單: "ㄉㄢ", 開: "ㄎㄞ", 始: "ㄕˇ", 學: "ㄒㄩㄝˊ", 比: "ㄅㄧˇ",
  找: "ㄓㄠˇ", 第: "ㄉㄧˋ", 步: "ㄅㄨˋ", 真: "ㄓㄣ", 實: "ㄕˊ",
  聽: "ㄊㄧㄥ", 是: "ㄕˋ", 什: "ㄕㄜˊ", 麼: "˙ㄇㄜ", 意: "ㄧˋ",
  思: "˙ㄙ", 下: "ㄒㄧㄚˋ", 說: "ㄕㄨㄛ", 明: "ㄇㄧㄥˊ", 暫: "ㄓㄢˋ",
  時: "ㄕˊ", 載: "ㄗㄞˋ", 入: "ㄖㄨˋ", 失: "ㄕ", 敗: "ㄅㄞˋ",
  可: "ㄎㄜˇ", 以: "ㄧˇ", 喔: "ㄛ", 來: "ㄌㄞˊ", 源: "ㄩㄢˊ",
  授: "ㄕㄡˋ", 權: "ㄑㄩㄢˊ", 查: "ㄔㄚˊ", 原: "ㄩㄢˊ", 寫: "ㄒㄧㄝˇ",
  成: "ㄔㄥˊ", 圖: "ㄊㄨˊ", 我: "ㄨㄛˇ", 哪: "ㄋㄚˇ", 才: "ㄘㄞˊ",
  呢: "˙ㄋㄜ", 提: "ㄊㄧˊ", 示: "ㄕˋ", 題: "ㄊㄧˊ", 目: "ㄇㄨˋ",
  太: "ㄊㄞˋ", 棒: "ㄅㄤˋ", 你: "ㄋㄧˇ", 眼: "ㄧㄢˇ", 就: "ㄐㄧㄡˋ",
  出: "ㄔㄨ", 仔: "ㄗˇ", 細: "ㄒㄧˋ", 試: "ㄕˋ", 另: "ㄌㄧㄥˋ",
  請: "ㄑㄧㄥˇ", 符: "ㄈㄨˊ", 合: "ㄏㄜˊ", 幫: "ㄅㄤ", 語: "ㄩˇ",
  和: "ㄏㄢˋ", 醒: "ㄒㄧㄥˇ", 功: "ㄍㄨㄥ", 正: "ㄓㄥˋ", 確: "ㄑㄩㄝˋ",
  差: "ㄔㄚ", 想: "ㄒㄧㄤˇ", 樣: "ㄧㄤˋ", 子: "˙ㄗ", 選: "ㄒㄩㄢˇ",
  句: "ㄐㄩˋ", 話: "ㄏㄨㄚˋ", 把: "ㄅㄚˇ", 得: "˙ㄉㄜ", 最: "ㄗㄨㄟˋ",
  朗: "ㄌㄤˇ", 讀: "ㄉㄨˊ", 答: "ㄉㄚˊ", 好: "ㄏㄠˇ", 造: "ㄗㄠˋ",
  其: "ㄑㄧˊ", 他: "ㄊㄚ", 厲: "ㄌㄧˋ", 害: "ㄏㄞˋ", 已: "ㄧˇ",
  經: "ㄐㄧㄥ", 升: "ㄕㄥ", 級: "ㄐㄧˊ", 玩: "ㄨㄢˊ", 在: "ㄗㄞˋ",
  稍: "ㄕㄠ", 後: "ㄏㄡˋ", 分: "ㄈㄣ", 類: "ㄌㄟˋ", 前: "ㄑㄧㄢˊ",
  有: "ㄧㄡˇ", 重: "ㄔㄨㄥˊ", 繪: "ㄏㄨㄟˋ", 本: "ㄅㄣˇ", 堂: "ㄊㄤˊ",
  內: "ㄋㄟˋ", 建: "ㄐㄧㄢˋ", 範: "ㄈㄢˋ", 例: "ㄌㄧˋ", 家: "ㄐㄧㄚ",
  長: "ㄓㄤˇ", 行: "ㄒㄧㄥˊ", 供: "ㄍㄨㄥ", 公: "ㄍㄨㄥ", 領: "ㄌㄧㄥˇ",
  域: "ㄩˋ", 作: "ㄗㄨㄛˋ", 者: "ㄓㄜˇ", 夕: "ㄒㄧˋ", 陽: "ㄧㄤˊ",
  日: "ㄖˋ", 早: "ㄗㄠˇ", 傍: "ㄅㄤˋ", 晚: "ㄨㄢˇ", 慢: "ㄇㄢˋ",
  山: "ㄕㄢ", 橘: "ㄐㄩˊ", 紅: "ㄏㄨㄥˊ", 色: "ㄙㄜˋ", 變: "ㄅㄧㄢˋ",
  遠: "ㄩㄢˇ", 裝: "ㄓㄨㄤ", 進: "ㄐㄧㄣˋ", 書: "ㄕㄨ", 包: "ㄅㄠ",
  吃: "ㄔ", 亮: "ㄌㄧㄤˋ", 漂: "ㄆㄧㄠˋ", 夜: "ㄧㄝˋ", 候: "ㄏㄡˋ",
  喝: "ㄏㄜ", 杯: "ㄅㄟ", 風: "ㄈㄥ", 景: "ㄐㄧㄥˇ", 貓: "ㄇㄠ",
  口: "ㄎㄡˇ", 們: "˙ㄇㄣ", 去: "ㄑㄩˋ", 頂: "ㄉㄧㄥˇ", 從: "ㄘㄨㄥˊ",
  東: "ㄉㄨㄥ", 方: "ㄈㄤ", 海: "ㄏㄞˇ", 邊: "ㄅㄧㄢ", 面: "ㄇㄧㄢˋ",
  金: "ㄐㄧㄣ", 黃: "ㄏㄨㄤˊ", 晶: "ㄐㄧㄥ", 丘: "ㄑㄧㄡ", 美: "ㄇㄟˇ",
  美: "ㄇㄟˇ", 麗: "ㄌㄧˋ", 能: "ㄋㄥˊ", 無: "ㄨˊ", 法: "ㄈㄚˇ",
  未: "ㄨㄟˋ", 完: "ㄨㄢˊ", 數: "ㄕㄨˋ", 標: "ㄅㄧㄠ", 誌: "ㄓˋ",
  不: "ㄅㄨˋ", 音: "ㄧㄣ", 聲: "ㄕㄥ", 星: "ㄒㄧㄥ", 度: "ㄉㄨˋ",
  感: "ㄍㄢˇ", 謝: "ㄒㄧㄝˋ", 表: "ㄅㄧㄠˇ", 臉: "ㄌㄧㄢˇ", 笑: "ㄒㄧㄠˋ",
  哭: "ㄎㄨ", 喜: "ㄒㄧˇ", 歡: "ㄏㄨㄢ", 愛: "ㄞˋ", 心: "ㄒㄧㄣ",
  難: "ㄋㄢˊ", 怕: "ㄆㄚˋ", 驚: "ㄐㄧㄥ", 訝: "ㄧㄚˋ", 很: "ㄏㄣˇ",
  讚: "ㄗㄢˋ", 嗎: "˙ㄇㄚ", 啊: "˙ㄚ", 呀: "˙ㄧㄚ", 只: "ㄓˇ",
  因: "ㄧㄣ", 為: "ㄨㄟˋ", 所: "ㄙㄨㄛˇ", 但: "ㄉㄢˋ", 如: "ㄖㄨˊ",
  果: "ㄍㄨㄛˇ", 給: "ㄍㄟˇ", 讓: "ㄖㄤˋ", 問: "ㄨㄣˋ", 別: "ㄅㄧㄝˊ",
  錯: "ㄘㄨㄛˋ", 並: "ㄅㄧㄥˋ", 且: "ㄑㄧㄝˇ", 都: "ㄉㄡ", 每: "ㄇㄟˇ",
  多: "ㄉㄨㄛ", 少: "ㄕㄠˇ", 高: "ㄍㄠ", 興: "ㄒㄧㄥˋ", 快: "ㄎㄨㄞˋ",
  樂: "ㄌㄜˋ", 站: "ㄓㄢˋ", 走: "ㄗㄡˇ", 跑: "ㄆㄠˇ", 飛: "ㄈㄟ",
  游: "ㄧㄡˊ", 水: "ㄕㄨㄟˇ", 火: "ㄏㄨㄛˇ", 雲: "ㄩㄣˊ", 雨: "ㄩˇ",
  彩: "ㄘㄞˇ", 虹: "ㄏㄨㄥˊ", 閃: "ㄕㄢˇ", 電: "ㄉㄧㄢˋ", 湖: "ㄏㄨˊ",
  泊: "ㄅㄛˊ", 農: "ㄋㄨㄥˊ", 舍: "ㄕㄜˋ", 燈: "ㄉㄥ", 塔: "ㄊㄚˇ",
  郵: "ㄧㄡˊ", 局: "ㄐㄩˊ", 醫: "ㄧ", 院: "ㄩㄢˋ", 消: "ㄒㄧㄠ",
  防: "ㄈㄤˊ", 員: "ㄩㄢˊ", 渡: "ㄉㄨˋ", 輪: "ㄌㄨㄣˊ", 救: "ㄐㄧㄡˋ",
  護: "ㄏㄨˋ", 車: "ㄔㄜ", 纜: "ㄌㄢˇ", 夫: "ㄈㄨ", 斑: "ㄅㄢ",
  線: "ㄒㄧㄢˋ", 池: "ㄔˊ", 塘: "ㄊㄤˊ", 洋: "ㄧㄤˊ",
};

const PHRASE_OVERRIDES = {
  意思: [
    { c: "意", z: "ㄧˋ" },
    { c: "思", z: "˙ㄙ" },
  ],
  什麼: [
    { c: "什", z: "ㄕㄜˊ" },
    { c: "麼", z: "˙ㄇㄜ" },
  ],
  重新: [
    { c: "重", z: "ㄔㄨㄥˊ" },
    { c: "新", z: "ㄒㄧㄣ" },
  ],
  家長: [
    { c: "家", z: "ㄐㄧㄚ" },
    { c: "長", z: "ㄓㄤˇ" },
  ],
  自行: [
    { c: "自", z: "ㄗˋ" },
    { c: "行", z: "ㄒㄧㄥˊ" },
  ],
  提供: [
    { c: "提", z: "ㄊㄧˊ" },
    { c: "供", z: "ㄍㄨㄥ" },
  ],
  樣子: [
    { c: "樣", z: "ㄧㄤˋ" },
    { c: "子", z: "˙ㄗ" },
  ],
  杯子: [
    { c: "杯", z: "ㄅㄟ" },
    { c: "子", z: "˙ㄗ" },
  ],
  時候: [
    { c: "時", z: "ㄕˊ" },
    { c: "候", z: "˙ㄏㄡ" },
  ],
  漂亮: [
    { c: "漂", z: "ㄆㄧㄠˋ" },
    { c: "亮", z: "˙ㄌㄧㄤ" },
  ],
  開心: [
    { c: "開", z: "ㄎㄞ" },
    { c: "心", z: "ㄒㄧㄣ" },
  ],
  難過: [
    { c: "難", z: "ㄋㄢˊ" },
    { c: "過", z: "ㄍㄨㄛˋ" },
  ],
  生氣: [
    { c: "生", z: "ㄕㄥ" },
    { c: "氣", z: "ㄑㄧˋ" },
  ],
  用得: [
    { c: "用", z: "ㄩㄥˋ" },
    { c: "得", z: "˙ㄉㄜ" },
  ],
  還沒: [
    { c: "還", z: "ㄏㄞˊ" },
    { c: "沒", z: "ㄇㄟˊ" },
  ],
  還是: [
    { c: "還", z: "ㄏㄞˊ" },
    { c: "是", z: "ㄕˋ" },
  ],
  一點點: [
    { c: "一", z: "ㄧ" },
    { c: "點", z: "ㄉㄧㄢˇ" },
    { c: "點", z: "ㄉㄧㄢˇ" },
  ],
};

const CJK_RE = /[\u4e00-\u9fff]/;

const GRAPHEME_SEGMENTER =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("zh-Hant", { granularity: "grapheme" })
    : null;

function nextGrapheme(str, index) {
  if (GRAPHEME_SEGMENTER) {
    for (const seg of GRAPHEME_SEGMENTER.segment(str.slice(index))) {
      return seg.segment;
    }
  }
  const cp = str.codePointAt(index);
  return cp == null ? "" : String.fromCodePoint(cp);
}

/**
 * 將任意中文短語轉為逐字 { c, z } 陣列（非國字 z 為空字串；完整保留 Emoji 與複合字元）
 */
export function textToChars(text) {
  const str = String(text ?? "");
  const result = [];
  let i = 0;
  while (i < str.length) {
    let matched = false;
    for (const [phrase, items] of Object.entries(PHRASE_OVERRIDES)) {
      if (str.startsWith(phrase, i)) {
        for (const item of items) {
          result.push({ c: item.c, z: item.z });
        }
        i += phrase.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const ch = nextGrapheme(str, i);
    if (!ch) break;
    if (ch.length === 1 && CJK_RE.test(ch)) {
      result.push({ c: ch, z: CHAR_ZHUYIN[ch] || "" });
    } else {
      result.push({ c: ch, z: "" });
    }
    i += ch.length;
  }
  return result;
}

/**
 * 取得共用右側注音渲染工具（window.AudreyZhuyin）
 */
function getSharedZhuyin() {
  const api = typeof globalThis !== "undefined" ? globalThis.AudreyZhuyin : null;
  if (!api || typeof api.buildZhuyinEl !== "function") {
    throw new Error("AudreyZhuyin shared module (js/zhuyin.js) is not loaded");
  }
  return api;
}

/**
 * 依據逐字 chars 陣列建立重用 .zy-* 右側直排注音的 DOM 節點
 * @param {Array<{c: string, z: string}>} chars
 * @param {{ className?: string, plainText?: string }} [options]
 * @returns {HTMLSpanElement}
 */
export function renderZhuyinFromChars(chars, options = {}) {
  const wrap = document.createElement("span");
  wrap.className = options.className ? `cp-zhuyin-line ${options.className}` : "cp-zhuyin-line";
  const items = Array.isArray(chars) ? chars : [];
  const plain = options.plainText ?? items.map((item) => item?.c || "").join("");
  if (plain) {
    wrap.dataset.plainText = plain;
    wrap.setAttribute("aria-label", plain);
  }

  appendItemsTo(wrap, items, 0);
  return wrap;
}

/**
 * 優先使用外部提供的逐字 chars，否則以內建字典轉為 .zy-* 右側注音 DOM
 * @param {string} text
 * @param {Array<{c: string, z: string}>|null} [chars]
 * @param {{ className?: string }} [options]
 * @returns {HTMLSpanElement}
 */
export function renderZhuyinText(text, chars = null, options = {}) {
  if (Array.isArray(chars) && chars.length > 0) {
    return renderZhuyinFromChars(chars, { ...options, plainText: String(text ?? "") });
  }
  const computed = textToChars(text);
  return renderZhuyinFromChars(computed, { ...options, plainText: String(text ?? "") });
}

/**
 * 將數個片段（純文字或 { text, chars } 物件）組合為單一注音容器
 */
export function renderZhuyinParts(parts, options = {}) {
  const wrap = document.createElement("span");
  wrap.className = options.className ? `cp-zhuyin-line ${options.className}` : "cp-zhuyin-line";
  let plain = "";
  let charIndex = 0;
  for (const part of parts) {
    if (part == null) continue;
    if (typeof part === "string") {
      plain += part;
      const items = textToChars(part);
      charIndex = appendItemsTo(wrap, items, charIndex);
    } else if (typeof part === "object") {
      const t = String(part.text ?? "");
      plain += t;
      const items = Array.isArray(part.chars) && part.chars.length > 0 ? part.chars : textToChars(t);
      charIndex = appendItemsTo(wrap, items, charIndex);
    }
  }
  if (plain) {
    wrap.dataset.plainText = plain;
    wrap.setAttribute("aria-label", plain);
  }
  return wrap;
}

function appendItemsTo(container, items, startIdx = 0) {
  const { appendZhuyinEl } = getSharedZhuyin();
  let idx = startIdx;
  for (const item of items) {
    if (!item || typeof item.c !== "string") continue;
    appendZhuyinEl(container, item, idx);
    idx += 1;
  }
  return idx;
}

// 向下相容別名（內部皆使用 buildZhuyinEl + .zy-* 右側注音）
export const renderRubyFromChars = renderZhuyinFromChars;
export const renderRubyText = renderZhuyinText;
export const renderRubyParts = renderZhuyinParts;

export function getCharZhuyinDict() {
  return { ...CHAR_ZHUYIN };
}
