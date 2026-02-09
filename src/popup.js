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
          graphEl.innerHTML = "";
          
          const graphHeader = document.createElement("div");
          graphHeader.style.display = "flex";
          graphHeader.style.justifyContent = "space-between";
          graphHeader.style.alignItems = "center";
          graphHeader.style.marginBottom = "4px";
          
          const downloadBtn = document.createElement("button");
          downloadBtn.textContent = "⬇ Download";
          downloadBtn.style.padding = "4px 8px";
          downloadBtn.style.fontSize = "11px";
          downloadBtn.style.marginLeft = "auto";
          downloadBtn.addEventListener("click", async () => {
            const def = window.buildMermaidGraph(parsed);
            await downloadDiagramForPopup(graphEl, rawSql, def);
          });
          graphHeader.appendChild(downloadBtn);
          
          const inner = document.createElement("div");
          graphEl.appendChild(graphHeader);
          graphEl.appendChild(inner);
          
          const def = window.buildMermaidGraph(parsed);
          window.renderGraph(inner, def);
        }
      }

      btnExplain.addEventListener("click", () => run("explain"));
      btnVisualize.addEventListener("click", () => run("visualize"));
      btnBoth.addEventListener("click", () => run("both"));
    });
  });

  async function downloadDiagramForPopup(graphEl, sqlQuery, graphDef) {
    try {
      const svgElement = graphEl.querySelector('svg');
      
      if (svgElement) {
        const clonedSvg = svgElement.cloneNode(true);
        const bbox = svgElement.getBBox();
        if (!clonedSvg.getAttribute('viewBox') && bbox.width && bbox.height) {
          clonedSvg.setAttribute('viewBox', `${bbox.x} ${bbox.y} ${bbox.width} ${bbox.height}`);
          clonedSvg.setAttribute('width', bbox.width);
          clonedSvg.setAttribute('height', bbox.height);
        }
        
        const svgData = new XMLSerializer().serializeToString(clonedSvg);
        const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        const link = document.createElement('a');
        link.href = url;
        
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
      } else {
        const blob = new Blob([graphDef], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'sql_diagram.mmd';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      console.error('Download error', e);
      alert('Failed to download diagram: ' + e.message);
    }
  }
})();
