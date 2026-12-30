// Audrey繪本學堂 — 數學題型視覺渲染器 (F1 / F3 / Issues #23 & #57)
// 支援既有 8 種題型 + 4 種十格魔法盒教具（pack-ten / ten-plus / make-ten / bridge-ten）
// 與 L3 / L4 大於 10 之「封箱 10 盒 + 散數」視覺升級；零麥克風請求、全回饋零「錯」字。

import {
  playMagicShiftSfx,
  playPopSfx,
  playSealBoxSfx,
  speakMathText,
} from "./speech.js";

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

/**
 * Builds a sealed "10" magic box card (locked from 1-by-1 counting by default).
 * Optionally supports a brief transparent peek overlay showing the 10 items inside.
 */
function createSealedTenBox(emoji, { boxIndex = 1, testId = "sealed-ten-box" } = {}) {
  const box = document.createElement("div");
  box.className = "math-sealed-box";
  box.dataset.testid = testId;
  box.dataset.boxIndex = String(boxIndex);
  box.setAttribute("aria-label", `封箱魔法盒 10（第 ${boxIndex} 盒）`);

  const lid = document.createElement("div");
  lid.className = "math-sealed-lid";

  const badge = document.createElement("span");
  badge.className = "math-sealed-badge";
  badge.textContent = "📦 魔法盒";

  const num = document.createElement("div");
  num.className = "math-sealed-num";
  num.textContent = "10";

  const preview = document.createElement("div");
  preview.className = "math-sealed-sub";
  preview.textContent = `${emoji} × 10`;

  lid.appendChild(badge);
  lid.appendChild(num);
  lid.appendChild(preview);

  // Peek layer (static non-tappable 2x5 dots shown briefly during "偷看盒子裡")
  const peekGrid = document.createElement("div");
  peekGrid.className = "math-sealed-peek-grid";
  peekGrid.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 10; i++) {
    const dot = document.createElement("span");
    dot.className = "math-peek-dot";
    dot.textContent = emoji;
    peekGrid.appendChild(dot);
  }

  box.appendChild(lid);
  box.appendChild(peekGrid);
  return box;
}

