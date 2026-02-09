(function() {
  'use strict';

  /**
   * Wait for required dependencies to be loaded before initializing.
   * This handles cases where scripts load asynchronously.
   */
  function waitForDependencies(maxAttempts = 50, delay = 100) {
    return new Promise((resolve, reject) => {
      let attempts = 0;
      
      function check() {
        attempts++;
        
        const hasParser = typeof window.looksLikeSql === 'function' && 
                         typeof window.parseSql === 'function' && 
                         typeof window.explainSql === 'function';
        
        const hasVisualizer = typeof window.buildMermaidGraph === 'function' && 
                             typeof window.renderGraph === 'function';
        
        if (hasParser && hasVisualizer) {
          console.log('SQL Visualizer: All dependencies loaded');
          resolve();
        } else if (attempts >= maxAttempts) {
          console.error('SQL Visualizer: Dependencies not loaded after', attempts, 'attempts');
          console.error('SQL Visualizer: Parser available:', hasParser);
          console.error('SQL Visualizer: Visualizer available:', hasVisualizer);
          reject(new Error('Dependencies not loaded'));
        } else {
          setTimeout(check, delay);
        }
      }
      
      check();
    });
  }

  /**
   * Entry point: scan page for SQL code blocks and attach controls.
   */
  function initSqlVisualizer() {
    console.log('SQL Visualizer: Initializing on', window.location.href);
    
    // Wait a bit for page to fully render, then scan
    setTimeout(() => {
      tryAttachToExistingBlocks();
    }, 500);

    // On GitHub/Bitbucket, content for PRs and diffs is often dynamically loaded.
    // Use a MutationObserver to catch new code blocks.
    const observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          // Only scan if it's a code-related element or contains code elements
          if (node.tagName === 'CODE' || node.tagName === 'PRE' || 
              node.querySelector('code, pre') || 
              node.classList.contains('blob-code') ||
              node.classList.contains('highlight')) {
            tryAttachToExistingBlocks(node);
          }
        }
      }
    });

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true
      });
      console.log('SQL Visualizer: MutationObserver started');
    } else {
      console.warn('SQL Visualizer: document.body not available yet');
    }
  }

  /**
   * Scan within a root element for code blocks that are likely SQL.
   * @param {ParentNode} [root=document]
   */
  function tryAttachToExistingBlocks(root = document) {
    // GitHub code blocks in diffs and files are typically <pre><code>...</code></pre>
    // Also check for markdown code blocks and GitHub's syntax highlighting
    const codeBlocks = root.querySelectorAll("pre > code, code.hljs, code[class*='language'], .blob-code-inner, td.blob-code-inner > code");
    let foundCount = 0;
    
    codeBlocks.forEach(codeEl => {
      if (!(codeEl instanceof HTMLElement)) return;
      if (codeEl.dataset.sqlveDecorated === "1") return;

      const text = codeEl.innerText || codeEl.textContent || "";
      if (!text.trim()) return; // Skip empty code blocks
      
      if (!window.looksLikeSql(text)) return;

      codeEl.dataset.sqlveDecorated = "1";
      attachBadges(codeEl, text);
      foundCount++;
    });
    
    if (foundCount > 0) {
      console.log('SQL Visualizer: Found', foundCount, 'SQL code block(s)');
    }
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

      const graphTitleRow = document.createElement("div");
      graphTitleRow.style.display = "flex";
      graphTitleRow.style.justifyContent = "space-between";
      graphTitleRow.style.alignItems = "center";
      graphTitleRow.style.marginBottom = "4px";

      const graphTitle = document.createElement("div");
      graphTitle.className = "sqlve-section-title";
      graphTitle.textContent = "Schema relationships";
      graphTitleRow.appendChild(graphTitle);

      const downloadBtn = document.createElement("button");
      downloadBtn.className = "sqlve-download-button";
      downloadBtn.innerHTML = "⬇ Download";
      downloadBtn.setAttribute("title", "Download diagram as SVG");
      downloadBtn.style.display = "inline-flex";
      downloadBtn.style.alignItems = "center";
      downloadBtn.style.gap = "4px";
      downloadBtn.style.visibility = "visible";
      downloadBtn.style.opacity = "1";
      downloadBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        console.log('SQL Visualizer: Download button clicked');
        downloadDiagram(graphContainer, parsed.normalizedSql || rawSql, graphDef);
      });
      graphTitleRow.appendChild(downloadBtn);
      
      console.log('SQL Visualizer: Download button created and appended', {
        downloadBtn: !!downloadBtn,
        parent: graphTitleRow,
        parentChildren: graphTitleRow.children.length
      });

      graphContainer.appendChild(graphTitleRow);

      const graphInner = document.createElement("div");
      graphInner.className = "sqlve-graph-container";
      graphContainer.appendChild(graphInner);
      
      // Store graphDef on container for download access
      graphContainer.dataset.graphDef = graphDef;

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

    const fullscreenBtn = document.createElement("button");
    fullscreenBtn.className = "sqlve-icon-button";
    fullscreenBtn.textContent = "⛶ Fullscreen";
    fullscreenBtn.setAttribute("aria-label", "Toggle fullscreen");
    fullscreenBtn.setAttribute("title", "Toggle fullscreen");
    fullscreenBtn.style.cssText = "font-size: 11px; padding: 4px 8px; min-width: auto; visibility: visible; opacity: 1; display: inline-flex; align-items: center;";
    fullscreenBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      console.log('SQL Visualizer: Fullscreen button clicked');
      toggleFullscreen(panel);
    });

    const closeBtn = document.createElement("button");
    closeBtn.className = "sqlve-icon-button";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.addEventListener("click", () => {
      panel.style.display = "none";
      panel.classList.remove("sqlve-panel-fullscreen");
    });

    headerButtons.appendChild(explainBtn);
    headerButtons.appendChild(visualizeBtn);
    headerButtons.appendChild(fullscreenBtn);
    headerButtons.appendChild(closeBtn);

    header.appendChild(title);
    header.appendChild(headerButtons);
    
    // Debug: Log button creation
    console.log('SQL Visualizer: Panel created with buttons', {
      explainBtn: !!explainBtn,
      visualizeBtn: !!visualizeBtn,
      fullscreenBtn: !!fullscreenBtn,
      closeBtn: !!closeBtn,
      headerButtonsChildren: headerButtons.children.length
    });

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

  /**
   * Toggle fullscreen mode for the panel
   * @param {HTMLElement} panel
   */
  function toggleFullscreen(panel) {
    const isFullscreen = panel.classList.contains("sqlve-panel-fullscreen");
    const fullscreenBtn = panel.querySelector('.sqlve-icon-button[aria-label="Toggle fullscreen"]');
    
    if (isFullscreen) {
      panel.classList.remove("sqlve-panel-fullscreen");
      if (fullscreenBtn) {
        fullscreenBtn.textContent = "⛶ Fullscreen";
        fullscreenBtn.setAttribute("title", "Toggle fullscreen");
      }
    } else {
      panel.classList.add("sqlve-panel-fullscreen");
      if (fullscreenBtn) {
        fullscreenBtn.textContent = "⊟ Exit Fullscreen";
        fullscreenBtn.setAttribute("title", "Exit fullscreen");
      }
    }
  }

  /**
   * Download the diagram as SVG file
   * @param {HTMLElement} graphContainer
   * @param {string} sqlQuery
   * @param {string} graphDef
   */
  async function downloadDiagram(graphContainer, sqlQuery, graphDef) {
    try {
      const graphInner = graphContainer.querySelector('.sqlve-graph-container');
      if (!graphInner) {
        console.error('SQL Visualizer: Graph container not found');
        return;
      }

      // Try to get SVG from rendered Mermaid diagram
      const svgElement = graphInner.querySelector('svg');
      
      if (svgElement) {
        // Clone the SVG to avoid modifying the original
        const clonedSvg = svgElement.cloneNode(true);
        
        // Ensure proper dimensions for export
        const bbox = svgElement.getBBox();
        if (!clonedSvg.getAttribute('viewBox') && bbox.width && bbox.height) {
          clonedSvg.setAttribute('viewBox', `${bbox.x} ${bbox.y} ${bbox.width} ${bbox.height}`);
          clonedSvg.setAttribute('width', bbox.width);
          clonedSvg.setAttribute('height', bbox.height);
        }
        
        // Add styles if missing (Mermaid sometimes puts styles in a separate element)
        const styleElement = document.querySelector('style[data-mermaid]');
        if (styleElement) {
          const styleClone = styleElement.cloneNode(true);
          clonedSvg.insertBefore(styleClone, clonedSvg.firstChild);
        }
        
        // Convert SVG to blob
        const svgData = new XMLSerializer().serializeToString(clonedSvg);
        const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
        
        // Create download link
        const url = URL.createObjectURL(svgBlob);
        const link = document.createElement('a');
        link.href = url;
        
        // Generate filename from SQL query (first few words)
        const filename = sqlQuery
          .substring(0, 50)
          .replace(/[^a-z0-9]/gi, '_')
          .replace(/_+/g, '_')
          .toLowerCase() || 'sql_diagram';
        
        link.download = `${filename}_diagram.svg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        
        console.log('SQL Visualizer: Diagram downloaded as SVG');
      } else {
        // Fallback: download as text file with Mermaid code
        const mermaidCode = graphDef || graphContainer.dataset.graphDef || graphInner.textContent;
        if (mermaidCode) {
          const blob = new Blob([mermaidCode], { type: 'text/plain' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          
          const filename = sqlQuery
            .substring(0, 50)
            .replace(/[^a-z0-9]/gi, '_')
            .replace(/_+/g, '_')
            .toLowerCase() || 'sql_diagram';
          
          link.download = `${filename}_diagram.mmd`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
          
          console.log('SQL Visualizer: Diagram downloaded as Mermaid code');
        } else {
          alert('No diagram data available to download');
        }
      }
    } catch (e) {
      console.error('SQL Visualizer: Download error', e);
      alert('Failed to download diagram: ' + e.message);
    }
  }

  // Initialize when DOM is ready and dependencies are loaded
  function initialize() {
    waitForDependencies()
      .then(() => {
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", initSqlVisualizer);
        } else {
          initSqlVisualizer();
        }
      })
      .catch(err => {
        console.error('SQL Visualizer: Failed to initialize', err);
      });
  }
  
  // Start initialization
  initialize();
})();
