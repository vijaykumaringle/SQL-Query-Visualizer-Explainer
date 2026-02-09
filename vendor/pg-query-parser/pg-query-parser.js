   // Simple browser wrapper around libpg-query
   import { parse } from "../../node_modules/libpg-query/wasm/index.js";

   window.pgQueryParser = {
     async parse(sql) {
       // libpg-query returns a ParseResult; you can adapt this if you want
       return await parse(sql);
     },
   };