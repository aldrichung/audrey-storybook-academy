// 看圖說故事（階梯 1～4）主模組 — PRD F3 / Issue #27
// 透過 window.registerMode({ id: "narrative", ... }) 正式註冊，100% 離線可玩

import {
  BLOCK_ROLES,
  STEP_DOWN_THRESHOLD,
  STEP_META,
  advanceNarrativeStep,
  composeNarrativeSentence,
  evaluateStep3Order,
  evaluateStep4Fill,
  getNarrativeRecord,
  recordNarrativePass,
  resolveSceneAsset,
  stepDownNarrative,
} from "./store.js";
import { playChime, speakText, stopSpeaking } from "./speech.js";

const CSS_LINK_ID = "narrative-module-css";
const CSS_HREF = "js/narrative/narrative.css?v=20261225-2";

function ensureStylesheet() {
  if (typeof document === "undefined") return;
  if (document.getElementById(CSS_LINK_ID)) return;
  const link = document.createElement("link");
  link.id = CSS_LINK_ID;
  link.rel = "stylesheet";
  link.href = CSS_HREF;
  document.head.appendChild(link);
}

function createSafeSceneImage(src, alt) {
  const wrap = document.createElement("div");
  wrap.style.width = "100%";
  wrap.style.height = "100%";

  const showFallback = () => {
    if (wrap.querySelector(".nr-img-fallback")) return;
    const oldImg = wrap.querySelector("img");
    if (oldImg) oldImg.remove();
    const fb = document.createElement("div");
    fb.className = "nr-img-fallback";
    fb.dataset.sceneFallback = "true";
    fb.innerHTML = '<div style="font-size:2.4rem">🖼️</div><div>場景圖片暫時無法顯示，仍可繼續練習說故事喔！</div>';
    wrap.appendChild(fb);
  };

  if (!src) {
    showFallback();
    return wrap;
  }

  const img = document.createElement("img");
  img.src = src;
  img.alt = alt || "故事場景圖";
  img.addEventListener("error", showFallback);
  wrap.appendChild(img);
  return wrap;
}

function createRoleLegend() {
  const bar = document.createElement("div");
  bar.className = "nr-legend-bar";
  bar.dataset.blockLegend = "true";
  for (const roleKey of ["who", "where", "what"]) {
    const info = BLOCK_ROLES[roleKey];
    const pill = document.createElement("span");
    pill.className = `nr-role-pill role-${roleKey}`;
    pill.dataset.legendRole = roleKey;
    pill.dataset.color = info.colorName;
    pill.textContent = `${info.icon} ${info.label}`;
    bar.appendChild(pill);
  }
  return bar;
}

function buildShuffledStep3Blocks(blocks) {
  const ans = blocks && blocks.answer ? blocks.answer : {};
  // 預設先給非標準順序（where → what → who），讓小朋友實際動手排出「誰 → 在哪裡 → 做什麼」
  const items = [
    { role: "where", text: ans.where || (blocks.where && blocks.where[0]) || "" },
    { role: "what", text: ans.what || (blocks.what && blocks.what[0]) || "" },
    { role: "who", text: ans.who || (blocks.who && blocks.who[0]) || "" },
  ];
  return items;
}