function createGroupedItemsContainer(grp, nextNumberFn, extraClass) {
  const emoji = grp.emoji || "⭐";
  const count = grp.count || 0;
  const isSealedTen = Boolean(grp.sealedTen === true && (grp.tenBoxes || 0) >= 1);

  if (isSealedTen) {
    return createSealedGroupContainer(grp, nextNumberFn, extraClass);
  }

  const groupWrap = document.createElement("div");
  groupWrap.className = "math-item-group" + (extraClass ? ` ${extraClass}` : "");
  // Non-sealed fallback (e.g. L1 <= 10 or legacy caller without sealedTen)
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

/**
 * L3 / L4 visual upgrade: renders count > 10 as sealed "10" box(es) + tappable ones,
 * with a toggleable "👀 打開盒子數數看" button to inspect the 10 items inside.
 */
function createSealedGroupContainer(grp, nextNumberFn, extraClass) {
  const emoji = grp.emoji || "⭐";
  const tenBoxes = grp.tenBoxes || Math.floor(grp.count / 10);
  const ones = typeof grp.ones === "number" ? grp.ones : grp.count % 10;
  let opened = false;

  const wrapper = document.createElement("div");
  wrapper.className = "math-sealed-group" + (extraClass ? ` ${extraClass}` : "");
  wrapper.dataset.sealedGroup = "true";
  wrapper.dataset.opened = "false";

  const visualRow = document.createElement("div");
  visualRow.className = "math-sealed-group-row";

  const boxesSlot = document.createElement("div");
  boxesSlot.className = "math-sealed-boxes-slot";

  const onesWrap = document.createElement("div");
  onesWrap.className = "math-ones-frame";
  if (ones > 0) {
    let onesCounter = 0;
    for (let i = 0; i < ones; i++) {
      onesWrap.appendChild(
        createTappableItem(emoji, () => {
          onesCounter += 1;
          return onesCounter;
        })
      );
    }
  }

  function renderBoxesSlot() {
    boxesSlot.innerHTML = "";
    wrapper.dataset.opened = opened ? "true" : "false";
    if (!opened) {
      for (let b = 0; b < tenBoxes; b++) {
        boxesSlot.appendChild(
          createSealedTenBox(emoji, {
            boxIndex: b + 1,
            testId: "l3l4-sealed-ten-box",
          })
        );
      }
    } else {
      let boxCounter = 0;
      for (let b = 0; b < tenBoxes; b++) {
        const frame = document.createElement("div");
        frame.className = "math-ten-frame is-opened-box";
        frame.dataset.testid = "l3l4-opened-ten-frame";
        frame.setAttribute("aria-label", `已打開的第 ${b + 1} 盒 10 顆`);
        for (let i = 0; i < 10; i++) {
          frame.appendChild(
            createTappableItem(emoji, () => {
              boxCounter += 1;
              return boxCounter;
            })
          );
        }
        boxesSlot.appendChild(frame);
      }
    }
  }

  renderBoxesSlot();
  visualRow.appendChild(boxesSlot);
  if (ones > 0) {
    visualRow.appendChild(onesWrap);
  }

  const toggleBtn = document.createElement("button");
  toggleBtn.type = "button";
  toggleBtn.className = "math-tool-btn math-open-box-btn";
  toggleBtn.dataset.testid = "open-ten-box-btn";
  toggleBtn.textContent = "👀 打開盒子數數看";
  toggleBtn.addEventListener("click", () => {
    opened = !opened;
    renderBoxesSlot();
    toggleBtn.textContent = opened ? "📦 蓋回 10 魔法盒" : "👀 打開盒子數數看";
    toggleBtn.classList.toggle("is-active", opened);
    playPopSfx(opened ? 4 : 1);
  });

  wrapper.appendChild(visualRow);
  wrapper.appendChild(toggleBtn);
  return wrapper;
}

function nudgeButton(btn) {
  if (!btn) return;
  btn.classList.remove("is-nudge");
  void btn.offsetWidth;
  btn.classList.add("is-nudge");
}

function createPlaceValueMergeCard(ones, target, { initialMerged = false, testId = "place-value-merge" } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "math-pv-merge" + (initialMerged ? " is-merged" : "");
  wrap.dataset.testid = testId;

  const tenCard = document.createElement("div");
  tenCard.className = "math-pv-card math-pv-ten";
  tenCard.innerHTML = `<span class="pv-digit-tens">1</span><span class="pv-digit-zero">0</span>`;

  const plus = document.createElement("span");
  plus.className = "math-pv-plus";
  plus.textContent = "+";

  const onesCard = document.createElement("div");
  onesCard.className = "math-pv-card math-pv-ones";
  onesCard.textContent = String(ones);

  const arrow = document.createElement("span");
  arrow.className = "math-pv-arrow";
  arrow.textContent = "➔";

  const resultCard = document.createElement("div");
  resultCard.className = "math-pv-card math-pv-result";
  resultCard.innerHTML = `<span class="pv-res-tens">1</span><span class="pv-res-ones">${ones}</span>`;
  resultCard.setAttribute("aria-label", `10 和 ${ones} 合體為 ${target}`);

  wrap.appendChild(tenCard);
  wrap.appendChild(plus);
  wrap.appendChild(onesCard);
  wrap.appendChild(arrow);
  wrap.appendChild(resultCard);
  return wrap;
}

/* ========================================================
   New Interactive Ten-Frame Manipulative A: pack-ten
   ======================================================== */
function renderPackTen(container, question, schedule, clearScheduled) {
  const pt = question.packTen || {};
  const emoji = pt.emoji || question.item?.emoji || "🍓";
  const unit = pt.unit || question.item?.unit || "顆";
  const itemName = pt.itemName || question.item?.name || "點心";
  const target = typeof pt.target === "number" ? pt.target : question.target || 15;
  const totalBoxes = pt.tenBoxes || question.tenBoxes || Math.floor(target / 10);
  const ones = typeof pt.ones === "number" ? pt.ones : question.ones ?? target % 10;
  const isTwenty = Boolean(pt.isTwenty || target === 20);

  let packedBoxes = 0; // how many boxes have been sealed (0..totalBoxes)
  let currentBoxFilled = 0; // 0..9 in currently open ten-frame
  let isAnimating = false;
  let isSolved = false;

  const root = document.createElement("div");
  root.className = "math-tf-manipulative math-pack-ten";
  root.dataset.testid = "manipulative-pack-ten";

  const banner = document.createElement("div");
  banner.className = "math-equation-banner math-tf-banner";
  banner.dataset.testid = "pack-ten-banner";
  banner.textContent = `待裝${itemName}：裝滿 10 ${unit}就能封成 1 盒！`;
  root.appendChild(banner);

  const stage = document.createElement("div");
  stage.className = "math-pack-stage";

  const sealedArea = document.createElement("div");
  sealedArea.className = "math-pack-sealed-area";

  const activeFrameWrap = document.createElement("div");
  activeFrameWrap.className = "math-pack-frame-wrap";

  const activeFrame = document.createElement("div");
  activeFrame.className = "math-tf-grid";
  activeFrame.dataset.testid = "pack-ten-grid";
  const cells = [];
  for (let i = 0; i < 10; i++) {
    const cell = document.createElement("div");
    cell.className = "math-tf-cell";
    cells.push(cell);
    activeFrame.appendChild(cell);
  }
  const frameCaption = document.createElement("div");
  frameCaption.className = "math-tf-caption";
  activeFrameWrap.appendChild(activeFrame);
  activeFrameWrap.appendChild(frameCaption);

  stage.appendChild(sealedArea);
  stage.appendChild(activeFrameWrap);
  root.appendChild(stage);

  // Merge card / 10+10=20 showcase slot
  const mergeSlot = document.createElement("div");
  mergeSlot.className = "math-pack-merge-slot hidden";
  mergeSlot.dataset.testid = "pack-ten-merge-slot";
  root.appendChild(mergeSlot);

  // Loose items tray (tappable 1-by-1 to drop into the ten-frame, >=48px each)
  const looseTray = document.createElement("div");
  looseTray.className = "math-loose-tray";
  looseTray.dataset.testid = "pack-ten-loose-tray";
  root.appendChild(looseTray);

  // Primary action bar
  const actionsBar = document.createElement("div");
  actionsBar.className = "math-tool-actions";
  const packBtn = document.createElement("button");
  packBtn.type = "button";
  packBtn.className = "math-magic-btn";
  packBtn.dataset.testid = "pack-ten-btn";
  packBtn.textContent = "📦 裝滿一盒 10！";
  actionsBar.appendChild(packBtn);
  root.appendChild(actionsBar);

  function remainingItemsCount() {
    return Math.max(0, target - packedBoxes * 10 - currentBoxFilled);
  }

  function isAllSealed() {
    return packedBoxes >= totalBoxes;
  }

  function refreshUI({ triggerMergeAnim = false } = {}) {
    // 1. Sealed boxes
    sealedArea.innerHTML = "";
    for (let b = 0; b < packedBoxes; b++) {
      if (b > 0) {
        const plus = document.createElement("span");
        plus.className = "math-operator-badge";
        plus.textContent = "+";
        sealedArea.appendChild(plus);
      }
      const box = createSealedTenBox(emoji, {
        boxIndex: b + 1,
        testId: "pack-ten-sealed-box",
      });
      box.classList.add("is-sealed-pop");
      sealedArea.appendChild(box);
    }

    // 2. Active open 10-frame (hide once all boxes sealed)
    if (isAllSealed()) {
      activeFrameWrap.classList.add("hidden");
    } else {
      activeFrameWrap.classList.remove("hidden");
      cells.forEach((cell, idx) => {
        const filled = idx < currentBoxFilled;
        cell.textContent = filled ? emoji : "";
        cell.className = "math-tf-cell" + (filled ? " is-filled" : " is-empty-slot");
      });
      frameCaption.textContent = `盒子裡：${currentBoxFilled} / 10 ${unit}`;
    }

    // 3. Loose tray
    const rem = remainingItemsCount();
    looseTray.innerHTML = "";
    if (rem === 0) {
      looseTray.classList.add("hidden");
    } else {
      looseTray.classList.remove("hidden");
      const trayLabel = document.createElement("div");
      trayLabel.className = "math-tray-label";
      trayLabel.textContent = isAllSealed()
        ? `盒外散數：${rem} ${unit}`
        : `待裝區（點物品也能放進盒子喔）：還有 ${rem} ${unit}`;
      looseTray.appendChild(trayLabel);

      const itemsRow = document.createElement("div");
      itemsRow.className = "math-loose-items-row";
      for (let i = 0; i < rem; i++) {
        if (isAllSealed()) {
          // Remaining ones outside sealed box (non-blocking display / tappable count)
          const chip = document.createElement("span");
          chip.className = "math-loose-one-chip";
          chip.textContent = emoji;
          itemsRow.appendChild(chip);
        } else {
          const itemBtn = document.createElement("button");
          itemBtn.type = "button";
          itemBtn.className = "math-pack-item-btn";
          itemBtn.textContent = emoji;
          itemBtn.setAttribute("aria-label", `放入一${unit}${itemName}到十格盒`);
          itemBtn.addEventListener("click", () => addOneItem());
          itemsRow.appendChild(itemBtn);
        }
      }
      looseTray.appendChild(itemsRow);
    }

    // 4. Banner, merge slot & action button
    if (isAllSealed()) {
      packBtn.disabled = true;
      packBtn.classList.add("is-done");
      if (isTwenty) {
        banner.textContent = "10 + 10 = 20";
        banner.classList.add("is-highlighted");
        packBtn.textContent = "✨ 兩盒 10 裝滿封箱囉！";
        mergeSlot.innerHTML = "";
        const twentyBadge = document.createElement("div");
        twentyBadge.className = "math-twenty-badge";
        twentyBadge.dataset.testid = "pack-ten-twenty-eq";
        twentyBadge.textContent = "📦 10 + 📦 10 = 20（兩盒十就是 20！）";
        mergeSlot.appendChild(twentyBadge);
        mergeSlot.classList.remove("hidden");
      } else {
        banner.textContent = `10 + ${ones} = ?`;
        banner.classList.add("is-highlighted");
        packBtn.textContent = "✨ 已封成 1 盒 10！";
        mergeSlot.innerHTML = "";
        const pvCard = createPlaceValueMergeCard(ones, target, {
          initialMerged: !triggerMergeAnim,
          testId: "pack-ten-place-value",
        });
        mergeSlot.appendChild(pvCard);
        mergeSlot.classList.remove("hidden");
        if (triggerMergeAnim) {
          schedule(() => {
            pvCard.classList.add("is-merged");
          }, 220);
        }
      }
    } else if (isTwenty && packedBoxes === 1) {
      banner.textContent = "已封好第 1 盒 10！再把剩下的裝滿第 2 盒吧！";
      packBtn.disabled = false;
      packBtn.textContent = "📦 再裝滿第二盒 10！";
    } else {
      packBtn.disabled = false;
      packBtn.textContent = "📦 裝滿一盒 10！";
    }
  }

  function completeCurrentBoxSeal({ speak = true } = {}) {
    if (isSolved || isAllSealed()) return;
    packedBoxes += 1;
    currentBoxFilled = 0;
    playSealBoxSfx();
    refreshUI({ triggerMergeAnim: isAllSealed() });
    if (speak && isAllSealed() && pt.actionSpeech) {
      speakMathText(pt.actionSpeech);
    } else if (speak && isTwenty && packedBoxes === 1) {
      speakMathText("啪！裝滿第一盒 10 囉！再把剩下的裝滿第二盒吧！");
    }
  }

  function addOneItem() {
    if (isSolved || isAnimating || isAllSealed()) return;
    currentBoxFilled += 1;
    playPopSfx(currentBoxFilled - 1);
    if (currentBoxFilled >= 10) {
      isAnimating = true;
      refreshUI();
      schedule(() => {
        if (isSolved || isAllSealed()) return;
        isAnimating = false;
        completeCurrentBoxSeal({ speak: true });
      }, 180);
    } else {
      refreshUI();
    }
  }

  packBtn.addEventListener("click", () => {
    if (isSolved || isAnimating || isAllSealed()) return;
    isAnimating = true;
    const needed = 10 - currentBoxFilled;
    for (let step = 1; step <= needed; step++) {
      schedule(() => {
        if (isSolved || isAllSealed()) return;
        currentBoxFilled += 1;
        playPopSfx(currentBoxFilled - 1);
        refreshUI();
        if (currentBoxFilled >= 10) {
          schedule(() => {
            if (isSolved || isAllSealed()) return;
            isAnimating = false;
            completeCurrentBoxSeal({ speak: true });
          }, 160);
        }
      }, step * 42);
    }
  });

  refreshUI();
  container.appendChild(root);

  function markSolved({ triggerMergeAnim = false } = {}) {
    isSolved = true;
    isAnimating = false;
    clearScheduled();
    if (!isAllSealed()) {
      packedBoxes = totalBoxes;
      currentBoxFilled = 0;
      refreshUI({ triggerMergeAnim });
    }
    banner.textContent = pt.mergedEquation || (isTwenty ? "10 + 10 = 20" : `10 + ${ones} = ${target}`);
    banner.classList.add("is-solved");
  }

  return {
    onCorrect() {
      markSolved({ triggerMergeAnim: true });
    },
    revealAnswer() {
      markSolved({ triggerMergeAnim: false });
    },
    onWrongAttempt() {
      if (!isSolved && !isAllSealed()) {
        nudgeButton(packBtn);
      }
    },
  };
}

/* ========================================================
   New Interactive Ten-Frame Manipulative B: ten-plus
   ======================================================== */
function renderTenPlus(container, question, schedule, clearScheduled) {
  const tp = question.tenPlus || {};
  const emoji = tp.emoji || question.item?.emoji || "🍎";
  const unit = tp.unit || question.item?.unit || "顆";
  const variant = tp.variant || question.variant || "ten-plus-n";
  const needsSwap = Boolean(tp.needsSwap ?? question.needsSwap);
  const tenBoxes = tp.tenBoxes || question.tenBoxes || 1;
  const ones = typeof tp.ones === "number" ? tp.ones : question.ones ?? 0;
  const boxLabel = tp.boxLabel || (tenBoxes === 2 ? "1 盒 + 1 盒 = 2 盒" : `1 盒 10 + ${ones} ${unit}`);

  let isSwapped = false;
  let isSwapping = false;
  let isPeeking = false;
  let isSolved = false;

  const root = document.createElement("div");
  root.className = "math-tf-manipulative math-ten-plus";
  root.dataset.testid = "manipulative-ten-plus";
  root.dataset.variant = variant;

  const banner = document.createElement("div");
  banner.className = "math-equation-banner math-tf-banner";
  banner.dataset.testid = "ten-plus-equation";
  banner.textContent = question.equation || `${question.left} + ${question.right} = ?`;
  root.appendChild(banner);

  const stage = document.createElement("div");
  stage.className = "math-ten-plus-stage";
  stage.dataset.swapped = "false";

  const sealedBoxes = [];

  function buildOnesPanel() {
    const onesBox = document.createElement("div");
    onesBox.className = "math-tp-ones-panel";
    onesBox.dataset.testid = "ten-plus-ones-panel";
    const numTag = document.createElement("div");
    numTag.className = "math-tp-ones-num";
    numTag.textContent = `${ones} ${unit}`;
    const row = document.createElement("div");
    row.className = "math-tp-ones-grid";
    for (let i = 0; i < ones; i++) {
      const chip = document.createElement("span");
      chip.className = "math-loose-one-chip";
      chip.textContent = emoji;
      row.appendChild(chip);
    }
    onesBox.appendChild(numTag);
    onesBox.appendChild(row);
    return onesBox;
  }

  function renderStage() {
    stage.innerHTML = "";
    sealedBoxes.length = 0;
    stage.dataset.swapped = isSwapped ? "true" : "false";

    if (tenBoxes === 2) {
      const b1 = createSealedTenBox(emoji, { boxIndex: 1, testId: "ten-plus-sealed-box" });
      const plus = document.createElement("span");
      plus.className = "math-operator-badge";
      plus.textContent = "+";
      const b2 = createSealedTenBox(emoji, { boxIndex: 2, testId: "ten-plus-sealed-box" });
      sealedBoxes.push(b1, b2);
      stage.appendChild(b1);
      stage.appendChild(plus);
      stage.appendChild(b2);
    } else {
      const b1 = createSealedTenBox(emoji, { boxIndex: 1, testId: "ten-plus-sealed-box" });
      sealedBoxes.push(b1);
      const plus = document.createElement("span");
      plus.className = "math-operator-badge";
      plus.textContent = "+";
      const onesPanel = buildOnesPanel();

      if (needsSwap && !isSwapped) {
        stage.appendChild(onesPanel);
        stage.appendChild(plus);
        stage.appendChild(b1);
      } else {
        stage.appendChild(b1);
        stage.appendChild(plus);
        stage.appendChild(onesPanel);
      }
    }
  }

  renderStage();
  root.appendChild(stage);

  // Label badge (for 10+10 shows "1 盒 + 1 盒 = 2 盒", for others shows "1 盒 10 + n 顆")
  const labelBadge = document.createElement("div");
  labelBadge.className = "math-tp-label-badge" + (tenBoxes === 2 ? " is-twenty" : "");
  labelBadge.dataset.testid = "ten-plus-box-label";
  labelBadge.textContent = tenBoxes === 2 ? `✨ ${boxLabel}` : `💡 ${boxLabel}`;
  root.appendChild(labelBadge);

  // Place-value merge showcase (shown after swap or for 10+n)
  const mergeSlot = document.createElement("div");
  mergeSlot.className = "math-tp-merge-slot" + (needsSwap || tenBoxes === 2 ? " hidden" : "");
  mergeSlot.dataset.testid = "ten-plus-merge-slot";
  if (!needsSwap && tenBoxes === 1) {
    const pv = createPlaceValueMergeCard(ones, question.answer, {
      initialMerged: false,
      testId: "ten-plus-place-value",
    });
    mergeSlot.appendChild(pv);
  }
  root.appendChild(mergeSlot);

  // Action buttons row
  const actionsBar = document.createElement("div");
  actionsBar.className = "math-tool-actions";

  const peekBtn = document.createElement("button");
  peekBtn.type = "button";
  peekBtn.className = "math-tool-btn";
  peekBtn.dataset.testid = "ten-plus-peek-btn";
  peekBtn.textContent = "👀 偷看盒子裡";
  peekBtn.addEventListener("click", () => {
    if (isPeeking) return;
    isPeeking = true;
    peekBtn.classList.add("is-active");
    peekBtn.textContent = "👀 裡面真的有 10 顆！";
    sealedBoxes.forEach((b) => b.classList.add("is-peeking"));
    playPopSfx(3);
    if (tp.peekSpeech) speakMathText(tp.peekSpeech);

    schedule(() => {
      sealedBoxes.forEach((b) => b.classList.remove("is-peeking"));
      peekBtn.classList.remove("is-active");
      peekBtn.textContent = "👀 偷看盒子裡";
      isPeeking = false;
    }, 2200);
  });
  actionsBar.appendChild(peekBtn);

  let swapBtn = null;
  if (needsSwap) {
    swapBtn = document.createElement("button");
    swapBtn.type = "button";
    swapBtn.className = "math-magic-btn";
    swapBtn.dataset.testid = "ten-plus-swap-btn";
    swapBtn.textContent = "🔄 交換小魔法";
    swapBtn.addEventListener("click", () => {
      if (isSwapping) return;
      if (isSwapped) {
        // Already swapped: gently replay sparkle highlight without breaking state
        stage.classList.remove("is-swap-glow");
        void stage.offsetWidth;
        stage.classList.add("is-swap-glow");
        playMagicShiftSfx();
        return;
      }
      isSwapping = true;
      stage.classList.add("is-swapping");
      playMagicShiftSfx();
      if (tp.swapSpeech) speakMathText(tp.swapSpeech);

      schedule(() => {
        if (isSolved) return;
        isSwapped = true;
        renderStage();
        stage.classList.remove("is-swapping");
        stage.classList.add("is-swap-glow");
        banner.textContent = tp.swappedEquation || `10 + ${ones} = ?`;
        banner.classList.add("is-highlighted");
        swapBtn.classList.add("is-done");
        swapBtn.textContent = `✨ 已交換成 10 + ${ones}！`;

        mergeSlot.innerHTML = "";
        const pv = createPlaceValueMergeCard(ones, question.answer, {
          initialMerged: false,
          testId: "ten-plus-place-value",
        });
        mergeSlot.appendChild(pv);
        mergeSlot.classList.remove("hidden");
        schedule(() => {
          if (isSolved) return;
          pv.classList.add("is-merged");
          isSwapping = false;
        }, 200);
      }, 280);
    });
    actionsBar.appendChild(swapBtn);
  }

  root.appendChild(actionsBar);
  container.appendChild(root);

  function markSolved(ansVal) {
    isSolved = true;
    isSwapping = false;
    isPeeking = false;
    clearScheduled();
    stage.classList.remove("is-swapping");
    sealedBoxes.forEach((b) => b.classList.remove("is-peeking"));
    peekBtn.classList.remove("is-active");
    peekBtn.textContent = "👀 偷看盒子裡";
    const baseEq = isSwapped && tp.swappedEquation ? tp.swappedEquation : question.equation || "";
    banner.textContent = baseEq.includes("?") ? baseEq.replace("?", String(ansVal)) : `${baseEq} ${ansVal}`;
    banner.classList.add("is-solved");
    const pv = mergeSlot.querySelector(".math-pv-merge");
    if (pv) pv.classList.add("is-merged");
  }

  return {
    onCorrect() {
      markSolved(question.answer);
    },
    revealAnswer(displayValue) {
      markSolved(displayValue);
    },
    onWrongAttempt() {
      nudgeButton(swapBtn && !isSwapped ? swapBtn : peekBtn);
    },
  };
}

/* ========================================================
   New Interactive Ten-Frame Manipulative C: make-ten
   ======================================================== */
function renderMakeTen(container, question, schedule) {
  const mt = question.makeTen || {};
  const emoji = mt.emoji || question.item?.emoji || "🍓";
  const unit = mt.unit || question.item?.unit || "顆";
  const filledCount = typeof mt.filledCount === "number" ? mt.filledCount : question.filledCount || 5;
  const emptyCount = typeof mt.emptyCount === "number" ? mt.emptyCount : question.emptyCount || 10 - filledCount;

  let completed = false;

  const root = document.createElement("div");
  root.className = "math-tf-manipulative math-make-ten";
  root.dataset.testid = "manipulative-make-ten";

  const banner = document.createElement("div");
  banner.className = "math-equation-banner math-tf-banner";
  banner.dataset.testid = "make-ten-equation";
  banner.textContent = question.equation || `${filledCount} + ? = 10`;
  root.appendChild(banner);

  const frameBox = document.createElement("div");
  frameBox.className = "math-make-ten-box";
  frameBox.dataset.testid = "make-ten-frame";

  const grid = document.createElement("div");
  grid.className = "math-tf-grid";
  const cells = [];
  for (let i = 0; i < 10; i++) {
    const cell = document.createElement("div");
    const isFilled = i < filledCount;
    cell.className = "math-tf-cell " + (isFilled ? "is-filled" : "is-glow-empty");
    cell.textContent = isFilled ? emoji : "";
    if (!isFilled) {
      cell.setAttribute("aria-label", "等待補滿的發光空格");
    }
    cells.push(cell);
    grid.appendChild(cell);
  }

  const sealOverlay = document.createElement("div");
  sealOverlay.className = "math-make-ten-seal hidden";
  sealOverlay.dataset.testid = "make-ten-sealed-overlay";
  sealOverlay.innerHTML = `<span class="seal-tag">啪！裝滿封箱</span><span class="seal-ten">10</span>`;

  frameBox.appendChild(grid);
  frameBox.appendChild(sealOverlay);
  root.appendChild(frameBox);

  const helperNote = document.createElement("div");
  helperNote.className = "math-tf-caption";
  helperNote.textContent = `已經有 ${filledCount} ${unit}，看看發光的空格再放幾${unit}就滿 10 囉！`;
  root.appendChild(helperNote);

  container.appendChild(root);

  function playCompleteSealAnimation({ playSound = true } = {}) {
    if (completed) return;
    completed = true;
    banner.textContent = mt.completeEquation || `${filledCount} + ${emptyCount} = 10`;
    banner.classList.add("is-solved");

    const emptyCells = cells.slice(filledCount);
    emptyCells.forEach((cell, idx) => {
      schedule(() => {
        cell.classList.remove("is-glow-empty");
        cell.classList.add("is-filled", "is-auto-filled");
        cell.textContent = emoji;
      }, idx * 65);
    });

    schedule(() => {
      frameBox.classList.add("is-sealed-ten");
      sealOverlay.classList.remove("hidden");
      helperNote.textContent = `✨ ${filledCount} 和 ${emptyCount} 是十的好朋友，裝滿一盒變 10！`;
      if (playSound) playSealBoxSfx();
    }, emptyCells.length * 65 + 140);
  }

  return {
    onCorrect() {
      playCompleteSealAnimation({ playSound: true });
    },
    revealAnswer(displayValue, opts) {
      if (opts && opts.isCorrect) {
        playCompleteSealAnimation({ playSound: false });
      } else {
        banner.textContent = mt.completeEquation || `${filledCount} + ${displayValue} = 10`;
        banner.classList.add("is-solved");
        playCompleteSealAnimation({ playSound: false });
      }
    },
    onWrongAttempt() {
      frameBox.classList.remove("is-nudge");
      void frameBox.offsetWidth;
      frameBox.classList.add("is-nudge");
    },
  };
}

/* ========================================================
   New Interactive Ten-Frame Manipulative D: bridge-ten
   ======================================================== */
function renderBridgeTen(container, question, schedule, clearScheduled) {
  const bt = question.bridgeTen || {};
  const emoji = bt.emoji || question.item?.emoji || "🍊";
  const unit = bt.unit || question.item?.unit || "顆";
  const leftCount = typeof bt.leftCount === "number" ? bt.leftCount : question.leftCount || 8;
  const rightCount = typeof bt.rightCount === "number" ? bt.rightCount : question.rightCount || 5;
  const needToTen = typeof bt.needToTen === "number" ? bt.needToTen : question.needToTen || 10 - leftCount;
  const remainder = typeof bt.remainder === "number" ? bt.remainder : question.remainder || rightCount - needToTen;
  const originalEq = bt.originalEquation || question.equation || `${leftCount} + ${rightCount} = ?`;
  const bridgedEq = bt.bridgedEquation || `${leftCount} + ${rightCount} ➔ 10 + ${remainder} = ?`;

  let movedCount = 0; // 0..needToTen
  let isAnimating = false;
  let isSealed = false;
  let isSolved = false;

  const root = document.createElement("div");
  root.className = "math-tf-manipulative math-bridge-ten";
  root.dataset.testid = "manipulative-bridge-ten";

  const banner = document.createElement("div");
  banner.className = "math-equation-banner math-tf-banner";
  banner.dataset.testid = "bridge-ten-equation";
  banner.textContent = originalEq;
  root.appendChild(banner);

  const stage = document.createElement("div");
  stage.className = "math-bridge-stage";

  // Left ten-frame box
  const leftPanel = document.createElement("div");
  leftPanel.className = "math-bridge-panel math-bridge-left";
  const leftLabel = document.createElement("div");
  leftLabel.className = "math-bridge-label";
  const leftSlot = document.createElement("div");
  leftSlot.className = "math-bridge-left-slot";
  leftPanel.appendChild(leftLabel);
  leftPanel.appendChild(leftSlot);

  const plus = document.createElement("span");
  plus.className = "math-operator-badge";
  plus.textContent = "+";

  // Right items panel
  const rightPanel = document.createElement("div");
  rightPanel.className = "math-bridge-panel math-bridge-right";
  const rightLabel = document.createElement("div");
  rightLabel.className = "math-bridge-label";
  const rightItemsWrap = document.createElement("div");
  rightItemsWrap.className = "math-bridge-right-items";
  rightItemsWrap.dataset.testid = "bridge-ten-right-items";
  rightPanel.appendChild(rightLabel);
  rightPanel.appendChild(rightItemsWrap);

  stage.appendChild(leftPanel);
  stage.appendChild(plus);
  stage.appendChild(rightPanel);
  root.appendChild(stage);

  // Action button
  const actionsBar = document.createElement("div");
  actionsBar.className = "math-tool-actions";
  const bridgeBtn = document.createElement("button");
  bridgeBtn.type = "button";
  bridgeBtn.className = "math-magic-btn";
  bridgeBtn.dataset.testid = "bridge-ten-btn";
  bridgeBtn.textContent = "✨ 搬過去湊滿 10！";
  actionsBar.appendChild(bridgeBtn);
  root.appendChild(actionsBar);

  function refreshBridgeUI() {
    const curLeft = leftCount + movedCount;
    const curRight = rightCount - movedCount;

    // Left slot
    leftSlot.innerHTML = "";
    if (isSealed) {
      leftLabel.textContent = "左盒：封箱 10 ✨";
      const box = createSealedTenBox(emoji, { boxIndex: 1, testId: "bridge-ten-sealed-box" });
      box.classList.add("is-sealed-pop");
      leftSlot.appendChild(box);
    } else {
      leftLabel.textContent = `左盒：${curLeft} / 10 ${unit}（缺 ${10 - curLeft} 格）`;
      const grid = document.createElement("div");
      grid.className = "math-tf-grid";
      for (let i = 0; i < 10; i++) {
        const cell = document.createElement("div");
        if (i < leftCount) {
          cell.className = "math-tf-cell is-filled";
          cell.textContent = emoji;
        } else if (i < curLeft) {
          cell.className = "math-tf-cell is-filled is-moved-in";
          cell.textContent = emoji;
        } else {
          cell.className = "math-tf-cell is-glow-empty";
        }
        grid.appendChild(cell);
      }
      leftSlot.appendChild(grid);
    }

    // Right slot
    rightLabel.textContent = isSealed
      ? `右邊剩下：${curRight} ${unit}`
      : `右邊：${curRight} ${unit}（點我搬去湊 10）`;
    rightItemsWrap.innerHTML = "";
    for (let i = 0; i < curRight; i++) {
      if (isSealed) {
        const chip = document.createElement("span");
        chip.className = "math-loose-one-chip is-remainder";
        chip.textContent = emoji;
        rightItemsWrap.appendChild(chip);
      } else {
        const itemBtn = document.createElement("button");
        itemBtn.type = "button";
        itemBtn.className = "math-bridge-item-btn";
        itemBtn.textContent = emoji;
        itemBtn.setAttribute("aria-label", "搬一顆到左邊十格盒");
        itemBtn.addEventListener("click", () => moveOneItem());
        rightItemsWrap.appendChild(itemBtn);
      }
    }

    // Banner & button
    if (isSealed) {
      banner.textContent = bridgedEq;
      banner.classList.add("is-bridged");
      bridgeBtn.disabled = true;
      bridgeBtn.classList.add("is-done");
      bridgeBtn.textContent = `✅ 已搬 ${needToTen} ${unit}湊成 10 + ${remainder}！`;
    } else {
      bridgeBtn.disabled = false;
      bridgeBtn.textContent = "✨ 搬過去湊滿 10！";
    }
  }

  function finishBridgeSeal({ speak = true } = {}) {
    if (isSolved || isSealed) return;
    movedCount = needToTen;
    isSealed = true;
    playSealBoxSfx();
    refreshBridgeUI();
    if (speak && bt.bridgeSpeech) {
      speakMathText(bt.bridgeSpeech);
    }
  }

  function moveOneItem() {
    if (isSolved || isAnimating || isSealed || movedCount >= needToTen) return;
    movedCount += 1;
    playMagicShiftSfx();
    if (movedCount >= needToTen) {
      isAnimating = true;
      refreshBridgeUI();
      schedule(() => {
        if (isSolved || isSealed) return;
        isAnimating = false;
        finishBridgeSeal({ speak: true });
      }, 200);
    } else {
      refreshBridgeUI();
    }
  }

  bridgeBtn.addEventListener("click", () => {
    if (isSolved || isAnimating || isSealed) return;
    isAnimating = true;
    const stepsLeft = needToTen - movedCount;
    for (let s = 1; s <= stepsLeft; s++) {
      schedule(() => {
        if (isSolved || isSealed) return;
        movedCount += 1;
        playMagicShiftSfx();
        refreshBridgeUI();
        if (movedCount >= needToTen) {
          schedule(() => {
            if (isSolved || isSealed) return;
            isAnimating = false;
            finishBridgeSeal({ speak: true });
          }, 180);
        }
      }, s * 130);
    }
  });

  refreshBridgeUI();
  container.appendChild(root);

  function markSolved(ansVal) {
    isSolved = true;
    isAnimating = false;
    clearScheduled();
    if (!isSealed) {
      movedCount = needToTen;
      isSealed = true;
      refreshBridgeUI();
    }
    banner.textContent = bridgedEq.includes("?")
      ? bridgedEq.replace("?", String(ansVal))
      : `${bridgedEq} ${ansVal}`;
    banner.classList.add("is-solved");
  }

  return {
    onCorrect() {
      markSolved(question.answer);
    },
    revealAnswer(displayValue) {
      markSolved(displayValue);
    },
    onWrongAttempt() {
      if (!isSealed) {
        nudgeButton(bridgeBtn);
      }
    },
  };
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
 * Returns VisualController: { revealAnswer, onCorrect?, onWrongAttempt?, destroy }.
 */
export function renderQuestionVisuals(container, question) {
  container.innerHTML = "";
  const mysterySlots = [];
  const timers = new Set();
  let destroyed = false;

  function schedule(fn, ms) {
    if (destroyed) return null;
    const id = setTimeout(() => {
      timers.delete(id);
      if (!destroyed) fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function clearScheduled() {
    timers.forEach((id) => clearTimeout(id));
    timers.clear();
  }

  function destroy() {
    destroyed = true;
    clearScheduled();
  }

  // New Ten-Frame Manipulatives (F3 / Issue #57)
  if (question.type === "pack-ten") {
    const api = renderPackTen(container, question, schedule, clearScheduled);
    return { ...api, destroy };
  }
  if (question.type === "ten-plus") {
    const api = renderTenPlus(container, question, schedule, clearScheduled);
    return { ...api, destroy };
  }
  if (question.type === "make-ten") {
    const api = renderMakeTen(container, question, schedule);
    return { ...api, destroy };
  }
  if (question.type === "bridge-ten") {
    const api = renderBridgeTen(container, question, schedule, clearScheduled);
    return { ...api, destroy };
  }

  if (question.equation && (question.type === "add" || question.type === "subtract")) {
    const eqPill = document.createElement("div");
    eqPill.className = "math-equation-banner";
    eqPill.textContent = question.equation;
    container.appendChild(eqPill);
  }

  // 1) count & add (with L3 / L4 sealed ten-frame support)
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
      row.appendChild(createGroupedItemsContainer(grp, nextNum));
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
        createGroupedItemsContainer(
          { emoji: question.totalEmoji || "🍎", count: remaining, sealedTen: false },
          nextNum,
          "math-remaining-group"
        )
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

  // 3) compare (with L3 sealed ten-frame support)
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
        grp,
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

  // 7) choice (clock, L4 sealed ten-frame contextual add, or visualItems)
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
    } else if (question.sealedTenFrame && Array.isArray(question.groups) && question.groups.length) {
      if (question.equation) {
        const eqPill = document.createElement("div");
        eqPill.className = "math-equation-banner";
        eqPill.textContent = question.equation;
        container.appendChild(eqPill);
      }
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
        row.appendChild(createGroupedItemsContainer(grp, nextNum));
      });
      wrap.appendChild(row);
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
    destroy,
  };
}
