// Audrey繪本學堂 — 首頁模式選單與模式註冊系統 (M0)
// 提供 window.registerMode({ id, title, icon, mount, unmount }) 與 window.AudreyHome

(function (global) {
  "use strict";

  const BUILTIN_MODE_DEFAULTS = [
    {
      id: "storybook",
      title: "繪本課",
      icon: "📖",
      description: "每日注音與數學有聲繪本",
      theme: "pink",
      order: 10,
      builtin: true,
      isPlaceholder: false,
    },
    {
      id: "math",
      title: "數學練習",
      icon: "🧮",
      description: "5 題一回・10～20 加減挑戰",
      theme: "mint",
      order: 20,
      builtin: true,
      isPlaceholder: true,
    },
    {
      id: "concepts",
      title: "認識新事物",
      icon: "🌍",
      description: "真實照片生活概念小卡",
      theme: "sky",
      order: 30,
      builtin: true,
      isPlaceholder: true,
    },
    {
      id: "narrative",
      title: "看圖說故事",
      icon: "🖼️",
      description: "5 階梯看圖說完整句",
      theme: "lavender",
      order: 40,
      builtin: true,
      isPlaceholder: true,
    },
  ];

  const BUILTIN_MAP = new Map(BUILTIN_MODE_DEFAULTS.map((item) => [item.id, item]));
  const VALID_THEMES = new Set(["pink", "mint", "sky", "lavender", "sun", "coral"]);

  function createPlaceholderMode(meta) {
    let mountedEl = null;
    return {
      id: meta.id,
      title: meta.title,
      icon: meta.icon,
      description: meta.description,
      theme: meta.theme,
      order: meta.order,
      builtin: true,
      isPlaceholder: true,
      mount(container, ctx) {
        const card = document.createElement("div");
        card.className = "mode-placeholder-card";
        card.dataset.modeId = meta.id;

        const emoji = document.createElement("div");
        emoji.className = "mode-placeholder-icon";
        emoji.textContent = meta.icon;

        const heading = document.createElement("h2");
        heading.className = "mode-placeholder-title";
        heading.textContent = `${meta.title}（準備中）`;

        const desc = document.createElement("p");
        desc.className = "mode-placeholder-desc";
        desc.textContent = "這個學習模式正在打造中，很快就會和 Audrey 見面喔！";

        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "big-cta-btn mode-placeholder-back";
        backBtn.textContent = "🏠 先回首頁玩繪本";
        backBtn.addEventListener("click", () => {
          if (ctx && typeof ctx.exit === "function") {
            ctx.exit();
          }
        });

        card.appendChild(emoji);
        card.appendChild(heading);
        card.appendChild(desc);
        card.appendChild(backBtn);
        container.appendChild(card);
        mountedEl = card;
      },
      unmount() {
        if (mountedEl && mountedEl.parentNode) {
          mountedEl.parentNode.removeChild(mountedEl);
        }
        mountedEl = null;
      },
    };
  }

  function createHomeManager() {
    const registry = new Map();
    let customOrderCounter = 100;
    let activeModeId = "storybook";
    let activeExternalMode = null;
    let initialized = false;

    const refs = {
      menuGrid: null,
      modeScreen: null,
      modeHost: null,
      modeActiveTitle: null,
      modeBackBtn: null,
    };

    const hooks = {
      onEnterModeScreen: null,
      onExitModeScreen: null,
      onSelectStorybook: null,
    };

    // Seed built-in 4 slots
    BUILTIN_MODE_DEFAULTS.forEach((meta) => {
      if (meta.id === "storybook") {
        registry.set("storybook", {
          id: meta.id,
          title: meta.title,
          icon: meta.icon,
          description: meta.description,
          theme: meta.theme,
          order: meta.order,
          builtin: true,
          isPlaceholder: false,
          mount: function () {},
          unmount: function () {},
        });
      } else {
        registry.set(meta.id, createPlaceholderMode(meta));
      }
    });

    function resolveDomRefs() {
      if (typeof document === "undefined") return;
      refs.menuGrid = refs.menuGrid || document.getElementById("modeMenuGrid");
      refs.modeScreen = refs.modeScreen || document.getElementById("modeScreen");
      refs.modeHost = refs.modeHost || document.getElementById("modeHost");
      refs.modeActiveTitle = refs.modeActiveTitle || document.getElementById("modeActiveTitle");
      refs.modeBackBtn = refs.modeBackBtn || document.getElementById("modeBackBtn");
    }

    function getSortedModes() {
      return Array.from(registry.values()).sort((a, b) => a.order - b.order);
    }

    function validateModeDef(def) {
      if (!def || typeof def !== "object") {
        throw new Error("registerMode: mode definition object is required");
      }
      const id = typeof def.id === "string" ? def.id.trim() : "";
      const title = typeof def.title === "string" ? def.title.trim() : "";
      if (!id) {
        throw new Error("registerMode: mode.id must be a non-empty string");
      }
      if (!title) {
        throw new Error(`registerMode(${id}): mode.title must be a non-empty string`);
      }
      if (typeof def.mount !== "function") {
        throw new Error(`registerMode(${id}): mode.mount must be a function`);
      }
      if (typeof def.unmount !== "function") {
        throw new Error(`registerMode(${id}): mode.unmount must be a function`);
      }
      return { id, title };
    }

    function registerMode(def) {
      const { id, title } = validateModeDef(def);
      const builtinMeta = BUILTIN_MAP.get(id);
      const prev = registry.get(id);

      const theme = VALID_THEMES.has(def.theme)
        ? def.theme
        : builtinMeta
          ? builtinMeta.theme
          : prev && VALID_THEMES.has(prev.theme)
            ? prev.theme
            : "sun";

      const order =
        typeof def.order === "number" && Number.isFinite(def.order)
          ? def.order
          : builtinMeta
            ? builtinMeta.order
            : prev
              ? prev.order
              : customOrderCounter++;

      const record = {
        id,
        title,
        icon: typeof def.icon === "string" && def.icon.trim() ? def.icon.trim() : builtinMeta ? builtinMeta.icon : "✨",
        description:
          typeof def.description === "string"
            ? def.description
            : builtinMeta
              ? builtinMeta.description
              : "點擊進入模式",
        theme,
        order,
        builtin: Boolean(builtinMeta),
        isPlaceholder: Boolean(def.isPlaceholder),
        mount: def.mount,
        unmount: def.unmount,
      };

      registry.set(id, record);
      renderMenu();
      return getModeSummary(record);
    }

    function getModeSummary(record) {
      return {
        id: record.id,
        title: record.title,
        icon: record.icon,
        description: record.description,
        theme: record.theme,
        order: record.order,
        builtin: record.builtin,
        isPlaceholder: record.isPlaceholder,
      };
    }

    function unregisterMode(id) {
      if (!id || !registry.has(id)) return false;
      if (activeExternalMode && activeExternalMode.id === id) {
        exitMode();
      }
      if (BUILTIN_MAP.has(id)) {
        const meta = BUILTIN_MAP.get(id);
        if (id === "storybook") {
          registry.set("storybook", {
            id: meta.id,
            title: meta.title,
            icon: meta.icon,
            description: meta.description,
            theme: meta.theme,
            order: meta.order,
            builtin: true,
            isPlaceholder: false,
            mount: function () {},
            unmount: function () {},
          });
        } else {
          registry.set(id, createPlaceholderMode(meta));
        }
      } else {
        registry.delete(id);
      }
      renderMenu();
      return true;
    }

    function unmountActiveExternalMode() {
      if (!activeExternalMode) return false;
      const modeToUnmount = activeExternalMode;
      activeExternalMode = null;
      activeModeId = "storybook";
      try {
        modeToUnmount.unmount();
      } catch (err) {
        if (typeof console !== "undefined" && console.error) {
          console.error(`AudreyHome: unmount failed for mode "${modeToUnmount.id}"`, err);
        }
      }
      resolveDomRefs();
      if (refs.modeHost) {
        refs.modeHost.innerHTML = "";
        refs.modeHost.removeAttribute("data-active-mode");
      }
      return true;
    }

    function openMode(id) {
      const mode = registry.get(id);
      if (!mode) {
        throw new Error(`AudreyHome.openMode: unknown mode "${id}"`);
      }

      if (id === "storybook") {
        const wasExternal = Boolean(activeExternalMode);
        unmountActiveExternalMode();
        activeModeId = "storybook";
        renderMenu();
        if (wasExternal) {
          if (typeof hooks.onExitModeScreen === "function") {
            hooks.onExitModeScreen();
          } else if (refs.modeScreen) {
            refs.modeScreen.classList.add("hidden");
          }
        }
        if (typeof hooks.onSelectStorybook === "function") {
          hooks.onSelectStorybook();
        }
        return true;
      }

      // Unmount previous external mode before mounting new one
      if (activeExternalMode) {
        unmountActiveExternalMode();
      }

      resolveDomRefs();
      activeModeId = mode.id;
      activeExternalMode = mode;

      if (refs.modeActiveTitle) {
        refs.modeActiveTitle.textContent = `${mode.icon} ${mode.title}`;
      }
      if (refs.modeHost) {
        refs.modeHost.innerHTML = "";
        refs.modeHost.dataset.activeMode = mode.id;
      }

      if (typeof hooks.onEnterModeScreen === "function") {
        hooks.onEnterModeScreen(mode);
      } else if (refs.modeScreen) {
        refs.modeScreen.classList.remove("hidden");
      }

      const ctx = {
        modeId: mode.id,
        progress: global.AudreyProgress || null,
        exit: exitMode,
        goHome: exitMode,
        openMode,
      };

      mode.mount(refs.modeHost, ctx);
      renderMenu();
      return true;
    }

    function exitMode() {
      const hadExternal = unmountActiveExternalMode();
      activeModeId = "storybook";
      renderMenu();
      if (typeof hooks.onExitModeScreen === "function") {
        hooks.onExitModeScreen();
      } else if (refs.modeScreen) {
        refs.modeScreen.classList.add("hidden");
      }
      return hadExternal;
    }

    function ensureUnmounted() {
      const didUnmount = unmountActiveExternalMode();
      if (didUnmount) {
        renderMenu();
      }
      return didUnmount;
    }

    function renderMenu() {
      resolveDomRefs();
      if (!refs.menuGrid) return;

      const modes = getSortedModes();
      refs.menuGrid.innerHTML = "";

      modes.forEach((mode) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `mode-card mode-theme-${mode.theme}`;
        if (mode.id === activeModeId) {
          btn.classList.add("is-active");
          btn.setAttribute("aria-current", "page");
        }
        if (mode.isPlaceholder) {
          btn.classList.add("is-placeholder");
        }
        btn.dataset.modeId = mode.id;

        const iconEl = document.createElement("span");
        iconEl.className = "mode-card-icon";
        iconEl.setAttribute("aria-hidden", "true");
        iconEl.textContent = mode.icon;

        const titleEl = document.createElement("span");
        titleEl.className = "mode-card-title";
        titleEl.textContent = mode.title;

        const descEl = document.createElement("span");
        descEl.className = "mode-card-desc";
        descEl.textContent = mode.description || "";

        btn.appendChild(iconEl);
        btn.appendChild(titleEl);
        if (mode.description) {
          btn.appendChild(descEl);
        }

        if (mode.isPlaceholder) {
          const badge = document.createElement("span");
          badge.className = "mode-card-badge";
          badge.textContent = "準備中";
          btn.appendChild(badge);
        }

        btn.addEventListener("click", () => openMode(mode.id));
        refs.menuGrid.appendChild(btn);
      });
    }

    function init(options) {
      const opts = options && typeof options === "object" ? options : {};
      if (opts.menuGrid) refs.menuGrid = opts.menuGrid;
      if (opts.modeScreen) refs.modeScreen = opts.modeScreen;
      if (opts.modeHost) refs.modeHost = opts.modeHost;
      if (opts.modeActiveTitle) refs.modeActiveTitle = opts.modeActiveTitle;
      if (opts.modeBackBtn) refs.modeBackBtn = opts.modeBackBtn;

      if (typeof opts.onEnterModeScreen === "function") {
        hooks.onEnterModeScreen = opts.onEnterModeScreen;
      }
      if (typeof opts.onExitModeScreen === "function") {
        hooks.onExitModeScreen = opts.onExitModeScreen;
      }
      if (typeof opts.onSelectStorybook === "function") {
        hooks.onSelectStorybook = opts.onSelectStorybook;
      }

      resolveDomRefs();

      if (!initialized && refs.modeBackBtn) {
        refs.modeBackBtn.addEventListener("click", () => {
          exitMode();
        });
      }
      initialized = true;
      renderMenu();
    }

    return {
      init,
      registerMode,
      unregisterMode,
      getModes: function () {
        return getSortedModes().map(getModeSummary);
      },
      getActiveModeId: function () {
        return activeModeId;
      },
      openMode,
      exitMode,
      ensureUnmounted,
      renderMenu,
      createManager: createHomeManager,
    };
  }

  const defaultHome = createHomeManager();
  global.AudreyHome = defaultHome;
  global.registerMode = defaultHome.registerMode;
})(typeof window !== "undefined" ? window : globalThis);
