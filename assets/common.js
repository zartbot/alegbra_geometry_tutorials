/* =========================================================
 *  common.js  ·  公共脚本
 *  - KaTeX 全局渲染（含 SVG <text> → foreignObject 转换）
 *  - 进度管理（localStorage）
 *  - 折叠组件增强
 * ========================================================= */
(function () {
  "use strict";

  /* ---------------------------------------------------------
   * 1. KaTeX 渲染流水线
   * ------------------------------------------------------- */
  function svgTextToForeignObject() {
    var SVG_NS = "http://www.w3.org/2000/svg";
    var XHTML_NS = "http://www.w3.org/1999/xhtml";

    document.querySelectorAll("svg text").forEach(function (textEl) {
      if (!/\$[^$]+\$/.test(textEl.textContent)) return;

      var fo = document.createElementNS(SVG_NS, "foreignObject");
      var x = parseFloat(textEl.getAttribute("x") || 0);
      var y = parseFloat(textEl.getAttribute("y") || 0);

      fo.setAttribute("x", x - 5);
      fo.setAttribute("y", y - 20);
      fo.setAttribute("width", Math.max(textEl.textContent.length * 12, 60));
      fo.setAttribute("height", "40");

      var fill = textEl.getAttribute("fill") || "#2C3E50";
      var div = document.createElement("div");
      div.setAttribute("xmlns", XHTML_NS);
      div.style.fontSize = (textEl.getAttribute("font-size") || "14") + "px";
      div.style.color = fill;

      // KaTeX 不继承 CSS color；把 $...$ 公式自动用 \textcolor 包装到 fill 颜色
      // 仅支持 KaTeX 能识别的色值：#hex 与命名色（如 red）；其它（var/rgb/currentColor）跳过
      var katexColor = null;
      if (/^#[0-9a-fA-F]{3,8}$/.test(fill)) {
        katexColor = fill.slice(1).toLowerCase();
      } else if (
        /^[a-zA-Z]+$/.test(fill) &&
        fill.toLowerCase() !== "currentcolor"
      ) {
        katexColor = fill.toLowerCase();
      }

      var raw = textEl.textContent.trim();
      if (katexColor) {
        raw = raw.replace(/\$([^$]+?)\$/g, function (_, body) {
          if (/\\textcolor|\\color/.test(body)) return "$" + body + "$";
          return "$\\textcolor{" + katexColor + "}{" + body + "}$";
        });
      }
      div.textContent = raw;

      fo.appendChild(div);
      textEl.parentNode.replaceChild(fo, textEl);
    });
  }

  function runKatexAutoRender() {
    if (typeof renderMathInElement === "undefined") return;
    renderMathInElement(document.body, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "\\[", right: "\\]", display: true },
        { left: "$", right: "$", display: false },
        { left: "\\(", right: "\\)", display: false },
      ],
      throwOnError: false,
      strict: "ignore",
    });
  }

  function fallbackRenderForeignObject() {
    if (typeof katex === "undefined") return;
    document.querySelectorAll("foreignObject div").forEach(function (div) {
      if (!/\$[^$]+\$/.test(div.textContent)) return;
      var text = div.textContent;
      div.innerHTML = text.replace(/\$([^$]+)\$/g, function (match, formula) {
        try {
          return katex.renderToString(formula, { throwOnError: false });
        } catch (e) {
          return match;
        }
      });
    });
  }

  /* ---------------------------------------------------------
   * 2. 进度管理（localStorage）
   * ------------------------------------------------------- */
  var STORAGE_KEY = "ag_tutorial_progress";

  function readStore() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      var data = JSON.parse(raw);
      return data && typeof data === "object" ? data : {};
    } catch (e) {
      return {};
    }
  }
  function writeStore(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      /* quota exceeded or disabled */
    }
  }

  var ProgressManager = {
    /** 获取某 Phase 的完成百分比（0–100） */
    getProgress: function (phaseId) {
      var store = readStore();
      var entry = store[phaseId];
      if (!entry) return 0;
      if (typeof entry.percent === "number") return entry.percent;
      // 兼容仅有 pages 列表的场景
      if (entry.totalPages && entry.completedPages) {
        return Math.round(
          (entry.completedPages.length / entry.totalPages) * 100,
        );
      }
      return 0;
    },

    /** 直接设置百分比 */
    setProgress: function (phaseId, percent) {
      var store = readStore();
      var entry = store[phaseId] || {};
      entry.percent = Math.max(0, Math.min(100, Math.round(percent)));
      entry.updatedAt = Date.now();
      store[phaseId] = entry;
      writeStore(store);
      this._reflectToDOM(phaseId, entry.percent);
    },

    /** 标记某页面完成；可传 totalPages 用于自动算百分比 */
    markPageComplete: function (phaseId, pageId, totalPages) {
      var store = readStore();
      var entry = store[phaseId] || { completedPages: [] };
      entry.completedPages = entry.completedPages || [];
      if (entry.completedPages.indexOf(pageId) === -1) {
        entry.completedPages.push(pageId);
      }
      if (totalPages) entry.totalPages = totalPages;
      if (entry.totalPages) {
        entry.percent = Math.round(
          (entry.completedPages.length / entry.totalPages) * 100,
        );
      }
      entry.updatedAt = Date.now();
      store[phaseId] = entry;
      writeStore(store);
      this._reflectToDOM(phaseId, entry.percent || 0);
    },

    /** 总体进度：所有已知 Phase 的简单平均 */
    getOverallProgress: function () {
      var store = readStore();
      var ids = Object.keys(store);
      if (!ids.length) return 0;
      var sum = ids.reduce(function (acc, id) {
        return acc + (store[id].percent || 0);
      }, 0);
      return Math.round(sum / ids.length);
    },

    /** 清空所有进度（调试用） */
    reset: function () {
      writeStore({});
    },

    _reflectToDOM: function (phaseId, percent) {
      var card = document.querySelector('[data-phase-id="' + phaseId + '"]');
      if (!card) return;
      var bar = card.querySelector(".progress__bar");
      var label = card.querySelector(".phase-card__progress-label .pct");
      if (bar) bar.style.width = percent + "%";
      if (label) label.textContent = percent + "%";
    },
  };

  /** 将所有已存进度回填 DOM */
  function hydrateProgressUI() {
    var store = readStore();
    document.querySelectorAll("[data-phase-id]").forEach(function (card) {
      var id = card.getAttribute("data-phase-id");
      var percent = (store[id] && store[id].percent) || 0;
      ProgressManager._reflectToDOM(id, percent);
    });

    var overallEl = document.querySelector("[data-overall-progress]");
    if (overallEl)
      overallEl.textContent = ProgressManager.getOverallProgress() + "%";
  }

  /* ---------------------------------------------------------
   * 3. 折叠组件增强（details / summary）
   * ------------------------------------------------------- */
  function initCollapsible() {
    document.querySelectorAll("details[data-remember]").forEach(function (det) {
      var key = "ag_details_" + det.getAttribute("data-remember");
      try {
        var saved = localStorage.getItem(key);
        if (saved === "open") det.setAttribute("open", "");
        if (saved === "closed") det.removeAttribute("open");
      } catch (e) {
        /* ignore */
      }

      det.addEventListener("toggle", function () {
        try {
          localStorage.setItem(key, det.open ? "open" : "closed");
        } catch (e) {
          /* ignore */
        }
      });
    });

    // 提供 [data-toggle-all] 按钮：全部展开/折叠
    document.querySelectorAll("[data-toggle-all]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var scope = btn.getAttribute("data-toggle-all") === "open";
        document.querySelectorAll("details").forEach(function (d) {
          if (scope) d.setAttribute("open", "");
          else d.removeAttribute("open");
        });
      });
    });
  }

  /* ---------------------------------------------------------
   * 4. 路线图节点点击平滑跳转（兼容 SVG <a> 与 data-target）
   * ------------------------------------------------------- */
  function initRoadmapNav() {
    document.querySelectorAll("[data-target]").forEach(function (el) {
      el.addEventListener("click", function (e) {
        var sel = el.getAttribute("data-target");
        var target = document.querySelector(sel);
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        target.classList.add("is-flash");
        setTimeout(function () {
          target.classList.remove("is-flash");
        }, 1200);
      });
    });
  }

  /* ---------------------------------------------------------
   * 5. SVG 图解标题改造
   *    原模式：<h3>图解：xx</h3><svg>...</svg>
   *    新模式：<svg>...</svg><figcaption>图 X.Y · xx</figcaption>
   *    X = 当前 h2 序号，Y = 该节内 SVG 序号
   * ------------------------------------------------------- */
  function enhanceSvgCaptions() {
    var nodes = document.querySelectorAll("main *, body > *");
    var h2Index = 0;
    var figIndex = 0;
    var processed = new WeakSet();

    Array.prototype.forEach.call(nodes, function (el) {
      var tag = el.tagName.toLowerCase();
      if (processed.has(el)) return;

      if (tag === "h2") {
        h2Index++;
        figIndex = 0;
        return;
      }
      // h3 / h4 紧邻 svg 才处理
      if (tag !== "h3" && tag !== "h4") return;
      var next = el.nextElementSibling;
      if (!next || next.tagName.toLowerCase() !== "svg") return;

      figIndex++;
      // 如果在任何 h2 之前的 svg（较罕见），节号退为 0
      var num = (h2Index > 0 ? h2Index : 0) + "." + figIndex;

      // 提取原文本，去除 “图解:/图解 N:/Figure N:/Fig.”等多种前缀
      // 同时把内部连续空白（含换行/缩进）压缩为单个空格——
      // 防止跨行 h3 中的 KaTeX 公式被换行符打断
      var origText = (el.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^\s*图解\s*\d*\s*[:：]\s*/, "")
        .replace(/^\s*figure\s*\d*\s*[:：]\s*/i, "")
        .replace(/^\s*fig\.\s*\d*\s*[:：]?\s*/i, "");

      // 构造 figcaption
      var cap = document.createElement("figcaption");
      cap.className = "svg-caption";
      var spanNum = document.createElement("span");
      spanNum.className = "svg-caption__num";
      spanNum.textContent = "图 " + num;
      var spanTitle = document.createElement("span");
      spanTitle.className = "svg-caption__title";
      spanTitle.textContent = origText;
      cap.appendChild(spanNum);
      cap.appendChild(spanTitle);

      // 插入到 svg 后面
      next.parentNode.insertBefore(cap, next.nextSibling);
      // 隐藏原 h3（保留 DOM，仅不渲染）
      el.style.display = "none";
      el.setAttribute("data-converted-to-figcaption", "true");
      processed.add(el);
      processed.add(cap);
    });
  }

  /* ---------------------------------------------------------
   * 启动
   * ------------------------------------------------------- */
  window.addEventListener("DOMContentLoaded", function () {
    // ① SVG 图解标题 → figcaption（必须在 KaTeX 之前，以便公式迷你渲染）
    enhanceSvgCaptions();
    // ② SVG <text> 转 foreignObject —— 必须先于 KaTeX
    svgTextToForeignObject();
    // ③ 全局 KaTeX 自动渲染
    runKatexAutoRender();
    // ④ 兜底：foreignObject 内残留的 $...$
    fallbackRenderForeignObject();

    // UI 增强
    hydrateProgressUI();
    initCollapsible();
    initRoadmapNav();
  });

  // 暴露到全局
  window.ProgressManager = ProgressManager;
})();
