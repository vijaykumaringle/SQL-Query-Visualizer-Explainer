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

      // Create a map of table aliases/names to their full table info for quick lookup
      const tableMap = new Map();
      tables.forEach(t => {
        const alias = t.alias || t.name.split('.').pop();
        const name = t.name;
        tableMap.set(alias.toLowerCase(), t);
        tableMap.set(name.toLowerCase(), t);
        // Also add the last part of schema.table names
        if (name.includes('.')) {
          const lastPart = name.split('.').pop();
          tableMap.set(lastPart.toLowerCase(), t);
        }
      });

      // Helper to find table by alias or name
      function findTable(identifier) {
        if (!identifier || identifier === "?") return null;
        const key = identifier.toLowerCase();
        return tableMap.get(key) || null;
      }

      // Helper to get sanitized ID for a table
      function getTableId(table) {
        if (!table) return null;
        return sanitizeId(table.alias || table.name.split('.').pop());
      }

      // Nodes - create nodes for all tables
      tables.forEach(t => {
        const id = getTableId(t);
        const displayName = t.name.split('.').pop(); // Show just table name, not schema
        const label = t.alias && t.alias !== displayName ? `${displayName} as ${t.alias}` : displayName;
        graph += `  ${id}["${escapeLabel(label)}"]\n`;
      });

      // Edges - create connections between tables
      if (joins.length > 0) {
        joins.forEach((j, idx) => {
          // Try to find the left table
          let leftTable = findTable(j.left);
          if (!leftTable && tables.length > 0) {
            // Fallback to first table if left not found
            leftTable = tables[0];
          }
          
          // Try to find the right table
          let rightTable = findTable(j.right);
          
          if (leftTable && rightTable) {
            const leftId = getTableId(leftTable);
            const rightId = getTableId(rightTable);
            
            // Only create edge if nodes are different
            if (leftId !== rightId) {
              const label = j.condition ? escapeLabel(j.condition.substring(0, 30)) : `join ${idx + 1}`;
              graph += `  ${leftId} -->|${label}| ${rightId}\n`;
            }
          } else if (rightTable) {
            // Right table found but left not found - connect to first table
            const leftId = tables.length > 0 ? getTableId(tables[0]) : "table1";
            const rightId = getTableId(rightTable);
            const label = j.condition ? escapeLabel(j.condition.substring(0, 30)) : `join ${idx + 1}`;
            graph += `  ${leftId} -->|${label}| ${rightId}\n`;
          }
        });
      } else if (tables.length > 1) {
        // If multiple tables but no explicit joins, connect them sequentially
        for (let i = 0; i < tables.length - 1; i++) {
          const leftId = getTableId(tables[i]);
          const rightId = getTableId(tables[i + 1]);
          if (leftId && rightId && leftId !== rightId) {
            graph += `  ${leftId} --> ${rightId}\n`;
          }
        }
      }

      if (!tables.length && !joins.length) {
        graph += "  A[Query] --> B[No tables detected]\n";
      } else if (tables.length === 1) {
        // Single table, no connections needed - graph already has the node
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
