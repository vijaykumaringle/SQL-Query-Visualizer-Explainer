// src/injector.js
// This file can be used to inject pg-query-parser WASM if you have a browser-ready bundle.
// For now, we'll skip it and use the heuristic fallback parser.

(function() {
  'use strict';
  
  console.log('SQL Visualizer: injector.js loaded');
  
  // TODO: If you have a browser-ready pg-query-parser WASM bundle:
  // 1. Place it in vendor/pg-query-parser/pg-query-parser.js
  // 2. Uncomment and adapt the code below:
  
  /*
  (function loadPgParser() {
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL("vendor/pg-query-parser/pg-query-parser.js");
    script.onload = () => {
      console.log('SQL Visualizer: pg-query-parser loaded');
    };
    script.onerror = () => {
      console.warn('SQL Visualizer: pg-query-parser failed to load, using fallback parser');
    };
    (document.head || document.documentElement).appendChild(script);
  })();
  */
  
  // For now, the extension will use the heuristic fallback parser in sqlParser.js
})();
