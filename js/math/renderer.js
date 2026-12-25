// Audrey繪本學堂 — 數學題型視覺渲染器 (F1 / Issue #23)
// 完整支援 8 種題型：count / add / subtract / compare / pattern / choice / missing / number-order

import { playPopSfx } from "./speech.js";

function createTappableItem(emoji, onTap) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "math-count-item";
  btn.textContent = emoji;
  btn.setAttribute("aria-label", "點數物品");
  btn.addEventListener("click", () => {
    if (btn.classList.contains("counted")) return;
    const num = onTap();
    btn.classList.add("counted");
    const tag = document.createElement("span");
    tag.className = "math-count-tag";
    tag.textContent = String(num);
    btn.appendChild(tag);
    playPopSfx(num - 1);
  });
  return btn;
}

function createGroupedItemsContainer(emoji, count, nextNumberFn, extraClass) {
  const groupWrap = document.createElement("div");
  groupWrap.className = "math-item-group" + (extraClass ? ` ${extraClass}` : "");
  // For counts > 10, visually split into ten-frame (10) + ones remainder for intuitive 11~20 number sense
  if (count > 10) {
    const tenFrame = document.createElement("div");
    tenFrame.className = "math-ten-frame";
    tenFrame.setAttribute("aria-label", "10 個一組");
    for (let i = 0; i < 10; i++) {
      tenFrame.appendChild(createTappableItem(emoji, nextNumberFn));
    }
    const onesFrame = document.createElement("div");
    onesFrame.className = "math-ones-frame";
    for (let i = 10; i < count; i++) {
      onesFrame.appendChild(createTappableItem(emoji, nextNumberFn));
    }
    groupWrap.appendChild(tenFrame);
    groupWrap.appendChild(onesFrame);
  } else {
    for (let i = 0; i < count; i++) {
      groupWrap.appendChild(createTappableItem(emoji, nextNumberFn));
    }
  }
  return groupWrap;
}

function createClockSvg(hour, minute) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 180 180");
  svg.setAttribute("class", "math-clock-svg");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", minute === 0 ? `${hour} 點整的時鐘` : `${hour} 點半的時鐘`);

  // Outer face
  const face = document.createElementNS(ns, "circle");
  face.setAttribute("cx", "90");
  face.setAttribute("cy", "90");
  face.setAttribute("r", "82");
  face.setAttribute("fill", "#fffdf7");
  face.setAttribute("stroke", "#ff9f5a");
  face.setAttribute("stroke-width", "8");
  svg.appendChild(face);

  // Hour marks & numbers 1..12
  for (let h = 1; h <= 12; h++) {
    const angleDeg = h * 30 - 90;
    const rad = (angleDeg * Math.PI) / 180;
    const numX = 90 + Math.cos(rad) * 60;
    const numY = 90 + Math.sin(rad) * 60 + 5;

    const text = document.createElementNS(ns, "text");
    text.setAttribute("x", String(numX.toFixed(1)));
    text.setAttribute("y", String(numY.toFixed(1)));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("font-size", h % 3 === 0 ? "18" : "14");
    text.setAttribute("font-weight", h % 3 === 0 ? "900" : "700");
    text.setAttribute("fill", "#3e2b24");
    text.textContent = String(h);
    svg.appendChild(text);
  }

  // Minute hand (long, blue)
  const minAngle = minute * 6 - 90;
  const minRad = (minAngle * Math.PI) / 180;
  const minLine = document.createElementNS(ns, "line");
  minLine.setAttribute("x1", "90");
  minLine.setAttribute("y1", "90");
  minLine.setAttribute("x2", String((90 + Math.cos(minRad) * 52).toFixed(1)));
  minLine.setAttribute("y2", String((90 + Math.sin(minRad) * 52).toFixed(1)));
  minLine.setAttribute("stroke", "#4393e0");
  minLine.setAttribute("stroke-width", "6");
  minLine.setAttribute("stroke-linecap", "round");
  svg.appendChild(minLine);

  // Hour hand (short, coral/orange)
  const hourAngle = ((hour % 12) + minute / 60) * 30 - 90;
  const hourRad = (hourAngle * Math.PI) / 180;
  const hourLine = document.createElementNS(ns, "line");
  hourLine.setAttribute("x1", "90");
  hourLine.setAttribute("y1", "90");
  hourLine.setAttribute("x2", String((90 + Math.cos(hourRad) * 36).toFixed(1)));
  hourLine.setAttribute("y2", String((90 + Math.sin(hourRad) * 36).toFixed(1)));
  hourLine.setAttribute("stroke", "#e05c3a");
  hourLine.setAttribute("stroke-width", "8");
  hourLine.setAttribute("stroke-linecap", "round");
  svg.appendChild(hourLine);

  // Center pin
  const center = document.createElementNS(ns, "circle");
  center.setAttribute("cx", "90");
  center.setAttribute("cy", "90");
  center.setAttribute("r", "6");
  center.setAttribute("fill", "#3e2b24");
  svg.appendChild(center);

  return svg;
}

/**
 * Renders the visual body of any math question inside `container`.
 * Returns an object with optional `revealAnswer(answerText)` helper for missing/pattern slots.
 */
