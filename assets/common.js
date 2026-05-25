/* ============================================
   从高中数学到代数几何 — 公共脚本
   KaTeX init, TOC, Progress tracking
   ============================================ */

(function () {
  "use strict";

  /* --- KaTeX Auto-render --- */
  function initKaTeX() {
    if (typeof renderMathInElement === "function") {
      renderMathInElement(document.body, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
        ],
        throwOnError: false,
      });
    } else {
      // Retry once after a short delay if KaTeX hasn't loaded yet
      setTimeout(function () {
        if (typeof renderMathInElement === "function") {
          renderMathInElement(document.body, {
            delimiters: [
              { left: "$$", right: "$$", display: true },
              { left: "$", right: "$", display: false },
            ],
            throwOnError: false,
          });
        }
      }, 500);
    }
  }

  /* --- Auto-generate Table of Contents --- */
  function buildTOC() {
    var tocEl = document.querySelector(".toc ol");
    if (!tocEl) return;

    var headings = document.querySelectorAll(
      "main h2, main h3"
    );
    headings.forEach(function (h, i) {
      if (!h.id) h.id = "section-" + i;
      var li = document.createElement("li");
      if (h.tagName === "H3") li.style.marginLeft = "1.2em";
      var a = document.createElement("a");
      a.href = "#" + h.id;
      a.textContent = h.textContent;
      li.appendChild(a);
      tocEl.appendChild(li);
    });
  }

  /* --- Reading Progress (localStorage) --- */
  var STORAGE_KEY = "ag_tutorial_progress";

  function getProgress() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function markPageRead(pageId) {
    var progress = getProgress();
    progress[pageId] = { read: true, ts: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  }

  function isPageRead(pageId) {
    var progress = getProgress();
    return !!(progress[pageId] && progress[pageId].read);
  }

  /* Mark current page as read when user scrolls to bottom */
  function trackScrollCompletion() {
    var pageId = location.pathname;
    if (isPageRead(pageId)) return;

    var ticking = false;
    window.addEventListener("scroll", function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var scrolled = window.scrollY + window.innerHeight;
        var docHeight = document.documentElement.scrollHeight;
        if (scrolled >= docHeight - 100) {
          markPageRead(pageId);
        }
        ticking = false;
      });
    });
  }

  /* --- Update progress bars on index page --- */
  function updateProgressBars() {
    var bars = document.querySelectorAll(".progress-bar[data-pages]");
    if (!bars.length) return;
    var progress = getProgress();

    bars.forEach(function (bar) {
      var pages = bar.getAttribute("data-pages").split(",").filter(Boolean);
      if (!pages.length) return;
      var readCount = pages.filter(function (p) {
        return progress[p] && progress[p].read;
      }).length;
      var pct = Math.round((readCount / pages.length) * 100);
      var fill = bar.querySelector(".fill");
      if (fill) fill.style.width = pct + "%";
      var label = bar.parentElement.querySelector(".progress-label");
      if (label) label.textContent = readCount + "/" + pages.length;
    });
  }

  /* --- Init on DOMContentLoaded --- */
  document.addEventListener("DOMContentLoaded", function () {
    buildTOC();
    trackScrollCompletion();
    updateProgressBars();
  });

  /* Init KaTeX after auto-render script loads */
  if (document.readyState === "complete") {
    initKaTeX();
  } else {
    window.addEventListener("load", initKaTeX);
  }
})();
