// Audrey繪本學堂 — 空白 Stub 模式工廠 (M0)
// 供 Engineer B 與 QA 測試 registerMode({ id, title, icon, mount, unmount }) 與進出生命週期。

(function (global) {
  "use strict";

  function createStubMode(overrides) {
    const opts = overrides && typeof overrides === "object" ? overrides : {};
    const stats = {
      mountCount: 0,
      unmountCount: 0,
      lastContainer: null,
      lastContext: null,
      isMounted: false,
    };

    const modeDef = {
      id: opts.id || "stub-demo",
      title: opts.title || "開發測試模式",
      icon: opts.icon || "🧪",
      description: opts.description || "驗證模式註冊與進出",
      theme: opts.theme || "sun",
      order: typeof opts.order === "number" ? opts.order : 99,
      stats,
      mount(container, ctx) {
        stats.mountCount += 1;
        stats.lastContainer = container || null;
        stats.lastContext = ctx || null;
        stats.isMounted = true;

        if (!container) return;

        const card = document.createElement("div");
        card.className = "mode-placeholder-card stub-mode-card";
        card.dataset.stubId = modeDef.id;

        const iconEl = document.createElement("div");
        iconEl.className = "mode-placeholder-icon";
        iconEl.textContent = modeDef.icon;

        const titleEl = document.createElement("h2");
        titleEl.className = "mode-placeholder-title";
        titleEl.textContent = modeDef.title;

        const descEl = document.createElement("p");
        descEl.className = "mode-placeholder-desc";
        descEl.textContent = `Stub 模式掛載成功（mount #${stats.mountCount}）。`;

        const exitBtn = document.createElement("button");
        exitBtn.type = "button";
        exitBtn.className = "big-cta-btn stub-exit-btn";
        exitBtn.textContent = "⬅️ 返回首頁";
        exitBtn.addEventListener("click", () => {
          if (ctx && typeof ctx.exit === "function") {
            ctx.exit();
          }
        });

        card.appendChild(iconEl);
        card.appendChild(titleEl);
        card.appendChild(descEl);
        card.appendChild(exitBtn);
        container.appendChild(card);

        if (typeof opts.onMount === "function") {
          opts.onMount(container, ctx, stats);
        }
      },
      unmount() {
        stats.unmountCount += 1;
        stats.isMounted = false;
        if (typeof opts.onUnmount === "function") {
          opts.onUnmount(stats);
        }
      },
    };

    return modeDef;
  }

  function registerStubMode(overrides) {
    if (typeof global.registerMode !== "function") {
      throw new Error("AudreyStubMode: window.registerMode is not available");
    }
    const stub = createStubMode(overrides);
    global.registerMode(stub);
    return stub;
  }

  global.AudreyStubMode = {
    createStubMode,
    registerStubMode,
  };

  // Auto-register a demo stub button only when URL query includes ?stub=1
  try {
    if (
      typeof global.location !== "undefined" &&
      typeof URLSearchParams === "function" &&
      new URLSearchParams(global.location.search).get("stub") === "1"
    ) {
      registerStubMode();
    }
  } catch (_) {}
})(typeof window !== "undefined" ? window : globalThis);
