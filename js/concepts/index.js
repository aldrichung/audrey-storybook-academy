// 概念小卡（認識新事物）主模組 — PRD F2 / Issue #26
// 正式透過 window.registerMode({ id: "concepts", ... }) 掛載

import { renderRubyText, renderRubyParts } from "./zhuyin.js";
import {
  CATEGORY_META,
  STATE_META,
  getConceptRecord,
  isConceptDueForReview,
  resolveConceptAsset,
  summarizeConceptsProgress,
  upgradeConceptState,
} from "./store.js";
import { playChime, speakText, stopSpeaking } from "./speech.js";

const CSS_LINK_ID = "concepts-module-css";
const CSS_HREF = "js/concepts/concepts.css?v=20261225-2";

const STEP_LIST = [
  { id: 1, label: "認識", icon: "👀" },
  { id: 2, label: "比一比", icon: "⚖️" },
  { id: 3, label: "配對找一找", icon: "🧩" },
  { id: 4, label: "用一用", icon: "💬" },
];

function ensureStylesheet() {
  if (typeof document === "undefined") return;
  if (document.getElementById(CSS_LINK_ID)) return;
  const link = document.createElement("link");
  link.id = CSS_LINK_ID;
  link.rel = "stylesheet";
  link.href = CSS_HREF;
  document.head.appendChild(link);
}

/**
 * 建立安全圖片元素：載入失敗時呈現友善替代卡片而不破版
 */
function createSafePhotoElement({ src, alt, word, wordChars, photoType }) {
  const wrap = document.createElement("div");
  wrap.className = "cp-photo-inner";
  wrap.style.width = "100%";
  wrap.style.height = "100%";
  wrap.style.position = "relative";

  if (photoType === "ai-photoreal") {
    const aiBadge = document.createElement("span");
    aiBadge.className = "cp-ai-badge";
    aiBadge.dataset.aiPhotoreal = "true";
    aiBadge.append("🤖 AI ");
    aiBadge.appendChild(renderRubyText("寫實生成圖"));
    wrap.appendChild(aiBadge);
  }

  const showFallback = () => {
    if (wrap.querySelector(".cp-photo-fallback")) return;
    const existingImg = wrap.querySelector("img");
    if (existingImg) existingImg.remove();
    const fb = document.createElement("div");
    fb.className = "cp-photo-fallback";
    fb.dataset.photoFallback = "true";

    const icon = document.createElement("div");
    icon.className = "cp-photo-fallback-icon";
    icon.textContent = "🖼️";

    const title = document.createElement("div");
    title.className = "cp-photo-fallback-word";
    title.appendChild(renderRubyText(word || "概念照片", wordChars || null));

    const msg = document.createElement("div");
    msg.className = "cp-photo-fallback-msg";
    msg.appendChild(renderRubyText("照片暫時載入失敗，還是可以聽說明喔！"));

    fb.appendChild(icon);
    fb.appendChild(title);
    fb.appendChild(msg);
    wrap.appendChild(fb);
  };

  if (!src) {
    showFallback();
    return wrap;
  }

  const img = document.createElement("img");
  img.src = src;
  img.alt = alt || word || "概念照片";
  img.loading = "eager";
  img.decoding = "async";
  img.addEventListener("error", showFallback);
  wrap.appendChild(img);
  return wrap;
}

/**
 * 建立照片作者與授權列（清楚顯示 credit、license 與 ai-photoreal 標示）
 */
function createPhotoCreditRow(photo, indexLabel = "") {
  const row = document.createElement("div");
  row.className = "cp-license-row";
  row.dataset.photoCreditRow = "true";

  if (indexLabel) {
    const idx = document.createElement("span");
    idx.appendChild(renderRubyText(indexLabel));
    row.appendChild(idx);
  }

  const creditWrap = document.createElement("span");
  creditWrap.className = "cp-photo-credit";
  creditWrap.appendChild(renderRubyText("作者："));
  const creditVal = document.createElement("span");
  creditVal.textContent = photo.credit || "未提供";
  creditWrap.appendChild(creditVal);
  row.appendChild(creditWrap);

  const licenseWrap = document.createElement("span");
  licenseWrap.className = "cp-photo-license";
  licenseWrap.appendChild(renderRubyText("授權："));
  const licenseVal = document.createElement("span");
  licenseVal.textContent = photo.license || "未提供";
  licenseWrap.appendChild(licenseVal);
  row.appendChild(licenseWrap);

  if (photo.photoType === "ai-photoreal") {
    const aiTag = document.createElement("span");
    aiTag.className = "cp-photo-ai-note";
    aiTag.append("🤖 AI ");
    aiTag.appendChild(renderRubyText("寫實生成圖"));
    row.appendChild(aiTag);
  }

  if (photo.sourceUrl && /^https?:\/\//i.test(photo.sourceUrl)) {
    const link = document.createElement("a");
    link.href = photo.sourceUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.appendChild(renderRubyText("查看原始來源"));
    row.appendChild(link);
  }

  return row;
}

