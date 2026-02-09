(function() {
  'use strict';

  document.addEventListener("DOMContentLoaded", () => {
    const input = document.getElementById("sql-input");
    const btnExplain = document.getElementById("btn-explain");
    const btnVisualize = document.getElementById("btn-visualize");
    const btnBoth = document.getElementById("btn-both");
    const explanationEl = document.getElementById("explanation");
    const graphEl = document.getElementById("graph");

    if (!input || !btnExplain || !btnVisualize || !btnBoth || !explanationEl || !graphEl) {
      return;
    }

    // Wait for globals to be available
    function waitForGlobals(callback) {
      if (typeof window.parseSql === 'function' && 
          typeof window.explainSql === 'function' &&
          typeof window.buildMermaidGraph === 'function' &&
          typeof window.renderGraph === 'function') {
        callback();
      } else {
        setTimeout(() => waitForGlobals(callback), 50);
      }
    }

    waitForGlobals(() => {
      function run(mode) {
        const rawSql = input.value || "";
        const parsed = window.parseSql(rawSql);

        explanationEl.textContent = "";
        explanationEl.classList.remove("error");
        graphEl.innerHTML = "";

        if (parsed.error) {
          const err = document.createElement("div");
          err.className = "error";
          err.textContent = parsed.error;
          explanationEl.appendChild(err);
        }

        if (mode === "explain" || mode === "both") {
          explanationEl.textContent = window.explainSql(parsed);
        }

        if (mode === "visualize" || mode === "both") {
          const def = window.buildMermaidGraph(parsed);
          const inner = document.createElement("div");
          graphEl.appendChild(inner);
          window.renderGraph(inner, def);
        }
      }

      btnExplain.addEventListener("click", () => run("explain"));
      btnVisualize.addEventListener("click", () => run("visualize"));
      btnBoth.addEventListener("click", () => run("both"));
    });
  });
})();
