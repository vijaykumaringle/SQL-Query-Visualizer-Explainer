// Lightweight wrapper around pg-query-parser.
// In this template we assume you will place the pg-query-parser WASM build
// into vendor/pg-query-parser/ and expose a global `pgQueryParser` with a
// .parse(sql) method that returns a JSON AST.
//
// See: https://www.npmjs.com/package/pg-query-parser

(function() {
  'use strict';

  /**
   * Normalize whitespace and strip surrounding backticks or quotes.
   * @param {string} sql
   * @returns {string}
   */
  function normalizeSql(sql) {
    if (!sql) return "";
    let cleaned = sql.trim();
    // Strip Markdown-style ```sql fences if present
    if (cleaned.startsWith("```")) {
      const firstLineEnd = cleaned.indexOf("\n");
      if (firstLineEnd !== -1) {
        cleaned = cleaned.slice(firstLineEnd + 1);
      }
      const closingIndex = cleaned.lastIndexOf("```");
      if (closingIndex !== -1) {
        cleaned = cleaned.slice(0, closingIndex);
      }
    }
    return cleaned.trim();
  }

  /**
   * Detects whether a block of text looks like a SQL query.
   * This is intentionally heuristic and liberal.
   * @param {string} text
   * @returns {boolean}
   */
  window.looksLikeSql = function(text) {
    const sql = normalizeSql(text).toUpperCase();
    if (!sql) return false;
    const hasSelect = /\bSELECT\b/.test(sql);
    const hasFrom = /\bFROM\b/.test(sql);
    const hasJoin = /\bJOIN\b/.test(sql);
    const hasDML =
      hasSelect ||
      /\bINSERT\b/.test(sql) ||
      /\bUPDATE\b/.test(sql) ||
      /\bDELETE\b/.test(sql);

    return (hasSelect && hasFrom) || (hasFrom && hasJoin) || hasDML;
  };

  /**
   * Parse SQL into an AST using pg-query-parser if available.
   * Falls back to a simple heuristic structure if parser is not present.
   *
   * @param {string} rawSql
   * @returns {{ ast: any | null, error: string | null, normalizedSql: string }}
   */
  window.parseSql = function(rawSql) {
    const normalizedSql = normalizeSql(rawSql);
    if (!normalizedSql) {
      return { ast: null, error: "Empty SQL.", normalizedSql };
    }

    // If pg-query-parser is loaded (either as global or imported), use it.
    try {
      const parser = (window && window.pgQueryParser) || null;
      if (parser && typeof parser.parse === "function") {
        // Handle both sync and async parsers
        const result = parser.parse(normalizedSql);
        if (result && typeof result.then === "function") {
          // Async parser - return a promise-like structure
          // For now, fall back to heuristic since we can't await in sync function
          // TODO: Make parseSql async or handle promises properly
        } else {
          // Sync parser
          return { ast: result, error: null, normalizedSql };
        }
      }
    } catch (e) {
      // Parser not available or failed, fall through to heuristic
    }

    // Fallback: no real parser, but return a minimal structure derived via regex.
    const tables = extractTablesHeuristically(normalizedSql);
    const joins = extractJoinsHeuristically(normalizedSql);

    return {
      ast: { fallback: true, tables, joins },
      error: null,
      normalizedSql
    };
  };

  /**
   * Very naive table extractor.
   * @param {string} sql
   * @returns {Array<{ name: string, alias?: string }>}
   */
  function extractTablesHeuristically(sql) {
    const tables = [];
    
    // Normalize SQL to uppercase for pattern matching, but preserve original for extraction
    const upperSql = sql.toUpperCase();
    
    // Extract FROM clause table
    // Match: FROM table_name [AS alias] or FROM table_name alias
    // Supports: schema.table, "quoted names", backticks, and various alias formats
    const fromRegex = /\bFROM\s+([A-Za-z0-9_."`\[\]]+(?:\.[A-Za-z0-9_."`\[\]]+)?)\s*(?:AS\s+)?([A-Za-z0-9_"`\[\]]+)?/gi;
    let fromMatch;
    while ((fromMatch = fromRegex.exec(sql)) !== null) {
      const tableName = stripQuotes(fromMatch[1]);
      // Check if there's an alias (group 2) - it should be a simple identifier, not part of the table name
      let alias = fromMatch[2] ? stripQuotes(fromMatch[2]) : "";
      
      // If alias looks like it might be part of a schema.table.name pattern, ignore it
      // Also check if the "alias" is actually a JOIN keyword
      if (alias && /^(INNER|LEFT|RIGHT|FULL|CROSS|JOIN|WHERE|GROUP|ORDER|HAVING)$/i.test(alias)) {
        alias = "";
      }
      
      if (tableName && !/^(SELECT|WHERE|GROUP|ORDER|HAVING)$/i.test(tableName)) {
        tables.push({
          name: tableName,
          alias: alias || tableName.split('.').pop() // Use last part of schema.table as default alias
        });
        break; // Only take first FROM match
      }
    }

    // Extract JOIN tables
    // Match: [INNER|LEFT|RIGHT|FULL] JOIN table_name [AS alias] or JOIN table_name alias
    const joinRegex = /\b(?:INNER\s+|LEFT\s+|RIGHT\s+|FULL\s+|CROSS\s+)?JOIN\s+([A-Za-z0-9_."`\[\]]+(?:\.[A-Za-z0-9_."`\[\]]+)?)\s*(?:AS\s+)?([A-Za-z0-9_"`\[\]]+)?/gi;
    let match;
    while ((match = joinRegex.exec(sql)) !== null) {
      const tableName = stripQuotes(match[1]);
      let alias = match[2] ? stripQuotes(match[2]) : "";
      
      // Check if alias is actually part of ON clause or another keyword
      if (alias && /^(ON|WHERE|GROUP|ORDER|HAVING)$/i.test(alias)) {
        alias = "";
      }
      
      if (tableName && !/^(SELECT|WHERE|GROUP|ORDER|HAVING)$/i.test(tableName)) {
        tables.push({
          name: tableName,
          alias: alias || tableName.split('.').pop() // Use last part of schema.table as default alias
        });
      }
    }

    // Deduplicate by name+alias, but prefer entries with explicit aliases
    const key = t => `${t.name}::${t.alias || ""}`;
    const seen = new Set();
    const deduplicated = [];
    
    tables.forEach(t => {
      const k = key(t);
      if (!seen.has(k)) {
        seen.add(k);
        deduplicated.push(t);
      }
    });
    
    return deduplicated;
  }

  /**
   * Naive join relationship extractor.
   * @param {string} sql
   * @returns {Array<{ left: string, right: string, condition?: string }>}
   */
  function extractJoinsHeuristically(sql) {
    const joins = [];
    
    // First, get the FROM table name and alias (will be used as left side of first join)
    const fromTableMatch = sql.match(/\bFROM\s+([A-Za-z0-9_."`\[\]]+(?:\.[A-Za-z0-9_."`\[\]]+)?)\s*(?:AS\s+)?([A-Za-z0-9_"`\[\]]+)?/i);
    let fromTable = null;
    if (fromTableMatch) {
      const fromTableName = stripQuotes(fromTableMatch[1]);
      const fromAlias = fromTableMatch[2] ? stripQuotes(fromTableMatch[2]) : "";
      // Check if alias is actually a JOIN keyword
      if (fromAlias && !/^(INNER|LEFT|RIGHT|FULL|CROSS|JOIN|WHERE|GROUP|ORDER|HAVING)$/i.test(fromAlias)) {
        fromTable = fromAlias;
      } else {
        fromTable = fromTableName.split('.').pop(); // Use last part of schema.table
      }
    }
    
    // Extract JOIN ... ON conditions
    // Match: [INNER|LEFT|RIGHT|FULL] JOIN table [AS alias] ON condition
    const onRegex = /\b(?:INNER\s+|LEFT\s+|RIGHT\s+|FULL\s+|CROSS\s+)?JOIN\s+([A-Za-z0-9_."`\[\]]+(?:\.[A-Za-z0-9_."`\[\]]+)?)\s*(?:AS\s+)?([A-Za-z0-9_"`\[\]]+)?\s+ON\s+([^;]+?)(?=\s+\b(?:INNER\s+|LEFT\s+|RIGHT\s+|FULL\s+|CROSS\s+)?JOIN\b|\s+WHERE\b|\s+GROUP\s+BY\b|\s+ORDER\s+BY\b|\s+HAVING\b|$)/gi;
    let m;
    let lastRightTable = fromTable;
    
    while ((m = onRegex.exec(sql)) !== null) {
      const rightTableName = stripQuotes(m[1]);
      let rightTableAlias = m[2] ? stripQuotes(m[2]) : "";
      
      // Check if alias is actually part of ON clause
      if (rightTableAlias && /^(ON|WHERE|GROUP|ORDER|HAVING)$/i.test(rightTableAlias)) {
        rightTableAlias = "";
      }
      
      const rightTable = rightTableAlias || rightTableName.split('.').pop();
      const condition = m[3] ? m[3].trim() : "";
      
      const rel = parseConditionForRelationship(condition);
      if (rel && rel.left && rel.right) {
        // Use the parsed relationship - it already has left and right table aliases
        joins.push(rel);
        lastRightTable = rel.right;
      } else {
        // Fallback: use last table as left, current join table as right
        joins.push({
          left: lastRightTable || "?",
          right: rightTable,
          condition: condition.substring(0, 80) // Limit length
        });
        lastRightTable = rightTable;
      }
    }
    
    return joins;
  }

  function stripQuotes(identifier) {
    if (!identifier) return "";
    // Remove surrounding quotes (single, double, or backticks)
    return identifier.replace(/^["'`]+|["'`]+$/g, "").trim();
  }

  /**
   * Try to turn a join condition like `a.user_id = u.id` into a relationship.
   * @param {string} cond
   * @returns {{ left: string, right: string, condition: string } | null}
   */
  function parseConditionForRelationship(cond) {
    if (!cond) return null;
    
    // Match patterns like: table1.column = table2.column
    // Supports quoted identifiers: "table1"."column" = "table2"."column"
    // Also handles: table1.column = table2.column AND table1.col2 = table2.col2
    // We'll take the first equality condition
    const simpleEq = /([A-Za-z0-9_"`\[\]]+)\.([A-Za-z0-9_"`\[\]]+)\s*=\s*([A-Za-z0-9_"`\[\]]+)\.([A-Za-z0-9_"`\[\]]+)/i;
    const m = cond.match(simpleEq);
    if (!m) return null;

    const leftTable = stripQuotes(m[1]);
    const rightTable = stripQuotes(m[3]);

    if (!leftTable || !rightTable) return null;
    
    // Don't treat column names as table names
    if (leftTable === rightTable) return null;

    return {
      left: leftTable,
      right: rightTable,
      condition: cond.substring(0, 80) // Limit length for display
    };
  }

  /**
   * Generate a simple natural-language explanation from a parsed AST (or fallback structure).
   * @param {{ ast: any, normalizedSql: string }} parsed
   * @returns {string}
   */
  window.explainSql = function(parsed) {
    const { ast, normalizedSql } = parsed;
    if (!normalizedSql) return "No SQL detected.";

    if (ast && ast.fallback && Array.isArray(ast.tables)) {
      const tableNames = ast.tables.map(t => t.alias || t.name).filter(Boolean);
      const joins = ast.joins || [];

      let summary = "";
      
      // Detect query type
      const upperSql = normalizedSql.toUpperCase().trim();
      if (upperSql.startsWith("SELECT")) {
        summary += "This is a SELECT query";
      } else if (upperSql.startsWith("INSERT")) {
        summary += "This is an INSERT query";
      } else if (upperSql.startsWith("UPDATE")) {
        summary += "This is an UPDATE query";
      } else if (upperSql.startsWith("DELETE")) {
        summary += "This is a DELETE query";
      } else {
        summary += "This is a SQL query";
      }
      
      if (tableNames.length === 0) {
        summary += ", but no tables were detected in the FROM/JOIN clauses.";
      } else if (tableNames.length === 1) {
        summary += ` that reads from the \`${tableNames[0]}\` table.`;
      } else {
        summary += ` that involves ${tableNames.length} tables: ${tableNames
          .map(t => "`" + t + "`")
          .join(", ")}.`;
      }

      if (joins.length > 0) {
        summary += "\n\nJoin relationships:";
        joins.forEach((j, idx) => {
          const left = j.left === "?" ? "previous table" : `\`${j.left}\``;
          summary += `\n${idx + 1}. ${left} ↔ \`${j.right}\``;
          if (j.condition && j.condition.length < 60) {
            summary += ` (on ${j.condition})`;
          }
        });
      } else if (tableNames.length > 1) {
        summary += "\n\nNote: Multiple tables detected but explicit JOIN conditions were not found.";
      }

      if (!summary) {
        summary = "This appears to be a SQL query, but only a coarse explanation is available without the full parser.";
      }
      return summary;
    }

    // If you wire the real AST, you can traverse it here to build a richer explanation.
    return "A SQL query was detected. Integrate the real pg-query-parser AST traversal in `explainSql` for a richer explanation.";
  };
})();