function createConceptsController() {
  let rootContainer = null;
  let modeCtx = null;
  let mounted = false;
  let abortController = null;

  let manifest = null;
  const conceptCache = new Map();

  // UI state
  let view = "list"; // "list" | "learn"
  let selectedCategory = "all";
  let activeConceptId = null;
  let activeStep = 1; // 1 | 2 | 3 | 4
  let photoIndex = 0;
  let stepCompleted = { 1: false, 2: false, 3: false, 4: false };
  let step2Choices = null;
  let step3Choices = null;
  let step2Solved = false;
  let step3Solved = false;
  let step4Solved = false;
  let feedbackState = null; // { kind: "success"|"hint", parts }

  function getProgress() {
    return (modeCtx && modeCtx.progress) || window.AudreyProgress;
  }

  async function fetchJson(url) {
    const res = await fetch(url, { signal: abortController ? abortController.signal : undefined });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return res.json();
  }

  async function loadManifest() {
    if (manifest) return manifest;
    manifest = await fetchJson("concepts/manifest.json");
    return manifest;
  }

  async function loadConceptById(conceptId) {
    if (conceptCache.has(conceptId)) {
      return conceptCache.get(conceptId);
    }
    const m = await loadManifest();
    const entry = (m.concepts || []).find((item) => item.id === conceptId);
    const dataUrl = entry && entry.dataFile ? entry.dataFile : `concepts/${conceptId}/concept.json`;
    const data = await fetchJson(dataUrl);
    conceptCache.set(conceptId, data);
    return data;
  }

  async function preloadAllConcepts() {
    const m = await loadManifest();
    await Promise.all(
      (m.concepts || []).map((item) =>
        loadConceptById(item.id).catch(() => null)
      )
    );
  }

  function renderLoading() {
    if (!mounted || !rootContainer) return;
    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "concepts-root";
    const card = document.createElement("div");
    card.className = "cp-stage-card";
    card.style.textAlign = "center";
    const p = document.createElement("p");
    p.style.fontSize = "1.25rem";
    p.style.fontWeight = "800";
    p.appendChild(renderRubyText("正在載入概念小卡…"));
    card.appendChild(p);
    root.appendChild(card);
    rootContainer.appendChild(root);
  }

  function renderError() {
    if (!mounted || !rootContainer) return;
    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "concepts-root";
    const card = document.createElement("div");
    card.className = "cp-stage-card";
    card.style.textAlign = "center";
    card.style.alignItems = "center";
    const p = document.createElement("p");
    p.style.fontSize = "1.2rem";
    p.style.fontWeight = "800";
    p.appendChild(renderRubyText("暫時載入不到概念清單，請稍後再試一次。"));
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "cp-btn cp-btn-primary";
    retryBtn.append("🔄 ");
    retryBtn.appendChild(renderRubyText("重新載入"));
    retryBtn.addEventListener("click", () => boot());
    card.appendChild(p);
    card.appendChild(retryBtn);
    root.appendChild(card);
    rootContainer.appendChild(root);
  }

  function renderStatusBadge(state) {
    const meta = STATE_META[state] || STATE_META.unseen;
    const badge = document.createElement("span");
    badge.className = `cp-status-badge ${meta.badgeClass}`;
    badge.dataset.state = state;
    badge.append(`${meta.icon} `);
    badge.appendChild(renderRubyText(meta.label));
    return badge;
  }

  function renderListView() {
    if (!mounted || !rootContainer || !manifest) return;
    stopSpeaking();
    rootContainer.innerHTML = "";

    const root = document.createElement("div");
    root.className = "concepts-root";
    root.dataset.conceptsView = "list";

    const allItems = manifest.concepts || [];
    const progress = getProgress();
    const { counts, dueList } = summarizeConceptsProgress(allItems, progress);

    // 頂部歡迎與進度統計
    const hero = document.createElement("div");
    hero.className = "cp-hero";

    const heroLeft = document.createElement("div");
    const h2 = document.createElement("h2");
    h2.className = "cp-hero-title";
    h2.append("🌍 ");
    h2.appendChild(renderRubyText("認識新事物"));
    const sub = document.createElement("p");
    sub.className = "cp-hero-sub";
    sub.appendChild(renderRubyText("挑一張小卡，跟著照片認識生活裡的新詞彙吧！"));
    heroLeft.appendChild(h2);
    heroLeft.appendChild(sub);

    const statsRow = document.createElement("div");
    statsRow.className = "cp-stats-row";
    const statItems = [
      { key: "total", icon: "📚", label: "總共", value: counts.total },
      { key: "seen", icon: "👀", label: "看過了", value: counts.seen },
      { key: "matched", icon: "🧩", label: "會配對", value: counts.matched },
      { key: "used", icon: "🌟", label: "會使用", value: counts.used },
    ];
    for (const s of statItems) {
      const pill = document.createElement("div");
      pill.className = "cp-stat-pill";
      pill.dataset.statKey = s.key;
      pill.append(`${s.icon} `);
      pill.appendChild(renderRubyText(s.label));
      const num = document.createElement("span");
      num.className = "cp-stat-num";
      num.textContent = String(s.value);
      pill.appendChild(num);
      statsRow.appendChild(pill);
    }

    hero.appendChild(heroLeft);
    hero.appendChild(statsRow);
    root.appendChild(hero);

    // 超過 7 天未熟概念 → 需要複習區塊
    if (dueList.length > 0) {
      const reviewSection = document.createElement("section");
      reviewSection.className = "cp-review-section";
      reviewSection.id = "conceptsReviewSection";
      reviewSection.dataset.reviewSection = "true";

      const rHead = document.createElement("div");
      rHead.className = "cp-review-head";
      const rText = document.createElement("div");
      const rTitle = document.createElement("h3");
      rTitle.className = "cp-review-title";
      rTitle.append("🔔 ");
      rTitle.appendChild(renderRubyText("需要複習"));
      const rSub = document.createElement("p");
      rSub.className = "cp-review-sub";
      rSub.appendChild(renderRubyText("這些小卡超過七天沒複習囉，一起再看一次吧！"));
      rText.appendChild(rTitle);
      rText.appendChild(rSub);
      rHead.appendChild(rText);
      reviewSection.appendChild(rHead);

      const rList = document.createElement("div");
      rList.className = "cp-review-list";
      for (const item of dueList) {
        const cached = conceptCache.get(item.id);
        const rec = getConceptRecord(item.id, progress);
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "cp-review-chip";
        chip.dataset.reviewConceptId = item.id;
        chip.append("🔔 ");
        chip.appendChild(renderRubyText(item.word, cached ? cached.chars : null));
        chip.appendChild(renderStatusBadge(rec.state));
        chip.addEventListener("click", () => openConcept(item.id));
        rList.appendChild(chip);
      }
      reviewSection.appendChild(rList);
      root.appendChild(reviewSection);
    }

    // 分類頁籤
    const presentCategories = new Set(allItems.map((i) => i.category));
    const tabIds = ["all", ...Object.keys(CATEGORY_META).filter((k) => k !== "all" && presentCategories.has(k))];
    const tabsWrap = document.createElement("div");
    tabsWrap.className = "cp-category-tabs";
    tabsWrap.setAttribute("role", "tablist");

    for (const catId of tabIds) {
      const meta = CATEGORY_META[catId] || { label: catId, icon: "✨" };
      const count = catId === "all" ? allItems.length : allItems.filter((i) => i.category === catId).length;
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = `cp-cat-tab${selectedCategory === catId ? " active" : ""}`;
      tab.dataset.categoryTab = catId;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(selectedCategory === catId));
      tab.append(`${meta.icon} `);
      tab.appendChild(renderRubyText(meta.label));
      const cnt = document.createElement("span");
      cnt.textContent = `(${count})`;
      tab.appendChild(cnt);
      tab.addEventListener("click", () => {
        selectedCategory = catId;
        renderListView();
      });
      tabsWrap.appendChild(tab);
    }
    root.appendChild(tabsWrap);

    // 概念清單格
    const filtered =
      selectedCategory === "all"
        ? allItems
        : allItems.filter((item) => item.category === selectedCategory);

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "cp-stage-card";
      empty.style.textAlign = "center";
      empty.appendChild(renderRubyText("這個分類目前還沒有概念小卡喔！"));
      root.appendChild(empty);
    } else {
      const grid = document.createElement("div");
      grid.className = "cp-grid";

      for (const item of filtered) {
        const cached = conceptCache.get(item.id);
        const rec = getConceptRecord(item.id, progress);
        const isDue = isConceptDueForReview(rec);

        const card = document.createElement("article");
        card.className = "cp-card";
        card.dataset.conceptId = item.id;
        card.dataset.conceptState = rec.state;
        if (isDue) card.dataset.dueReview = "true";

        const thumb = document.createElement("div");
        thumb.className = "cp-card-thumb";
        thumb.appendChild(
          createSafePhotoElement({
            src: item.coverImage,
            alt: item.word,
            word: item.word,
            wordChars: cached ? cached.chars : null,
            photoType: cached && cached.photos && cached.photos[0] ? cached.photos[0].photoType : "real",
          })
        );

        const body = document.createElement("div");
        body.className = "cp-card-body";

        const top = document.createElement("div");
        top.className = "cp-card-top";
        const wordEl = document.createElement("div");
        wordEl.className = "cp-card-word";
        wordEl.appendChild(renderRubyText(item.word, cached ? cached.chars : null));
        top.appendChild(wordEl);

        const badges = document.createElement("div");
        badges.className = "cp-card-badges";
        badges.appendChild(renderStatusBadge(rec.state));
        if (isDue) {
          const revBadge = document.createElement("span");
          revBadge.className = "cp-review-badge";
          revBadge.dataset.reviewBadge = "true";
          revBadge.append("🔔 ");
          revBadge.appendChild(renderRubyText("需要複習"));
          badges.appendChild(revBadge);
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cp-btn cp-btn-primary cp-card-action";
        btn.dataset.openConcept = item.id;
        btn.append(isDue ? "🔔 " : rec.state === "used" ? "🔄 " : "▶ ");
        btn.appendChild(renderRubyText(isDue ? "馬上複習" : rec.state === "used" ? "再看一次" : "開始學習"));
        btn.addEventListener("click", () => openConcept(item.id));

        body.appendChild(top);
        body.appendChild(badges);
        body.appendChild(btn);

        card.appendChild(thumb);
        card.appendChild(body);
        grid.appendChild(card);
      }
      root.appendChild(grid);
    }

    rootContainer.appendChild(root);
  }

  async function openConcept(conceptId) {
    stopSpeaking();
    renderLoading();
    try {
      const concept = await loadConceptById(conceptId);
      // 預先載入對照概念以便 Step 2 / Step 3 使用
      const contrastIds = (concept.contrast || []).map((c) => c.id);
      await Promise.all(contrastIds.map((cid) => loadConceptById(cid).catch(() => null)));
      await preloadAllConcepts();

      activeConceptId = conceptId;
      view = "learn";
      activeStep = 1;
      photoIndex = 0;
      stepCompleted = { 1: true, 2: false, 3: false, 4: false };
      step2Choices = null;
      step3Choices = null;
      step2Solved = false;
      step3Solved = false;
      step4Solved = false;
      feedbackState = null;

      // 進入第一步「認識」即寫入 seen（不降級）
      upgradeConceptState(conceptId, "seen", getProgress());
      renderLearnView();
    } catch (_) {
      renderError();
    }
  }

  function buildStep2Choices(concept) {
    const contrastEntry = (concept.contrast && concept.contrast[0]) || null;
    const contrastConcept = contrastEntry ? conceptCache.get(contrastEntry.id) : null;

    const targetPhoto = concept.photos[0];
    const targetChoice = {
      isCorrect: true,
      conceptId: concept.id,
      word: concept.word,
      chars: concept.chars,
      photo: targetPhoto,
      src: resolveConceptAsset(concept.id, targetPhoto.file),
    };

    const choices = [targetChoice];
    if (contrastConcept && Array.isArray(contrastConcept.photos) && contrastConcept.photos.length > 0) {
      const cPhoto = contrastConcept.photos[0];
      choices.push({
        isCorrect: false,
        conceptId: contrastConcept.id,
        word: contrastConcept.word,
        chars: contrastConcept.chars,
        note: contrastEntry.note,
        noteChars: contrastEntry.noteChars,
        photo: cPhoto,
        src: resolveConceptAsset(contrastConcept.id, cPhoto.file),
      });
    }

    // 輕度洗牌（若長度為 2，隨機交換）
    if (choices.length === 2 && Math.random() < 0.5) {
      choices.reverse();
    }
    return { choices, contrastEntry, contrastConcept };
  }

  function buildStep3Choices(concept) {
    const targetPhoto = concept.photos[1] || concept.photos[0];
    const choices = [
      {
        isCorrect: true,
        conceptId: concept.id,
        word: concept.word,
        chars: concept.chars,
        photo: targetPhoto,
        src: resolveConceptAsset(concept.id, targetPhoto.file),
      },
    ];

    // 從對照概念與其他概念收集干擾照片（湊滿 3 張）
    const otherIds = [];
    for (const c of concept.contrast || []) {
      if (c.id && c.id !== concept.id && !otherIds.includes(c.id)) otherIds.push(c.id);
    }
    for (const item of (manifest && manifest.concepts) || []) {
      if (item.id !== concept.id && !otherIds.includes(item.id)) otherIds.push(item.id);
    }

    for (const oid of otherIds) {
      const other = conceptCache.get(oid);
      if (!other || !Array.isArray(other.photos)) continue;
      for (const photo of other.photos) {
        if (choices.length >= 3) break;
        choices.push({
          isCorrect: false,
          conceptId: other.id,
          word: other.word,
          chars: other.chars,
          photo,
          src: resolveConceptAsset(other.id, photo.file),
        });
      }
      if (choices.length >= 3) break;
    }

    // Fisher-Yates shuffle
    for (let i = choices.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    return choices;
  }

  function goToStep(stepNum) {
    stopSpeaking();
    activeStep = stepNum;
    feedbackState = null;
    if (stepNum === 1) {
      stepCompleted[1] = true;
      upgradeConceptState(activeConceptId, "seen", getProgress());
    }
    renderLearnView();
  }

  function renderFeedbackBox() {
    if (!feedbackState) return null;
    const box = document.createElement("div");
    box.className = `cp-feedback ${feedbackState.kind === "success" ? "is-success" : "is-hint"}`;
    box.dataset.feedbackKind = feedbackState.kind;
    box.appendChild(renderRubyParts(feedbackState.parts));
    return box;
  }

  function renderLearnView() {
    if (!mounted || !rootContainer || !activeConceptId) return;
    const concept = conceptCache.get(activeConceptId);
    if (!concept) {
      renderListView();
      return;
    }

    rootContainer.innerHTML = "";
    const root = document.createElement("div");
    root.className = "concepts-root";
    root.dataset.conceptsView = "learn";
    root.dataset.activeConcept = concept.id;
    root.dataset.activeStep = String(activeStep);

    // 頂部工具列：回清單 + 4 步驟進度條
    const bar = document.createElement("div");
    bar.className = "cp-player-bar";

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "cp-btn";
    backBtn.dataset.action = "back-to-list";
    backBtn.append("⬅️ ");
    backBtn.appendChild(renderRubyText("回到概念清單"));
    backBtn.addEventListener("click", () => {
      stopSpeaking();
      view = "list";
      renderListView();
    });
    bar.appendChild(backBtn);

    const stepsNav = document.createElement("div");
    stepsNav.className = "cp-steps";
    for (const st of STEP_LIST) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "cp-step-pill";
      if (activeStep === st.id) pill.classList.add("active");
      else if (stepCompleted[st.id]) pill.classList.add("done");
      pill.dataset.stepNav = String(st.id);
      pill.append(`${st.icon} ${st.id}. `);
      pill.appendChild(renderRubyText(st.label));
      pill.addEventListener("click", () => goToStep(st.id));
      stepsNav.appendChild(pill);
    }
    bar.appendChild(stepsNav);
    root.appendChild(bar);

    // 主舞台卡片
    const stage = document.createElement("section");
    stage.className = "cp-stage-card";

    if (activeStep === 1) {
      renderStep1Learn(stage, concept);
    } else if (activeStep === 2) {
      renderStep2Contrast(stage, concept);
    } else if (activeStep === 3) {
      renderStep3Match(stage, concept);
    } else {
      renderStep4Use(stage, concept);
    }
    root.appendChild(stage);

    // 頁尾照片作者與授權總覽
    const footer = document.createElement("footer");
    footer.className = "cp-license-footer";
    footer.dataset.licenseFooter = "true";
    const fTitle = document.createElement("div");
    fTitle.style.fontWeight = "800";
    fTitle.append("📷 ");
    fTitle.appendChild(renderRubyText("照片來源："));
    footer.appendChild(fTitle);

    (concept.photos || []).forEach((photo, idx) => {
      footer.appendChild(createPhotoCreditRow(photo, `第${idx + 1}張：`));
    });
    root.appendChild(footer);

    rootContainer.appendChild(root);
  }

  function renderStep1Learn(stage, concept) {
    const photos = concept.photos || [];
    const safeIdx = Math.max(0, Math.min(photoIndex, photos.length - 1));
    photoIndex = safeIdx;
    const currentPhoto = photos[safeIdx];

    const header = document.createElement("div");
    header.className = "cp-step-header";
    const hText = document.createElement("div");
    const title = document.createElement("h2");
    title.className = "cp-step-title";
    title.append("👀 ");
    title.appendChild(renderRubyText("第一步：認識"));
    const inst = document.createElement("p");
    inst.className = "cp-step-instruction";
    inst.appendChild(renderRubyText("看真實照片，聽聽看這個詞是什麼意思！"));
    hText.appendChild(title);
    hText.appendChild(inst);
    header.appendChild(hText);
    stage.appendChild(header);

    const layout = document.createElement("div");
    layout.className = "cp-learn-layout";

    // 左欄：真實照片輪播 + 圖說 + 授權資訊
    const photoBox = document.createElement("div");
    photoBox.className = "cp-photo-box";

    const frame = document.createElement("div");
    frame.className = "cp-photo-frame";
    frame.appendChild(
      createSafePhotoElement({
        src: currentPhoto ? resolveConceptAsset(concept.id, currentPhoto.file) : "",
        alt: (currentPhoto && currentPhoto.caption) || concept.word,
        word: concept.word,
        wordChars: concept.chars,
        photoType: currentPhoto ? currentPhoto.photoType : "real",
      })
    );
    photoBox.appendChild(frame);

    if (currentPhoto && currentPhoto.caption) {
      const capBox = document.createElement("div");
      capBox.className = "cp-photo-caption";
      capBox.dataset.photoCaption = "true";
      capBox.appendChild(renderRubyText(currentPhoto.caption, currentPhoto.captionChars || null));

      const capSpeakBtn = document.createElement("button");
      capSpeakBtn.type = "button";
      capSpeakBtn.className = "cp-btn cp-btn-speak";
      capSpeakBtn.setAttribute("aria-label", "朗讀照片說明");
      capSpeakBtn.append("🔊");
      capSpeakBtn.addEventListener("click", () => speakText(currentPhoto.caption));
      capBox.appendChild(capSpeakBtn);
      photoBox.appendChild(capBox);
    }

    if (photos.length > 1) {
      const nav = document.createElement("div");
      nav.className = "cp-photo-nav";

      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "cp-btn";
      prevBtn.dataset.photoNav = "prev";
      prevBtn.append("⬅️ ");
      prevBtn.appendChild(renderRubyText("上一張"));
      prevBtn.addEventListener("click", () => {
        photoIndex = (photoIndex - 1 + photos.length) % photos.length;
        renderLearnView();
      });

      const counter = document.createElement("span");
      counter.className = "cp-photo-counter";
      counter.appendChild(renderRubyText(`第 ${safeIdx + 1} 張，共 ${photos.length} 張`));

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "cp-btn";
      nextBtn.dataset.photoNav = "next";
      nextBtn.appendChild(renderRubyText("下一張"));
      nextBtn.append(" ➡️");
      nextBtn.addEventListener("click", () => {
        photoIndex = (photoIndex + 1) % photos.length;
        renderLearnView();
      });

      nav.appendChild(prevBtn);
      nav.appendChild(counter);
      nav.appendChild(nextBtn);
      photoBox.appendChild(nav);
    }

    if (currentPhoto) {
      const creditBar = document.createElement("div");
      creditBar.className = "cp-photo-credit-bar";
      creditBar.appendChild(createPhotoCreditRow(currentPhoto));
      photoBox.appendChild(creditBar);
    }

    // 右欄：詞彙大字 + 朗讀 + 兒童化一句說明 + 下一步
    const info = document.createElement("div");
    info.className = "cp-learn-info";

    const wordBanner = document.createElement("div");
    wordBanner.className = "cp-word-banner";
    const wordEl = document.createElement("div");
    wordEl.className = "cp-word-big";
    wordEl.dataset.conceptWord = concept.word;
    wordEl.appendChild(renderRubyText(concept.word, concept.chars));

    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "cp-btn cp-btn-speak";
    speakBtn.dataset.action = "speak-definition";
    speakBtn.append("🔊 ");
    speakBtn.appendChild(renderRubyText("聽一聽"));
    speakBtn.addEventListener("click", () => speakText(`${concept.word}。${concept.definition}`));

    wordBanner.appendChild(wordEl);
    wordBanner.appendChild(speakBtn);

    const defBox = document.createElement("div");
    defBox.className = "cp-definition-box";
    defBox.dataset.conceptDefinition = "true";
    defBox.appendChild(renderRubyText(concept.definition, concept.definitionChars));

    const nextStepBtn = document.createElement("button");
    nextStepBtn.type = "button";
    nextStepBtn.className = "cp-btn cp-btn-primary";
    nextStepBtn.dataset.nextStep = "2";
    nextStepBtn.appendChild(renderRubyText("我認識了！下一步：比一比"));
    nextStepBtn.append(" ➡️");
    nextStepBtn.addEventListener("click", () => goToStep(2));

    info.appendChild(wordBanner);
    info.appendChild(defBox);
    info.appendChild(nextStepBtn);

    layout.appendChild(photoBox);
    layout.appendChild(info);
    stage.appendChild(layout);
  }

  function renderStep2Contrast(stage, concept) {
    if (!step2Choices) {
      step2Choices = buildStep2Choices(concept);
    }
    const { choices, contrastEntry, contrastConcept } = step2Choices;

    const header = document.createElement("div");
    header.className = "cp-step-header";
    const hText = document.createElement("div");
    const title = document.createElement("h2");
    title.className = "cp-step-title";
    title.append("⚖️ ");
    title.appendChild(renderRubyText("第二步：比一比"));
    const inst = document.createElement("p");
    inst.className = "cp-step-instruction";
    inst.appendChild(
      renderRubyParts([
        "哪一張照片才是「",
        { text: concept.word, chars: concept.chars },
        "」呢？",
      ])
    );
    hText.appendChild(title);
    hText.appendChild(inst);

    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "cp-btn cp-btn-speak";
    speakBtn.append("🔊 ");
    speakBtn.appendChild(renderRubyText("聽題目"));
    speakBtn.addEventListener("click", () => speakText(`哪一張照片才是${concept.word}呢？`));

    header.appendChild(hText);
    header.appendChild(speakBtn);
    stage.appendChild(header);

    // 顯示對照說明 contrast.note（含逐字注音）
    if (contrastEntry && contrastEntry.note) {
      const tip = document.createElement("div");
      tip.className = "cp-tip-banner";
      tip.dataset.contrastNote = "true";
      tip.append("💡 ");
      tip.appendChild(
        renderRubyParts([
          "比一比小提示：",
          contrastConcept
            ? { text: contrastConcept.word, chars: contrastConcept.chars }
            : contrastEntry.id,
          "是：",
          { text: contrastEntry.note, chars: contrastEntry.noteChars },
        ])
      );
      stage.appendChild(tip);
    }

    const grid = document.createElement("div");
    grid.className = "cp-photo-choices";

    choices.forEach((choice, idx) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "cp-choice-card";
      if (step2Solved && choice.isCorrect) card.classList.add("is-correct");
      card.dataset.contrastChoice = String(idx);
      card.dataset.isCorrect = String(choice.isCorrect);

      const imgWrap = document.createElement("div");
      imgWrap.className = "cp-choice-img-wrap";
      imgWrap.appendChild(
        createSafePhotoElement({
          src: choice.src,
          alt: `選項 ${idx + 1}`,
          word: choice.word,
          wordChars: choice.chars,
          photoType: choice.photo ? choice.photo.photoType : "real",
        })
      );
      card.appendChild(imgWrap);

      if (step2Solved) {
        const lbl = document.createElement("div");
        lbl.className = "cp-choice-label";
        lbl.appendChild(renderRubyText(choice.word, choice.chars));
        card.appendChild(lbl);
      }

      if (choice.photo) {
        const meta = document.createElement("div");
        meta.className = "cp-choice-meta";
        meta.textContent = `${choice.photo.credit}｜${choice.photo.license}`;
        card.appendChild(meta);
      }

      card.addEventListener("click", () => {
        if (choice.isCorrect) {
          step2Solved = true;
          stepCompleted[2] = true;
          feedbackState = {
            kind: "success",
            parts: [
              "🎉 太棒了！你一眼就認出「",
              { text: concept.word, chars: concept.chars },
              "」了！",
            ],
          };
          playChime(true);
          speakText(`太棒了！你一眼就認出${concept.word}了！`);
          renderLearnView();
        } else {
          card.classList.add("is-try-again");
          feedbackState = {
            kind: "hint",
            parts: [
              "💛 再看仔細一點喔！這張是「",
              { text: choice.word, chars: choice.chars },
              "」：",
              choice.note
                ? { text: choice.note, chars: choice.noteChars }
                : "再試試看另一張吧！",
            ],
          };
          playChime(false);
          speakText(`再看仔細一點喔！這張是${choice.word}。${choice.note || ""}`);
          renderLearnView();
        }
      });

      grid.appendChild(card);
    });
    stage.appendChild(grid);

    const fb = renderFeedbackBox();
    if (fb) stage.appendChild(fb);

    if (step2Solved) {
      const actions = document.createElement("div");
      actions.className = "cp-footer-actions";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "cp-btn cp-btn-primary";
      nextBtn.dataset.nextStep = "3";
      nextBtn.appendChild(renderRubyText("下一步：配對找一找"));
      nextBtn.append(" ➡️");
      nextBtn.addEventListener("click", () => goToStep(3));
      actions.appendChild(nextBtn);
      stage.appendChild(actions);
    }
  }

  function renderStep3Match(stage, concept) {
    if (!step3Choices) {
      step3Choices = buildStep3Choices(concept);
    }

    const header = document.createElement("div");
    header.className = "cp-step-header";
    const hText = document.createElement("div");
    const title = document.createElement("h2");
    title.className = "cp-step-title";
    title.append("🧩 ");
    title.appendChild(renderRubyText("第三步：配對找一找"));
    const inst = document.createElement("p");
    inst.className = "cp-step-instruction";
    inst.appendChild(
      renderRubyParts([
        "請找出符合「",
        { text: concept.word, chars: concept.chars },
        "」的照片，幫詞語和照片配對吧！",
      ])
    );
    hText.appendChild(title);
    hText.appendChild(inst);

    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "cp-btn cp-btn-speak";
    speakBtn.append("🔊 ");
    speakBtn.appendChild(renderRubyText("聽題目"));
    speakBtn.addEventListener("click", () =>
      speakText(`請找出符合${concept.word}的照片。${concept.definition}`)
    );

    header.appendChild(hText);
    header.appendChild(speakBtn);
    stage.appendChild(header);

    // 詞語與小提示
    const reminder = document.createElement("div");
    reminder.className = "cp-tip-banner";
    reminder.append("🔍 ");
    reminder.appendChild(
      renderRubyParts([
        "提醒一下：",
        { text: concept.definition, chars: concept.definitionChars },
      ])
    );
    stage.appendChild(reminder);

    const grid = document.createElement("div");
    grid.className = `cp-photo-choices${step3Choices.length >= 3 ? " cols-3" : ""}`;

    step3Choices.forEach((choice, idx) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "cp-choice-card";
      if (step3Solved && choice.isCorrect) card.classList.add("is-correct");
      card.dataset.matchChoice = String(idx);
      card.dataset.isCorrect = String(choice.isCorrect);

      const imgWrap = document.createElement("div");
      imgWrap.className = "cp-choice-img-wrap";
      imgWrap.appendChild(
        createSafePhotoElement({
          src: choice.src,
          alt: `配對照片 ${idx + 1}`,
          word: choice.word,
          wordChars: choice.chars,
          photoType: choice.photo ? choice.photo.photoType : "real",
        })
      );
      card.appendChild(imgWrap);

      if (step3Solved) {
        const lbl = document.createElement("div");
        lbl.className = "cp-choice-label";
        lbl.appendChild(renderRubyText(choice.word, choice.chars));
        card.appendChild(lbl);
      }

      if (choice.photo) {
        const meta = document.createElement("div");
        meta.className = "cp-choice-meta";
        meta.textContent = `${choice.photo.credit}｜${choice.photo.license}`;
        card.appendChild(meta);
      }

      card.addEventListener("click", () => {
        if (choice.isCorrect) {
          step3Solved = true;
          stepCompleted[3] = true;
          // 通過 Step 3 升級狀態為 matched
          upgradeConceptState(concept.id, "matched", getProgress());
          feedbackState = {
            kind: "success",
            parts: [
              "🌟 配對成功！你找到正確的「",
              { text: concept.word, chars: concept.chars },
              "」囉！",
            ],
          };
          playChime(true);
          speakText(`配對成功！你找到正確的${concept.word}囉！`);
          renderLearnView();
        } else {
          card.classList.add("is-try-again");
          feedbackState = {
            kind: "hint",
            parts: [
              "💛 差一點點喔！想想看「",
              { text: concept.word, chars: concept.chars },
              "」的樣子，再選一張試試看！",
            ],
          };
          playChime(false);
          speakText(`差一點點喔！想想看${concept.word}的樣子，再選一張試試看！`);
          renderLearnView();
        }
      });

      grid.appendChild(card);
    });
    stage.appendChild(grid);

    const fb = renderFeedbackBox();
    if (fb) stage.appendChild(fb);

    if (step3Solved) {
      const actions = document.createElement("div");
      actions.className = "cp-footer-actions";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "cp-btn cp-btn-primary";
      nextBtn.dataset.nextStep = "4";
      nextBtn.appendChild(renderRubyText("下一步：用一用"));
      nextBtn.append(" ➡️");
      nextBtn.addEventListener("click", () => goToStep(4));
      actions.appendChild(nextBtn);
      stage.appendChild(actions);
    }
  }

  function renderStep4Use(stage, concept) {
    const header = document.createElement("div");
    header.className = "cp-step-header";
    const hText = document.createElement("div");
    const title = document.createElement("h2");
    title.className = "cp-step-title";
    title.append("💬 ");
    title.appendChild(renderRubyText("第四步：用一用"));
    const inst = document.createElement("p");
    inst.className = "cp-step-instruction";
    inst.appendChild(
      renderRubyParts([
        "哪一句話把「",
        { text: concept.word, chars: concept.chars },
        "」用得最正確呢？",
      ])
    );
    hText.appendChild(title);
    hText.appendChild(inst);

    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "cp-btn cp-btn-speak";
    speakBtn.append("🔊 ");
    speakBtn.appendChild(renderRubyText("聽題目"));
    speakBtn.addEventListener("click", () =>
      speakText(`哪一句話把${concept.word}用得最正確呢？`)
    );

    header.appendChild(hText);
    header.appendChild(speakBtn);
    stage.appendChild(header);

    const layout = document.createElement("div");
    layout.className = "cp-use-layout";

    // 左側小圖參考
    const refBox = document.createElement("div");
    refBox.className = "cp-photo-box";
    const refFrame = document.createElement("div");
    refFrame.className = "cp-photo-frame";
    const firstPhoto = concept.photos && concept.photos[0];
    refFrame.appendChild(
      createSafePhotoElement({
        src: firstPhoto ? resolveConceptAsset(concept.id, firstPhoto.file) : "",
        alt: concept.word,
        word: concept.word,
        wordChars: concept.chars,
        photoType: firstPhoto ? firstPhoto.photoType : "real",
      })
    );
    const refWord = document.createElement("div");
    refWord.className = "cp-choice-label";
    refWord.appendChild(renderRubyText(concept.word, concept.chars));
    refBox.appendChild(refFrame);
    refBox.appendChild(refWord);

    // 右側句子選項列表
    const list = document.createElement("div");
    list.className = "cp-sentence-list";

    (concept.useSentences || []).forEach((sent, idx) => {
      const row = document.createElement("div");
      row.className = "cp-sentence-row";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cp-sentence-btn";
      if (step4Solved && sent.correct) btn.classList.add("is-correct");
      btn.dataset.useChoice = String(idx);
      btn.dataset.isCorrect = String(Boolean(sent.correct));
      btn.appendChild(renderRubyText(sent.text, sent.chars));

      btn.addEventListener("click", () => {
        if (sent.correct) {
          step4Solved = true;
          stepCompleted[4] = true;
          // 通過 Step 4 升級狀態為 used
          upgradeConceptState(concept.id, "used", getProgress());
          const praise = sent.praise || `答對了！你好會用${concept.word}造句喔！`;
          feedbackState = {
            kind: "success",
            parts: ["🎉 ", praise],
          };
          playChime(true);
          speakText(praise);
          renderLearnView();
        } else {
          btn.classList.add("is-try-again");
          const hint = sent.hint || "再想一想喔！你可以再試試看其他句子！";
          feedbackState = {
            kind: "hint",
            parts: ["💛 ", hint],
          };
          playChime(false);
          speakText(hint);
          renderLearnView();
        }
      });

      const listenBtn = document.createElement("button");
      listenBtn.type = "button";
      listenBtn.className = "cp-btn cp-btn-speak";
      listenBtn.setAttribute("aria-label", `朗讀句子 ${idx + 1}`);
      listenBtn.append("🔊");
      listenBtn.addEventListener("click", () => speakText(sent.text));

      row.appendChild(btn);
      row.appendChild(listenBtn);
      list.appendChild(row);
    });

    layout.appendChild(refBox);
    layout.appendChild(list);
    stage.appendChild(layout);

    const fb = renderFeedbackBox();
    if (fb) stage.appendChild(fb);

    if (step4Solved) {
      const celeb = document.createElement("div");
      celeb.className = "cp-celebration";
      celeb.dataset.conceptCompleted = "true";

      const emoji = document.createElement("div");
      emoji.className = "cp-celebration-emoji";
      emoji.textContent = "🏆🌟🎉";

      const cTitle = document.createElement("h3");
      cTitle.className = "cp-celebration-title";
      cTitle.appendChild(
        renderRubyParts([
          "太厲害了！你學會了「",
          { text: concept.word, chars: concept.chars },
          "」！",
        ])
      );

      const cSub = document.createElement("p");
      cSub.style.margin = "0";
      cSub.style.fontWeight = "800";
      cSub.appendChild(renderRubyText("已經升級成「會使用」囉！"));

      const actions = document.createElement("div");
      actions.className = "cp-footer-actions";
      actions.style.justifyContent = "center";

      const backListBtn = document.createElement("button");
      backListBtn.type = "button";
      backListBtn.className = "cp-btn cp-btn-success";
      backListBtn.dataset.action = "finish-to-list";
      backListBtn.append("📚 ");
      backListBtn.appendChild(renderRubyText("回到概念清單"));
      backListBtn.addEventListener("click", () => {
        stopSpeaking();
        view = "list";
        renderListView();
      });

      const replayBtn = document.createElement("button");
      replayBtn.type = "button";
      replayBtn.className = "cp-btn";
      replayBtn.append("🔄 ");
      replayBtn.appendChild(renderRubyText("再玩一次"));
      replayBtn.addEventListener("click", () => openConcept(concept.id));

      actions.appendChild(backListBtn);
      actions.appendChild(replayBtn);

      // 若還有下一個概念，提供快速跳轉按鈕
      const allItems = (manifest && manifest.concepts) || [];
      const curIdx = allItems.findIndex((i) => i.id === concept.id);
      if (allItems.length > 1) {
        const nextItem = allItems[(curIdx + 1) % allItems.length];
        if (nextItem && nextItem.id !== concept.id) {
          const nextConceptBtn = document.createElement("button");
          nextConceptBtn.type = "button";
          nextConceptBtn.className = "cp-btn cp-btn-primary";
          nextConceptBtn.dataset.nextConceptId = nextItem.id;
          nextConceptBtn.appendChild(renderRubyText("學下一個概念"));
          nextConceptBtn.append(" ➡️");
          nextConceptBtn.addEventListener("click", () => openConcept(nextItem.id));
          actions.appendChild(nextConceptBtn);
        }
      }

      celeb.appendChild(emoji);
      celeb.appendChild(cTitle);
      celeb.appendChild(cSub);
      celeb.appendChild(actions);
      stage.appendChild(celeb);
    }
  }

  async function boot() {
    renderLoading();
    try {
      await loadManifest();
      await preloadAllConcepts();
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
      selectedCategory = "all";
      activeConceptId = null;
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

const controller = createConceptsController();

if (typeof window !== "undefined" && typeof window.registerMode === "function") {
  window.registerMode({
    id: "concepts",
    title: "認識新事物",
    icon: "🌍",
    description: "真實照片生活概念小卡",
    theme: "sky",
    order: 30,
    mount: controller.mount,
    unmount: controller.unmount,
  });
}

export { controller };
