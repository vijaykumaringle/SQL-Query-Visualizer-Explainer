(function() {
  'use strict';

  /**
   * Build a Mermaid `graph LR` representation from the parsed SQL.
   * Works with the fallback heuristic structure in `parseSql`.
   *
   * @param {{ ast: any, normalizedSql: string }} parsed
   * @returns {string} Mermaid graph definition
   */
  window.buildMermaidGraph = function(parsed) {
    const { ast } = parsed;
    if (!ast) {
      return "graph LR\n  A[No graph] --> B[No AST available]";
    }

    if (ast.fallback) {
      const tables = ast.tables || [];
      const joins = ast.joins || [];

      let graph = "graph LR\n";

      // Nodes
      tables.forEach(t => {
        const id = sanitizeId(t.alias || t.name);
        const label = t.alias && t.alias !== t.name ? `${t.name} as ${t.alias}` : t.name;
        graph += `  ${id}["${escapeLabel(label)}"]\n`;
      });

      // Edges - create connections between tables
      if (joins.length > 0) {
        joins.forEach((j, idx) => {
          const leftId = sanitizeId(j.left === "?" ? (tables[0]?.alias || tables[0]?.name || "table1") : j.left);
          const rightId = sanitizeId(j.right);
          const label = j.condition ? escapeLabel(j.condition.substring(0, 25)) : `join ${idx + 1}`;
          graph += `  ${leftId} -->|${label}| ${rightId}\n`;
        });
      } else if (tables.length > 1) {
        // If multiple tables but no explicit joins, connect them sequentially
        for (let i = 0; i < tables.length - 1; i++) {
          const leftId = sanitizeId(tables[i].alias || tables[i].name);
          const rightId = sanitizeId(tables[i + 1].alias || tables[i + 1].name);
          graph += `  ${leftId} --> ${rightId}\n`;
        }
      }

      if (!tables.length && !joins.length) {
        graph += "  A[Query] --> B[No tables detected]\n";
      } else if (tables.length === 1) {
        // Single table, no connections needed
      }

      return graph;
    }

    // If you hook in a richer AST from pg-query-parser, translate it here.
    return "graph LR\n  A[SQL] --> B[pg-query-parser AST integration not implemented yet]";
  };

  function sanitizeId(name) {
    return String(name || "node")
      .replace(/[^a-zA-Z0-9_]/g, "_")
      .replace(/^(\d)/, "_$1");
  }

  function escapeLabel(label) {
    return String(label || "")
      .replace(/"/g, '\\"')
      .replace(/\n/g, " ");
  }

  /**
   * Inject Mermaid script into the page if it isn't already present.
   * Returns a Promise that resolves with the global `mermaid` object (or null).
   */
  window.ensureMermaidLoaded = function() {
    return new Promise(resolve => {
      if (window.mermaid) {
        resolve(window.mermaid);
        return;
      }

      const existing = document.querySelector('script[data-sqlve-mermaid="1"]');
      if (existing) {
        existing.addEventListener("load", () => resolve(window.mermaid || null));
        existing.addEventListener("error", () => resolve(null));
        return;
      }

      const script = document.createElement("script");
      script.src = chrome.runtime.getURL("vendor/mermaid.min.js");
      script.async = true;
      script.dataset.sqlveMermaid = "1";
      script.onload = () => {
        if (window.mermaid && typeof window.mermaid.initialize === "function") {
          window.mermaid.initialize({ startOnLoad: false, theme: "dark" });
        }
        resolve(window.mermaid || null);
      };
      script.onerror = () => resolve(null);
      (document.head || document.documentElement).appendChild(script);
    });
  };

  /**
   * Render a Mermaid graph into a container element.
   * If Mermaid is not available, we just show the graph text in a <pre>.
   *
   * @param {HTMLElement} container
   * @param {string} graphDefinition
   */
  window.renderGraph = async function(container, graphDefinition) {
    if (!container) return;
    const mermaid = await window.ensureMermaidLoaded();
    if (!mermaid || typeof mermaid.render !== "function") {
      container.innerHTML = "";
      const pre = document.createElement("pre");
      pre.textContent = graphDefinition;
      container.appendChild(pre);
      return;
    }

    try {
      const id = "sqlve_graph_" + Math.random().toString(36).slice(2);
      const { svg } = await mermaid.render(id, graphDefinition);
      container.innerHTML = svg;
    } catch (e) {
      container.innerHTML = "";
      const pre = document.createElement("pre");
      pre.textContent =
        "Failed to render Mermaid diagram. Falling back to raw definition:\n\n" +
        graphDefinition;
      container.appendChild(pre);
    }
  };
})();
