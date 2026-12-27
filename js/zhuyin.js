// Audrey繪本學堂 — 共用台灣直排注音（右側注音）渲染工具
// 繪本課（app.js）與概念小卡（js/concepts/）共用同一套 parseZhuyin / buildZhuyinEl 與 style.css .zy-* 樣式

(function (global) {
  "use strict";

  const CLOSING_PUNCT_RE = /[，。！？、；：」』）”’…]/;

  /**
   * 解析單字注音字串，支援一、二、三、四聲與輕聲（前綴 ˙ㄉㄜ 或後綴 ㄉㄜ˙）
   * @param {string} z
   * @returns {{ neutral: boolean, symbols: string[], tone: string } | null}
   */
  function parseZhuyin(z) {
    if (!z) return null;
    let neutral = false;
    let tone = "";
    let body = String(z).trim();
    if (!body) return null;
    if (body.startsWith("˙")) {
      neutral = true;
      body = body.slice(1);
    } else if (body.endsWith("˙")) {
      neutral = true;
      body = body.slice(0, -1);
    }
    const last = body[body.length - 1];
    if (last === "ˊ" || last === "ˇ" || last === "ˋ") {
      tone = last;
      body = body.slice(0, -1);
    }
    return { neutral, symbols: body.split(""), tone };
  }

  /**
   * 建立台灣直排右側注音 DOM 節點（.zy-unit / .zy-punct）
   * @param {{ c: string, z?: string }} item
   * @param {number} [idx]
   * @param {{ onCharClick?: (item: {c: string, z?: string}, idx: number, unit: HTMLElement, ev: MouseEvent) => void }} [options]
   * @returns {HTMLSpanElement}
   */
  function buildZhuyinEl(item, idx, options) {
    const z = typeof item?.z === "string" ? item.z.trim() : "";
    const parsed = z ? parseZhuyin(z) : null;
    if (!parsed) {
      const p = document.createElement("span");
      p.className = "zy-punct";
      p.textContent = item.c;
      return p;
    }

    const unit = document.createElement("span");
    unit.className = "zy-unit";
    if (idx !== undefined && idx !== null) {
      unit.dataset.charIndex = String(idx);
    }

    const ch = document.createElement("span");
    ch.className = "zy-char";
    ch.textContent = item.c;
    unit.appendChild(ch);

    const bpmf = document.createElement("span");
    bpmf.className = "zy-bpmf";

    const stack = document.createElement("span");
    stack.className = "zy-stack";
    if (parsed.neutral) {
      const n = document.createElement("span");
      n.className = "zy-neutral";
      n.textContent = "˙";
      stack.appendChild(n);
    }
    parsed.symbols.forEach((sym) => {
      const s = document.createElement("span");
      s.textContent = sym;
      stack.appendChild(s);
    });
    bpmf.appendChild(stack);

    if (parsed.tone) {
      const t = document.createElement("span");
      t.className = "zy-tone";
      t.textContent = parsed.tone;
      bpmf.appendChild(t);
    }

    unit.appendChild(bpmf);

    if (options && typeof options.onCharClick === "function") {
      unit.addEventListener("click", (ev) => {
        options.onCharClick(item, idx, unit, ev);
      });
    }

    return unit;
  }

  /**
   * 將單字節點附加到容器，並將後置標點與前一字以 .zy-glue 黏合避免孤立換行
   */
  function appendZhuyinEl(container, item, idx, options) {
    const el = buildZhuyinEl(item, idx, options);
    const hasZhuyin = typeof item?.z === "string" && item.z.trim().length > 0;
    const prev = container.lastElementChild;
    if (prev && !hasZhuyin && CLOSING_PUNCT_RE.test(item.c)) {
      let glue = prev;
      if (!prev.classList.contains("zy-glue")) {
        glue = document.createElement("span");
        glue.className = "zy-glue";
        container.replaceChild(glue, prev);
        glue.appendChild(prev);
      }
      glue.appendChild(el);
    } else {
      container.appendChild(el);
    }
    return el;
  }

  const api = {
    CLOSING_PUNCT_RE,
    parseZhuyin,
    buildZhuyinEl,
    appendZhuyinEl,
  };

  global.AudreyZhuyin = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
