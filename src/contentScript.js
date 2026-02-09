(function() {
  'use strict';

  // Ensure dependencies are loaded
  if (typeof window.looksLikeSql !== 'function' || 
      typeof window.parseSql !== 'function' || 
      typeof window.explainSql !== 'function') {
    console.error('SQL Visualizer: sqlParser.js not loaded');
    return;
  }

  if (typeof window.buildMermaidGraph !== 'function' || 
      typeof window.renderGraph !== 'function') {
    console.error('SQL Visualizer: visualizer.js not loaded');
    return;
  }

  /**
   * Entry point: scan page for SQL code blocks and attach controls.
   */
  function initSqlVisualizer() {
    tryAttachToExistingBlocks();

    // On GitHub/Bitbucket, content for PRs and diffs is often dynamically loaded.
    // Use a MutationObserver to catch new code blocks.
    const observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          tryAttachToExistingBlocks(node);
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  /**
   * Scan within a root element for code blocks that are likely SQL.
   * @param {ParentNode} [root=document]
   */
  function tryAttachToExistingBlocks(root = document) {
    // GitHub code blocks in diffs and files are typically <pre><code>...</code></pre>
    const codeBlocks = root.querySelectorAll("pre > code, code, .blob-code-inner");
    codeBlocks.forEach(codeEl => {
      if (!(codeEl instanceof HTMLElement)) return;
      if (codeEl.dataset.sqlveDecorated === "1") return;

      const text = codeEl.innerText || codeEl.textContent || "";
      if (!window.looksLikeSql(text)) return;

      codeEl.dataset.sqlveDecorated = "1";
      attachBadges(codeEl, text);
    });
  }

  /**
   * Add "Explain" / "Visualize" buttons under a SQL code element.
   * @param {HTMLElement} codeEl
   * @param {string} rawSql
   */
  function attachBadges(codeEl, rawSql) {
    const container = document.createElement("div");
    container.className = "sqlve-badge-container";

    const explainButton = document.createElement("button");
    explainButton.className = "sqlve-badge-button";
    explainButton.textContent = "Explain SQL";
    explainButton.addEventListener("click", () => showPanel(rawSql, "explain"));

    const visualizeButton = document.createElement("button");
    visualizeButton.className = "sqlve-badge-button";
    visualizeButton.textContent = "Visualize SQL";
    visualizeButton.addEventListener("click", () => showPanel(rawSql, "visualize"));

    container.appendChild(explainButton);
    container.appendChild(visualizeButton);

    // Insert the container after the code element's <pre> wrapper if present.
    const parent = codeEl.parentElement;
    if (parent && parent.tagName.toLowerCase() === "pre") {
      parent.insertAdjacentElement("afterend", container);
    } else {
      codeEl.insertAdjacentElement("afterend", container);
    }
  }

  let panelEl = null;

  /**
   * Show or update the floating panel with explanation and/or visualization.
   * @param {string} rawSql
   * @param {"explain" | "visualize" | "both"} mode
   */
  async function showPanel(rawSql, mode = "both") {
    console.log('SQL Visualizer: showPanel called', { mode, sqlLength: rawSql.length });
    
    if (!panelEl) {
      panelEl = createPanelElement();
      document.body.appendChild(panelEl);
    }

    const { contentEl, graphContainer } = getPanelSections(panelEl);
    
    if (!contentEl || !graphContainer) {
      console.error('SQL Visualizer: Panel sections not found');
      return;
    }

    const parsed = window.parseSql(rawSql);
    console.log('SQL Visualizer: Parsed result', { 
      hasAst: !!parsed.ast, 
      hasError: !!parsed.error,
      tablesCount: parsed.ast?.tables?.length || 0,
      joinsCount: parsed.ast?.joins?.length || 0
    });

    contentEl.innerHTML = "";

    const headerRow = document.createElement("div");
    headerRow.style.display = "flex";
    headerRow.style.justifyContent = "space-between";
    headerRow.style.alignItems = "center";

    const pill = document.createElement("span");
    pill.className = "sqlve-pill";
    const dot = document.createElement("span");
    dot.className = "sqlve-pill-dot";
    const pillText = document.createElement("span");
    pillText.textContent = "SQL detected";
    pill.appendChild(dot);
    pill.appendChild(pillText);

    const modeLabel = document.createElement("span");
    modeLabel.style.fontSize = "10px";
    modeLabel.style.opacity = "0.7";
    modeLabel.textContent = mode === "explain" ? "Explanation" : mode === "visualize" ? "Visualization" : "Explain + Visualize";

    headerRow.appendChild(pill);
    headerRow.appendChild(modeLabel);

    const snippetTitle = document.createElement("div");
    snippetTitle.className = "sqlve-section-title";
    snippetTitle.textContent = "Query snippet";

    const snippet = document.createElement("pre");
    snippet.className = "sqlve-sql-snippet";
    snippet.textContent = parsed.normalizedSql || rawSql;

    contentEl.appendChild(headerRow);
    contentEl.appendChild(snippetTitle);
    contentEl.appendChild(snippet);

    if (parsed.error) {
      const err = document.createElement("div");
      err.className = "sqlve-error";
      err.textContent = parsed.error;
      contentEl.appendChild(err);
    }

    if (mode === "explain" || mode === "both") {
      const explanationTitle = document.createElement("div");
      explanationTitle.className = "sqlve-section-title";
      explanationTitle.textContent = "Explanation";

      const explanation = document.createElement("div");
      explanation.className = "sqlve-explanation-text";
      explanation.textContent = window.explainSql(parsed);

      contentEl.appendChild(explanationTitle);
      contentEl.appendChild(explanation);
    }

    if (mode === "visualize" || mode === "both") {
      const graphDef = window.buildMermaidGraph(parsed);
      console.log('SQL Visualizer: Graph definition', graphDef);
      graphContainer.innerHTML = "";

      const graphTitle = document.createElement("div");
      graphTitle.className = "sqlve-section-title";
      graphTitle.textContent = "Schema relationships";

      graphContainer.appendChild(graphTitle);

      const graphInner = document.createElement("div");
      graphInner.className = "sqlve-graph-container";
      graphContainer.appendChild(graphInner);

      try {
        await window.renderGraph(graphInner, graphDef);
        console.log('SQL Visualizer: Graph rendered successfully');
      } catch (e) {
        console.error('SQL Visualizer: Graph rendering error', e);
        graphInner.innerHTML = `<div class="sqlve-error">Failed to render graph: ${e.message}</div>`;
      }
    } else {
      graphContainer.innerHTML = "";
    }

    panelEl.style.display = "flex";
    panelEl.dataset.lastSql = rawSql;
    
    console.log('SQL Visualizer: Panel displayed', { 
      mode, 
      explanationLength: mode === "explain" || mode === "both" ? explanationEl?.textContent?.length : 0,
      graphDefLength: mode === "visualize" || mode === "both" ? graphDef?.length : 0
    });
  }

  function createPanelElement() {
    const panel = document.createElement("div");
    panel.className = "sqlve-panel";
    panel.style.display = "none"; // Start hidden

    const header = document.createElement("div");
    header.className = "sqlve-panel-header";

    const title = document.createElement("div");
    title.className = "sqlve-panel-title";
    title.textContent = "SQL Visualizer & Explainer";

    const headerButtons = document.createElement("div");
    headerButtons.className = "sqlve-panel-header-buttons";

    const explainBtn = document.createElement("button");
    explainBtn.className = "sqlve-icon-button";
    explainBtn.textContent = "Explain only";
    explainBtn.addEventListener("click", () => {
      const lastSql = panel.dataset.lastSql || "";
      if (lastSql) {
        showPanel(lastSql, "explain");
      }
    });

    const visualizeBtn = document.createElement("button");
    visualizeBtn.className = "sqlve-icon-button";
    visualizeBtn.textContent = "Visualize only";
    visualizeBtn.addEventListener("click", () => {
      const lastSql = panel.dataset.lastSql || "";
      if (lastSql) {
        showPanel(lastSql, "visualize");
      }
    });

    const closeBtn = document.createElement("button");
    closeBtn.className = "sqlve-icon-button";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.addEventListener("click", () => {
      panel.style.display = "none";
    });

    headerButtons.appendChild(explainBtn);
    headerButtons.appendChild(visualizeBtn);
    headerButtons.appendChild(closeBtn);

    header.appendChild(title);
    header.appendChild(headerButtons);

    const body = document.createElement("div");
    body.className = "sqlve-panel-body";

    const contentEl = document.createElement("div");
    contentEl.dataset.sqlveSection = "content";

    const graphWrapper = document.createElement("div");
    graphWrapper.dataset.sqlveSection = "graph";

    body.appendChild(contentEl);
    body.appendChild(graphWrapper);

    panel.appendChild(header);
    panel.appendChild(body);

    return panel;
  }

  function getPanelSections(panel) {
    const contentEl = panel.querySelector('[data-sqlve-section="content"]');
    const graphContainer = panel.querySelector('[data-sqlve-section="graph"]');
    return { contentEl, graphContainer };
  }

  // Initialize when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSqlVisualizer);
  } else {
    initSqlVisualizer();
  }
})();