export function renderQuestionVisuals(container, question) {
  container.innerHTML = "";
  const mysterySlots = [];

  if (question.equation && (question.type === "add" || question.type === "subtract")) {
    const eqPill = document.createElement("div");
    eqPill.className = "math-equation-banner";
    eqPill.textContent = question.equation;
    container.appendChild(eqPill);
  }

  // 1) count & add
  if ((question.type === "count" || question.type === "add") && Array.isArray(question.groups)) {
    const row = document.createElement("div");
    row.className = "math-groups-row";
    let runningCount = 0;
    const nextNum = () => ++runningCount;

    question.groups.forEach((grp, idx) => {
      if (idx > 0) {
        const plus = document.createElement("span");
        plus.className = "math-operator-badge";
        plus.textContent = "+";
        row.appendChild(plus);
      }
      row.appendChild(createGroupedItemsContainer(grp.emoji, grp.count, nextNum));
    });
    container.appendChild(row);
  }

  // 2) subtract
  if (question.type === "subtract" && question.totalCount) {
    const row = document.createElement("div");
    row.className = "math-subtract-row";
    const remaining = Math.max(0, question.totalCount - (question.takeAwayCount || 0));
    let runningCount = 0;
    const nextNum = () => ++runningCount;

    if (remaining > 0) {
      row.appendChild(
        createGroupedItemsContainer(question.totalEmoji || "🍎", remaining, nextNum, "math-remaining-group")
      );
    }

    const takenWrap = document.createElement("div");
    takenWrap.className = "math-taken-group";
    takenWrap.setAttribute("aria-label", `拿走 ${question.takeAwayCount} 個`);
    for (let j = 0; j < (question.takeAwayCount || 0); j++) {
      const crossed = document.createElement("div");
      crossed.className = "math-count-item taken-away";
      crossed.textContent = question.totalEmoji || "🍎";
      crossed.title = "已經拿走囉";
      takenWrap.appendChild(crossed);
    }
    row.appendChild(takenWrap);
    container.appendChild(row);
  }

  // 3) compare
  if (question.type === "compare" && Array.isArray(question.compareGroups)) {
    const wrap = document.createElement("div");
    wrap.className = "math-compare-wrap";
    question.compareGroups.forEach((grp) => {
      const tray = document.createElement("div");
      tray.className = "math-compare-tray";

      const label = document.createElement("div");
      label.className = "math-compare-label";
      label.textContent = grp.label || "";
      tray.appendChild(label);

      let trayCount = 0;
      const itemsBox = createGroupedItemsContainer(
        grp.emoji || "⭐",
        grp.count,
        () => ++trayCount,
        "math-compare-items"
      );
      tray.appendChild(itemsBox);
      wrap.appendChild(tray);
    });
    container.appendChild(wrap);
  }

  // 4) pattern
  if (question.type === "pattern" && Array.isArray(question.sequence)) {
    const wrap = document.createElement("div");
    wrap.className = "math-sequence-wrap";
    if (question.patternRule) {
      const tag = document.createElement("div");
      tag.className = "math-rule-pill";
      tag.textContent = `規律提示：${question.patternRule}`;
      container.appendChild(tag);
    }
    question.sequence.forEach((sym) => {
      const tile = document.createElement("div");
      tile.className = "math-seq-tile" + (sym === "?" ? " is-mystery" : "");
      tile.textContent = String(sym);
      if (sym === "?") mysterySlots.push(tile);
      wrap.appendChild(tile);
    });
    container.appendChild(wrap);
  }

  // 5) missing (sequence or missing-operand equation)
  if (question.type === "missing" && Array.isArray(question.sequence)) {
    const wrap = document.createElement("div");
    wrap.className = "math-sequence-wrap math-missing-wrap";
    question.sequence.forEach((token) => {
      const isOp = token === "+" || token === "−" || token === "-" || token === "=";
      const isMystery = token === "?";
      const tile = document.createElement("div");
      tile.className =
        "math-seq-tile" +
        (isMystery ? " is-mystery" : "") +
        (isOp ? " is-operator" : " is-number");
      tile.textContent = String(token);
      if (isMystery) mysterySlots.push(tile);
      wrap.appendChild(tile);
    });
    container.appendChild(wrap);
  }

  // 6) number-order
  if (question.type === "number-order" && Array.isArray(question.numbers)) {
    const wrap = document.createElement("div");
    wrap.className = "math-order-wrap";

    const dirHint = document.createElement("div");
    dirHint.className = "math-rule-pill";
    dirHint.textContent =
      question.direction === "desc" ? "⬇️ 請從大排到小" : "⬆️ 請從小排到大";
    wrap.appendChild(dirHint);

    const cards = document.createElement("div");
    cards.className = "math-order-cards";
    question.numbers.forEach((num) => {
      const card = document.createElement("div");
      card.className = "math-order-card";
      card.textContent = String(num);
      cards.appendChild(card);
    });
    wrap.appendChild(cards);
    container.appendChild(wrap);
  }

  // 7) choice (clock or contextual visualItems)
  if (question.type === "choice") {
    const wrap = document.createElement("div");
    wrap.className = "math-choice-wrap";
    if (question.clock && typeof question.clock.hour === "number") {
      wrap.appendChild(createClockSvg(question.clock.hour, question.clock.minute || 0));
      const legend = document.createElement("div");
      legend.className = "math-clock-legend";
      legend.innerHTML =
        '<span class="legend-short">🟠 短針看幾點</span><span class="legend-long">🔵 長針指 12 是整點・指 6 是點半</span>';
      wrap.appendChild(legend);
    } else if (Array.isArray(question.visualItems) && question.visualItems.length) {
      question.visualItems.forEach((sym, idx) => {
        const tile = document.createElement("div");
        tile.className = idx === 0 ? "math-choice-emoji" : "math-equation-banner";
        tile.textContent = String(sym);
        wrap.appendChild(tile);
      });
    }
    container.appendChild(wrap);
  }

  return {
    revealAnswer(displayValue) {
      mysterySlots.forEach((slot) => {
        slot.textContent = String(displayValue);
        slot.classList.remove("is-mystery");
        slot.classList.add("is-revealed");
      });
    },
  };
}
