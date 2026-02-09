## SQL Query Visualizer & Explainer (Chrome Extension)

This Chrome extension detects SQL queries in GitHub / Bitbucket pull requests and documentation, then shows:

- **Natural language explanations** of what the query is doing.
- **Visual schema graphs** of table relationships using **Mermaid**.

You can also **manually paste SQL** into the browser action popup to get the same explanation and visualization without leaving the browser.

> Note: This template includes a **fallback heuristic parser** out of the box. To get full, accurate parsing, wire in the real **pg-query-parser (WASM)** build as described below.

---

### Structure

- `manifest.json` – Chrome Manifest V3 config.
- `package.json` – Basic metadata and dependencies (`pg-query-parser`, `mermaid`).
- `src/contentScript.js` – Runs on GitHub / Bitbucket pages, detects SQL blocks, injects UI.
- `src/sqlParser.js` – Wrapper around `pg-query-parser` with a heuristic fallback and explanation helpers.
- `src/visualizer.js` – Builds Mermaid graphs and renders them into the page.
- `src/styles.css` – Styling for badges and the floating panel.
- `src/popup.html` / `src/popup.js` – Browser action popup for manual SQL input.
- `vendor/` – Place your built `pg-query-parser` WASM and `mermaid.min.js` here.

---

### Wiring `pg-query-parser` (client-side)

1. **Install the dependency (optional but recommended)**

   ```bash
   npm install pg-query-parser mermaid
   ```

   This gives you local copies you can build from, but the extension code expects a **browser-ready WASM build** in `vendor/pg-query-parser/`.

2. **Build / copy the WASM bundle**

   - Follow the `pg-query-parser` documentation to produce a browser/WASM bundle.
   - Place the generated files in:

     - `vendor/pg-query-parser/pg-query-parser.js`
     - `vendor/pg-query-parser/pg-query-parser.wasm`

   - Make sure `pg-query-parser.js` exposes a global object, for example:

     ```js
     window.pgQueryParser = {
       parse(sql) {
         // ...
       },
     };
     ```

3. **How it’s used**

   - `src/sqlParser.js` looks for a global `window.pgQueryParser` with a `.parse(sql)` method.
   - If found, it will call that to produce a real AST.
   - If not found (or if parsing fails), it falls back to a simple regex-based structure so the extension still works in a degraded mode.

---

### Wiring Mermaid visualization

1. **Vendor the script**

   - Copy a browser build of Mermaid (e.g. from `node_modules/mermaid/dist/mermaid.min.js`) into:

     - `vendor/mermaid.min.js`

2. **Manifest configuration**

   - `manifest.json` already declares:

     ```json
     "web_accessible_resources": [
       {
         "resources": [
           "vendor/pg-query-parser/*",
           "vendor/mermaid.min.js"
         ],
         "matches": [
           "https://github.com/*",
           "https://bitbucket.org/*"
         ]
       }
     ]
     ```

3. **Runtime loading**

   - `src/visualizer.js` calls `ensureMermaidLoaded()`, which injects the script via:

     ```js
     script.src = chrome.runtime.getURL("vendor/mermaid.min.js");
     ```

   - Once loaded, it initializes Mermaid in dark mode and uses `mermaid.render` to produce SVG diagrams.
   - If Mermaid isn’t available, the extension falls back to showing the Mermaid `graph LR` definition in a `<pre>` block.

---

### How detection works (GitHub / Bitbucket)

- The content script (`src/contentScript.js`) runs on:

  - `https://github.com/*`
  - `https://bitbucket.org/*`

- It scans for code-like elements:

  - `pre > code`
  - `code`
  - `.blob-code-inner` (GitHub diff lines)

- For each block, it:

  - Checks `looksLikeSql(text)` (heuristic that looks for `SELECT`, `FROM`, `JOIN`, etc.).
  - If it looks like SQL, it adds **“Explain SQL”** and **“Visualize SQL”** badges directly under the block.

- Clicking a badge opens a **floating panel** in the bottom-right corner of the page:

  - Shows the SQL snippet.
  - Shows a natural-language explanation (from `explainSql`).
  - Shows a Mermaid graph of table relationships (from `buildMermaidGraph` + `renderGraph`).

---

### Popup flow (manual input)

- Click the extension icon to open `popup.html`.
- Paste any SQL query.
- Use:

  - **Explain** – only explanation.
  - **Visualize** – only Mermaid graph.
  - **Explain + Visualize** – both.

The popup uses the same `sqlParser` and `visualizer` modules as the content script.

---

### Loading the extension in Chrome

1. Run any local setup you want (optional):

   ```bash
   cd /Users/vijaykumar/Developer/Chrome_ext
   npm install
   ```

   (This is mainly to obtain `pg-query-parser` and `mermaid` so you can copy their browser builds into `vendor/`.)

2. Create the `vendor/` directory and place:

   - `vendor/pg-query-parser/pg-query-parser.js`
   - `vendor/pg-query-parser/pg-query-parser.wasm`
   - `vendor/mermaid.min.js`

3. In Chrome:

   - Open `chrome://extensions`.
   - Enable **Developer mode**.
   - Click **“Load unpacked”**.
   - Select the `Chrome_ext` directory (`/Users/vijaykumar/Developer/Chrome_ext`).

4. Open a GitHub or Bitbucket PR or file with SQL code blocks – you should see:

   - Small **“Explain SQL” / “Visualize SQL”** buttons under detected SQL blocks.
   - A floating panel with explanations and diagrams when you click them.

---

### Notes & next steps

- **Accuracy**: To get high-fidelity explanations of complex queries (CTEs, subqueries, window functions, etc.), enhance `explainSql` to walk the real `pg-query-parser` AST.
- **Styling**: `src/styles.css` is tuned for GitHub’s dark theme; tweak colors for other themes as needed.
- **Performance**: If pages are very large, consider throttling how often mutation observers rescan the DOM.