function createNarrativeController() {
  let rootContainer = null;
  let modeCtx = null;
  let mounted = false;
  let abortController = null;

  let manifest = null;
  const sceneCache = new Map();

  // View state
  let view = "list"; // "list" | "play"
  let activeSceneId = null;
  let activeStep = 1; // 1..4
  let q1Index = 0;
  let q1SolvedCurrent = false;
  let stepSolved = { 1: false, 2: false, 3: false, 4: false };
  let stepWrongStreak = 0;
  let showRetreatCard = false;
  let feedback = null; // { kind: "success" | "hint", text: string }

  // Step 3 state
  let step3Tray = [];
  let step3Slots = [null, null, null]; // each is { role, text } or null

  // Step 4 state
  let step4Selected = { who: "", where: "", what: "" };
  let step4CompletedPasses = 0;

  function getProgress() {
    return (modeCtx && modeCtx.progress) || window.AudreyProgress;
  }

  async function fetchJson(url) {
    const res = await fetch(url, { signal: abortController ? abortController.signal : undefined });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.json();
  }

  async function loadManifest() {
    if (manifest) return manifest;
    manifest = await fetchJson("narrative/manifest.json");
    return manifest;
  }

  async function loadScene(sceneId) {
    if (sceneCache.has(sceneId)) return sceneCache.get(sceneId);
    const m = await loadManifest();
    const entry = (m.scenes || []).find((s) => s.id === sceneId);
    const url = entry && entry.dataFile ? entry.dataFile : `narrative/${sceneId}/scene.json`;
    const data = await fetchJson(url);
    sceneCache.set(sceneId, data);
    return data;
  }

  function resetStepTransientState(scene, stepNum) {
    activeStep = stepNum;
    stepWrongStreak = 0;
    showRetreatCard = false;
    feedback = null;
    if (stepNum === 1) {
      q1Index = 0;
      q1SolvedCurrent = false;
    } else if (stepNum === 3 && scene) {
      step3Tray = buildShuffledStep3Blocks(scene.blocks);
      step3Slots = [null, null, null];
    } else if (stepNum === 4) {
      step4Selected = { who: "", where: "", what: "" };
    }
  }

  function renderLoading() {
    if (!mounted || !rootContainer) return;
    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "narrative-root";
    const box = document.createElement("div");
    box.className = "nr-task-pane";
    box.style.textAlign = "center";
    box.textContent = "正在載入看圖說故事場景…";
    root.appendChild(box);
    rootContainer.appendChild(root);
  }

  function renderError() {
    if (!mounted || !rootContainer) return;
    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "narrative-root";
    const box = document.createElement("div");
    box.className = "nr-task-pane";
    box.style.alignItems = "center";
    const p = document.createElement("p");
    p.textContent = "暫時載入不到場景清單，請再試一次。";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nr-btn nr-btn-primary";
    btn.textContent = "🔄 重新載入";
    btn.addEventListener("click", () => boot());
    box.appendChild(p);
    box.appendChild(btn);
    root.appendChild(box);
    rootContainer.appendChild(root);
  }

  function renderListView() {
    if (!mounted || !rootContainer || !manifest) return;
    stopSpeaking();
    rootContainer.innerHTML = "";

    const root = document.createElement("div");
    root.className = "narrative-root";
    root.dataset.narrativeView = "list";

    const hero = document.createElement("div");
    hero.className = "nr-hero";
    const heroLeft = document.createElement("div");
    const h2 = document.createElement("h2");
    h2.className = "nr-hero-title";
    h2.textContent = "🖼️ 看圖說故事（階梯 1～4）";
    const sub = document.createElement("p");
    sub.className = "nr-hero-sub";
    sub.textContent = "同一張圖一步一步練習：選擇題 → 選句子 → 句子積木 → 詞庫填空，完全離線也能玩！";
    heroLeft.appendChild(h2);
    heroLeft.appendChild(sub);
    hero.appendChild(heroLeft);
    hero.appendChild(createRoleLegend());
    root.appendChild(hero);

    const grid = document.createElement("div");
    grid.className = "nr-scene-grid";
    const progress = getProgress();

    for (const item of manifest.scenes || []) {
      const rec = getNarrativeRecord(item.id, progress);

      const card = document.createElement("article");
      card.className = "nr-scene-card";
      card.dataset.sceneId = item.id;
      card.dataset.sceneStep = String(rec.step);
      card.dataset.scenePasses = String(rec.passes);

      const thumb = document.createElement("div");
      thumb.className = "nr-scene-thumb";
      thumb.appendChild(createSafeSceneImage(item.image, item.title));

      const body = document.createElement("div");
      body.className = "nr-scene-body";

      const title = document.createElement("h3");
      title.className = "nr-scene-title";
      title.textContent = item.title;

      const stats = document.createElement("div");
      stats.className = "nr-scene-stats";
      const stepBadge = document.createElement("span");
      stepBadge.className = "nr-stat-badge";
      stepBadge.dataset.badgeStep = String(rec.step);
      stepBadge.textContent = `目前階梯：第 ${rec.step} 階 / 4`;

      const passBadge = document.createElement("span");
      passBadge.className = "nr-stat-badge is-pass";
      passBadge.dataset.badgePasses = String(rec.passes);
      passBadge.textContent = `通關次數：${rec.passes} 次`;

      stats.appendChild(stepBadge);
      stats.appendChild(passBadge);

      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "nr-btn nr-btn-primary";
      startBtn.style.marginTop = "auto";
      startBtn.dataset.openScene = item.id;
      startBtn.textContent = rec.passes > 0 ? "🔄 再說一次故事" : `▶ 從第 ${rec.step} 階開始`;
      startBtn.addEventListener("click", () => openScene(item.id));

      body.appendChild(title);
      body.appendChild(stats);
      body.appendChild(startBtn);

      card.appendChild(thumb);
      card.appendChild(body);
      grid.appendChild(card);
    }

    root.appendChild(grid);
    rootContainer.appendChild(root);
  }

  async function openScene(sceneId) {
    stopSpeaking();
    renderLoading();
    try {
      const scene = await loadScene(sceneId);
      if (!mounted) return;
      activeSceneId = sceneId;
      view = "play";
      const rec = getNarrativeRecord(sceneId, getProgress());
      stepSolved = {
        1: rec.step > 1,
        2: rec.step > 2,
        3: rec.step > 3,
        4: false,
      };
      step4CompletedPasses = rec.passes;
      resetStepTransientState(scene, rec.step);
      renderPlayView();
    } catch (_) {
      renderError();
    }
  }

  function renderFeedbackAndRetreat(parent, scene) {
    if (feedback) {
      const fb = document.createElement("div");
      fb.className = `nr-feedback ${feedback.kind === "success" ? "is-success" : "is-hint"}`;
      fb.dataset.feedbackKind = feedback.kind;
      fb.textContent = feedback.text;
      parent.appendChild(fb);
    }

    if (showRetreatCard && activeStep > 1) {
      const targetPrev = activeStep - 1;
      const card = document.createElement("div");
      card.className = "nr-retreat-card";
      card.dataset.stepDownPrompt = "true";

      const txt = document.createElement("p");
      txt.className = "nr-retreat-text";
      txt.textContent = `💛 沒關係喔！我們可以先退回「階梯 ${targetPrev}」輕鬆熱身，等更有信心再回來挑戰！`;

      const row = document.createElement("div");
      row.className = "nr-actions-row";

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "nr-btn nr-btn-retreat";
      downBtn.dataset.action = "step-down";
      downBtn.textContent = `⬅️ 退回階梯 ${targetPrev} 練習`;
      downBtn.addEventListener("click", () => {
        const updated = stepDownNarrative(scene.id, activeStep, getProgress());
        const nextStep = updated ? updated.step : targetPrev;
        stepSolved[activeStep] = false;
        resetStepTransientState(scene, nextStep);
        renderPlayView();
      });

      const keepBtn = document.createElement("button");
      keepBtn.type = "button";
      keepBtn.className = "nr-btn";
      keepBtn.dataset.action = "keep-trying";
      keepBtn.textContent = "💪 我想再試一次";
      keepBtn.addEventListener("click", () => {
        showRetreatCard = false;
        stepWrongStreak = 0;
        renderPlayView();
      });

      row.appendChild(downBtn);
      row.appendChild(keepBtn);
      card.appendChild(txt);
      card.appendChild(row);
      parent.appendChild(card);
    }
  }

  function recordMiss() {
    stepWrongStreak += 1;
    if (activeStep > 1 && stepWrongStreak >= STEP_DOWN_THRESHOLD) {
      showRetreatCard = true;
    }
  }

  function renderPlayView() {
    if (!mounted || !rootContainer || !activeSceneId) return;
    const scene = sceneCache.get(activeSceneId);
    if (!scene) {
      renderListView();
      return;
    }

    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "narrative-root";
    root.dataset.narrativeView = "play";
    root.dataset.activeScene = scene.id;
    root.dataset.activeStep = String(activeStep);

    // 頂部導覽與 1~4 階梯列
    const bar = document.createElement("div");
    bar.className = "nr-player-bar";

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "nr-btn";
    backBtn.dataset.action = "back-to-scenes";
    backBtn.textContent = "⬅️ 回到場景清單";
    backBtn.addEventListener("click", () => {
      stopSpeaking();
      view = "list";
      renderListView();
    });
    bar.appendChild(backBtn);

    const stepper = document.createElement("div");
    stepper.className = "nr-stepper";
    for (const st of STEP_META) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "nr-step-pill";
      if (activeStep === st.step) pill.classList.add("active");
      else if (stepSolved[st.step]) pill.classList.add("done");
      pill.dataset.stepTab = String(st.step);
      pill.textContent = `${st.icon} 階梯 ${st.step}・${st.label}`;
      pill.addEventListener("click", () => {
        stopSpeaking();
        resetStepTransientState(scene, st.step);
        renderPlayView();
      });
      stepper.appendChild(pill);
    }
    bar.appendChild(stepper);
    root.appendChild(bar);

    // 左圖右任務
    const spread = document.createElement("div");
    spread.className = "nr-spread";

    // 左側圖片卡
    const leftPane = document.createElement("section");
    leftPane.className = "nr-scene-pane";
    const sHead = document.createElement("div");
    sHead.className = "nr-scene-heading";
    const sTitle = document.createElement("h2");
    sTitle.textContent = `🖼️ ${scene.title}`;
    const rec = getNarrativeRecord(scene.id, getProgress());
    const passPill = document.createElement("span");
    passPill.className = "nr-stat-badge is-pass";
    passPill.textContent = `通關 ${rec.passes} 次`;
    sHead.appendChild(sTitle);
    sHead.appendChild(passPill);
    leftPane.appendChild(sHead);

    const frame = document.createElement("div");
    frame.className = "nr-image-frame";
    frame.appendChild(
      createSafeSceneImage(resolveSceneAsset(scene.id, scene.image), scene.title)
    );
    leftPane.appendChild(frame);

    if (scene.imageCredit || scene.imageLicense) {
      const credit = document.createElement("div");
      credit.className = "nr-credit-note";
      credit.textContent = `圖片來源：${scene.imageCredit || ""}（${scene.imageLicense || ""}）`;
      leftPane.appendChild(credit);
    }

    // 右側任務卡
    const rightPane = document.createElement("section");
    rightPane.className = "nr-task-pane";

    if (activeStep === 1) {
      renderStep1(rightPane, scene);
    } else if (activeStep === 2) {
      renderStep2(rightPane, scene);
    } else if (activeStep === 3) {
      renderStep3(rightPane, scene);
    } else {
      renderStep4(rightPane, scene);
    }

    spread.appendChild(leftPane);
    spread.appendChild(rightPane);
    root.appendChild(spread);
    rootContainer.appendChild(root);
  }

  function renderStep1(pane, scene) {
    const questions = Array.isArray(scene.q1) ? scene.q1 : [];
    const currentQ = questions[q1Index] || questions[0];

    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = `🔎 階梯 1：看圖選擇題（第 ${q1Index + 1} / ${questions.length} 題）`;
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽題目";
    speakBtn.addEventListener("click", () => speakText(currentQ ? currentQ.prompt : ""));
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    if (!currentQ) return;

    const prompt = document.createElement("p");
    prompt.className = "nr-prompt";
    prompt.textContent = currentQ.prompt;
    pane.appendChild(prompt);

    const optList = document.createElement("div");
    optList.className = "nr-options-list";
    (currentQ.options || []).forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nr-option-btn";
      if (q1SolvedCurrent && opt.correct) btn.classList.add("is-correct");
      btn.dataset.q1Option = String(idx);
      btn.dataset.isCorrect = String(Boolean(opt.correct));
      btn.textContent = opt.t;
      btn.addEventListener("click", () => {
        if (opt.correct) {
          q1SolvedCurrent = true;
          playChime(true);
          const isLastQ = q1Index >= questions.length - 1;
          if (isLastQ) {
            stepSolved[1] = true;
            advanceNarrativeStep(scene.id, 2, getProgress());
            feedback = { kind: "success", text: `🎉 答對了「${opt.t}」！階梯 1 全部完成，準備進階梯 2 囉！` };
          } else {
            feedback = { kind: "success", text: `🎉 答對了！就是「${opt.t}」喔！` };
          }
          speakText(feedback.text);
          renderPlayView();
        } else {
          btn.classList.add("is-tried");
          playChime(false);
          feedback = { kind: "hint", text: "💛 再仔細看看左邊的圖片喔！你可以再選一次！" };
          speakText(feedback.text);
          renderPlayView();
        }
      });
      optList.appendChild(btn);
    });
    pane.appendChild(optList);

    renderFeedbackAndRetreat(pane, scene);

    if (q1SolvedCurrent) {
      const actions = document.createElement("div");
      actions.className = "nr-actions-row";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "nr-btn nr-btn-primary";
      if (q1Index < questions.length - 1) {
        nextBtn.dataset.action = "q1-next";
        nextBtn.textContent = "下一題 ➡️";
        nextBtn.addEventListener("click", () => {
          q1Index += 1;
          q1SolvedCurrent = false;
          feedback = null;
          renderPlayView();
        });
      } else {
        nextBtn.dataset.nextStep = "2";
        nextBtn.textContent = "進入階梯 2：三句選一句 ➡️";
        nextBtn.addEventListener("click", () => {
          resetStepTransientState(scene, 2);
          renderPlayView();
        });
      }
      actions.appendChild(nextBtn);
      pane.appendChild(actions);
    }
  }

  function renderStep2(pane, scene) {
    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = "💬 階梯 2：三句選一句";
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽題目";
    speakBtn.addEventListener("click", () => speakText("看看左邊的圖片，哪一句話最符合這張圖呢？"));
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    const prompt = document.createElement("p");
    prompt.className = "nr-prompt";
    prompt.textContent = "哪一句話最符合這張圖片呢？";
    pane.appendChild(prompt);

    const list = document.createElement("div");
    list.className = "nr-options-list";

    (scene.sentenceChoice || []).forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "nr-option-row";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "nr-option-btn";
      if (stepSolved[2] && item.correct) btn.classList.add("is-correct");
      btn.dataset.step2Option = String(idx);
      btn.dataset.isCorrect = String(Boolean(item.correct));
      btn.textContent = item.t;
      btn.addEventListener("click", () => {
        if (item.correct) {
          stepSolved[2] = true;
          stepWrongStreak = 0;
          showRetreatCard = false;
          advanceNarrativeStep(scene.id, 3, getProgress());
          feedback = { kind: "success", text: `🎉 太棒了！這張圖就是在說：「${item.t}」` };
          playChime(true);
          speakText(item.t);
          renderPlayView();
        } else {
          btn.classList.add("is-tried");
          recordMiss();
          feedback = { kind: "hint", text: "💛 再看看圖片裡有誰、在哪裡、在做什麼喔！再選一句試試看！" };
          playChime(false);
          speakText(feedback.text);
          renderPlayView();
        }
      });

      const listenBtn = document.createElement("button");
      listenBtn.type = "button";
      listenBtn.className = "nr-btn nr-btn-speak";
      listenBtn.setAttribute("aria-label", `朗讀選項 ${idx + 1}`);
      listenBtn.textContent = "🔊";
      listenBtn.addEventListener("click", () => speakText(item.t));

      row.appendChild(btn);
      row.appendChild(listenBtn);
      list.appendChild(row);
    });
    pane.appendChild(list);

    renderFeedbackAndRetreat(pane, scene);

    if (stepSolved[2]) {
      const actions = document.createElement("div");
      actions.className = "nr-actions-row";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "nr-btn nr-btn-primary";
      nextBtn.dataset.nextStep = "3";
      nextBtn.textContent = "進入階梯 3：句子積木 ➡️";
      nextBtn.addEventListener("click", () => {
        resetStepTransientState(scene, 3);
        renderPlayView();
      });
      actions.appendChild(nextBtn);
      pane.appendChild(actions);
    }
  }

  function renderStep3(pane, scene) {
    if (!step3Tray.length) {
      step3Tray = buildShuffledStep3Blocks(scene.blocks);
    }

    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = "🧱 階梯 3：句子積木排序";
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽題目";
    speakBtn.addEventListener("click", () => speakText("請照順序把積木排起來：誰、在哪裡、做什麼！"));
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    pane.appendChild(createRoleLegend());

    const prompt = document.createElement("p");
    prompt.className = "nr-prompt";
    prompt.textContent = "點一點下面的三色積木，照順序排成完整句子！（點格子可以把積木拿下來）";
    pane.appendChild(prompt);

    // 三個固定色槽：誰（藍） / 在哪裡（綠） / 做什麼（橘）
    const slotRoleOrder = ["who", "where", "what"];
    const slotsRow = document.createElement("div");
    slotsRow.className = "nr-slots-row";
    slotsRow.dataset.step3Slots = "true";

    slotRoleOrder.forEach((expectedRole, idx) => {
      const expectedMeta = BLOCK_ROLES[expectedRole];
      const placed = step3Slots[idx];
      const slotBtn = document.createElement("button");
      slotBtn.type = "button";
      slotBtn.className = `nr-slot slot-${expectedRole}`;
      slotBtn.dataset.slotIndex = String(idx);
      slotBtn.dataset.expectedRole = expectedRole;
      slotBtn.dataset.expectedColor = expectedMeta.colorName;

      if (placed) {
        slotBtn.classList.add("is-filled", `filled-${placed.role}`);
        slotBtn.dataset.placedRole = placed.role;
      }

      const tag = document.createElement("span");
      tag.className = "nr-slot-role-tag";
      tag.textContent = expectedMeta.slotHint;

      const val = document.createElement("span");
      val.className = "nr-slot-value";
      val.textContent = placed ? `${BLOCK_ROLES[placed.role].icon} ${placed.text}` : "點積木放入";

      slotBtn.appendChild(tag);
      slotBtn.appendChild(val);

      slotBtn.addEventListener("click", () => {
        if (!step3Slots[idx] || stepSolved[3]) return;
        step3Slots[idx] = null;
        feedback = null;
        renderPlayView();
      });

      slotsRow.appendChild(slotBtn);
    });
    pane.appendChild(slotsRow);

    // 積木選擇盤
    const tray = document.createElement("div");
    tray.className = "nr-tray";
    tray.dataset.step3Tray = "true";

    step3Tray.forEach((blk) => {
      const meta = BLOCK_ROLES[blk.role];
      const isPlaced = step3Slots.some((s) => s && s.role === blk.role);
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = `nr-block-tile role-${blk.role}${isPlaced ? " is-used" : ""}`;
      tile.dataset.blockRole = blk.role;
      tile.dataset.blockColor = meta.colorName;
      tile.disabled = isPlaced || stepSolved[3];

      const mainTxt = document.createElement("span");
      mainTxt.textContent = `${meta.icon} ${blk.text}`;
      const subTxt = document.createElement("span");
      subTxt.className = "nr-block-sub";
      subTxt.textContent = meta.label;

      tile.appendChild(mainTxt);
      tile.appendChild(subTxt);

      tile.addEventListener("click", () => {
        const emptyIdx = step3Slots.findIndex((s) => s === null);
        if (emptyIdx === -1) return;
        step3Slots[emptyIdx] = { role: blk.role, text: blk.text };
        feedback = null;
        renderPlayView();
      });

      tray.appendChild(tile);
    });
    pane.appendChild(tray);

    // 動作按鈕：檢查順序 & 重新排
    const allFilled = step3Slots.every((s) => s !== null);
    const controls = document.createElement("div");
    controls.className = "nr-actions-row";

    if (!stepSolved[3]) {
      const checkBtn = document.createElement("button");
      checkBtn.type = "button";
      checkBtn.className = "nr-btn nr-btn-primary";
      checkBtn.dataset.action = "check-step3";
      checkBtn.disabled = !allFilled;
      checkBtn.textContent = "✅ 檢查句子順序";
      checkBtn.addEventListener("click", () => {
        const roles = step3Slots.map((s) => (s ? s.role : ""));
        const result = evaluateStep3Order(roles);
        if (result.ok) {
          stepSolved[3] = true;
          stepWrongStreak = 0;
          showRetreatCard = false;
          advanceNarrativeStep(scene.id, 4, getProgress());
          const sentence = composeNarrativeSentence(
            step3Slots[0].text,
            step3Slots[1].text,
            step3Slots[2].text
          );
          feedback = { kind: "success", text: `🎉 ${result.praise}「${sentence}」` };
          playChime(true);
          speakText(sentence);
          renderPlayView();
        } else {
          recordMiss();
          feedback = { kind: "hint", text: `💡 ${result.hint}` };
          playChime(false);
          speakText(result.hint);
          renderPlayView();
        }
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "nr-btn";
      resetBtn.dataset.action = "reset-step3";
      resetBtn.textContent = "🔄 重新排";
      resetBtn.addEventListener("click", () => {
        step3Slots = [null, null, null];
        feedback = null;
        renderPlayView();
      });

      controls.appendChild(checkBtn);
      controls.appendChild(resetBtn);
    } else {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "nr-btn nr-btn-primary";
      nextBtn.dataset.nextStep = "4";
      nextBtn.textContent = "進入階梯 4：詞庫填空 ➡️";
      nextBtn.addEventListener("click", () => {
        resetStepTransientState(scene, 4);
        renderPlayView();
      });
      controls.appendChild(nextBtn);
    }

    pane.appendChild(controls);
    renderFeedbackAndRetreat(pane, scene);
  }

  function renderStep4(pane, scene) {
    const blocks = scene.blocks || { who: [], where: [], what: [], answer: {} };

    const header = document.createElement("div");
    header.className = "nr-task-header";
    const title = document.createElement("h3");
    title.className = "nr-task-title";
    title.textContent = "✏️ 階梯 4：詞庫填空說故事";
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "nr-btn nr-btn-speak";
    speakBtn.textContent = "🔊 聽提示";
    speakBtn.addEventListener("click", () => speakText("請從詞庫選出誰、在哪裡、做什麼，填出完整的句子喔！"));
    header.appendChild(title);
    header.appendChild(speakBtn);
    pane.appendChild(header);

    // 填空句型卡片：「___ 在 ___ 做 ___」
    const preview = document.createElement("div");
    preview.className = "nr-fill-sentence";
    preview.dataset.fillPreview = "true";

    const chipWho = document.createElement("span");
    chipWho.className = "nr-blank-chip role-who";
    chipWho.dataset.blankRole = "who";
    chipWho.textContent = step4Selected.who || "___（誰）";

    const chipWhere = document.createElement("span");
    chipWhere.className = "nr-blank-chip role-where";
    chipWhere.dataset.blankRole = "where";
    chipWhere.textContent = step4Selected.where || "___（在哪裡）";

    const chipWhat = document.createElement("span");
    chipWhat.className = "nr-blank-chip role-what";
    chipWhat.dataset.blankRole = "what";
    chipWhat.textContent = step4Selected.what || "___（做什麼）";

    preview.appendChild(chipWho);
    preview.append(" ");
    preview.appendChild(chipWhere);
    preview.append(" ");
    preview.appendChild(chipWhat);
    preview.append("。");
    pane.appendChild(preview);

    // 三組詞庫
    for (const roleKey of ["who", "where", "what"]) {
      const meta = BLOCK_ROLES[roleKey];
      const group = document.createElement("div");
      group.className = "nr-wordbank-group";

      const lbl = document.createElement("div");
      lbl.className = "nr-wordbank-label";
      lbl.textContent = `${meta.icon} 選「${meta.label}」：`;
      group.appendChild(lbl);

      const row = document.createElement("div");
      row.className = "nr-wordbank-row";

      (blocks[roleKey] || []).forEach((word) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `nr-word-choice role-${roleKey}${step4Selected[roleKey] === word ? " is-selected" : ""}`;
        btn.dataset.fillRole = roleKey;
        btn.dataset.fillValue = word;
        btn.disabled = stepSolved[4];
        btn.textContent = word;
        btn.addEventListener("click", () => {
          step4Selected[roleKey] = word;
          feedback = null;
          renderPlayView();
        });
        row.appendChild(btn);
      });

      group.appendChild(row);
      pane.appendChild(group);
    }

    const allChosen = Boolean(step4Selected.who && step4Selected.where && step4Selected.what);

    if (!stepSolved[4]) {
      const actions = document.createElement("div");
      actions.className = "nr-actions-row";
      const submitBtn = document.createElement("button");
      submitBtn.type = "button";
      submitBtn.className = "nr-btn nr-btn-primary";
      submitBtn.dataset.action = "check-step4";
      submitBtn.disabled = !allChosen;
      submitBtn.textContent = "✅ 完成填空！";
      submitBtn.addEventListener("click", () => {
        const result = evaluateStep4Fill(step4Selected, blocks.answer);
        if (result.ok) {
          stepSolved[4] = true;
          stepWrongStreak = 0;
          showRetreatCard = false;
          const updated = recordNarrativePass(scene.id, getProgress());
          step4CompletedPasses = updated ? updated.passes : step4CompletedPasses + 1;
          const sentence = composeNarrativeSentence(
            step4Selected.who,
            step4Selected.where,
            step4Selected.what
          );
          feedback = { kind: "success", text: `🎉 ${result.praise}` };
          playChime(true);
          speakText(`太棒了！${sentence}`);
          renderPlayView();
        } else {
          recordMiss();
          feedback = { kind: "hint", text: `💛 ${result.hint}` };
          playChime(false);
          speakText(result.hint);
          renderPlayView();
        }
      });
      actions.appendChild(submitBtn);
      pane.appendChild(actions);
    }

    renderFeedbackAndRetreat(pane, scene);

    if (stepSolved[4]) {
      const sentence = composeNarrativeSentence(
        step4Selected.who,
        step4Selected.where,
        step4Selected.what
      );
      const celeb = document.createElement("div");
      celeb.className = "nr-celebration";
      celeb.dataset.narrativeCompleted = "true";

      const emoji = document.createElement("div");
      emoji.style.fontSize = "2.6rem";
      emoji.textContent = "🏆🌟🎉";

      const cTitle = document.createElement("h3");
      cTitle.style.margin = "0";
      cTitle.textContent = `恭喜完成階梯 1～4！累計通關 ${step4CompletedPasses} 次！`;

      const sentBox = document.createElement("div");
      sentBox.className = "nr-celebration-sentence";
      sentBox.textContent = sentence;

      const actions = document.createElement("div");
      actions.className = "nr-actions-row";
      actions.style.justifyContent = "center";

      const backListBtn = document.createElement("button");
      backListBtn.type = "button";
      backListBtn.className = "nr-btn nr-btn-success";
      backListBtn.dataset.action = "finish-to-scenes";
      backListBtn.textContent = "🖼️ 回到場景清單";
      backListBtn.addEventListener("click", () => {
        stopSpeaking();
        view = "list";
        renderListView();
      });

      const replayBtn = document.createElement("button");
      replayBtn.type = "button";
      replayBtn.className = "nr-btn";
      replayBtn.textContent = "🔄 從階梯 1 再練一次";
      replayBtn.addEventListener("click", () => {
        stepSolved = { 1: false, 2: false, 3: false, 4: false };
        resetStepTransientState(scene, 1);
        renderPlayView();
      });

      actions.appendChild(backListBtn);
      actions.appendChild(replayBtn);

      celeb.appendChild(emoji);
      celeb.appendChild(cTitle);
      celeb.appendChild(sentBox);
      celeb.appendChild(actions);
      pane.appendChild(celeb);
    }
  }

  async function boot() {
    renderLoading();
    try {
      await loadManifest();
      if (!mounted) return;
      view = "list";
      renderListView();
    } catch (err) {
      if (err && err.name === "AbortError") return;
      renderError();
    }
  }

  return {
    mount(container, ctx) {
      ensureStylesheet();
      rootContainer = container;
      modeCtx = ctx || {};
      mounted = true;
      abortController = typeof AbortController !== "undefined" ? new AbortController() : null;
      activeSceneId = null;
      boot();
    },
    unmount() {
      mounted = false;
      stopSpeaking();
      if (abortController) {
        try {
          abortController.abort();
        } catch (_) {}
        abortController = null;
      }
      if (rootContainer) {
        rootContainer.innerHTML = "";
      }
      rootContainer = null;
      modeCtx = null;
    },
  };
}

const controller = createNarrativeController();

if (typeof window !== "undefined" && typeof window.registerMode === "function") {
  window.registerMode({
    id: "narrative",
    title: "看圖說故事",
    icon: "🖼️",
    description: "5 階梯看圖說完整句",
    theme: "lavender",
    order: 40,
    mount: controller.mount,
    unmount: controller.unmount,
  });
}

export { controller };
