#!/usr/bin/env bun
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { convertToSqlite } from "./converter.ts";

const HELP = `Usage:
  bun run src/cli.ts [options]

Options:
  --ram <path>     Path to RAM Korean CSV (index, en, zh, ko, description)
  --wd <path>      Path to headless WD/Danbooru Korean CSV (tag, cat, count, raw)
  --wd-map <path>  Path to WD representative Korean map CSV (tag, keyword)
  --out <path>     Output SQLite file path (default: ./tags.sqlite)
  --no-fts         Skip creating FTS5 virtual tables for a smaller DB
  -h, --help       Show this help message

Example:
  bun run src/cli.ts \\
    --ram ../../models/ram_tag_list_ko.csv \\
    --wd ../../models/danbooru-tags-wrt-kr-2026-11-10.csv \\
    --wd-map ../../models/wd_tag_keyword_map.csv \\
    --out ../../models/tags.sqlite
`;

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    ram: { type: "string" },
    wd: { type: "string" },
    "wd-map": { type: "string" },
    out: { type: "string", default: "tags.sqlite" },
    "no-fts": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
  strict: true,
});

if (values.help || (!values.ram && !values.wd)) {
  console.log(HELP);
  process.exit(values.help ? 0 : 1);
}

const outPath = resolve(values.out);
const ramCsvPath = values.ram ? resolve(values.ram) : undefined;
const wdCsvPath = values.wd ? resolve(values.wd) : undefined;
const wdMapCsvPath = values["wd-map"] ? resolve(values["wd-map"]) : undefined;

const stats = convertToSqlite({
  ramCsvPath,
  wdCsvPath,
  wdMapCsvPath,
  outPath,
  fts: !values["no-fts"],
});
const sizeMb = (statSync(outPath).size / (1024 * 1024)).toFixed(2);

console.log(`Done in ${stats.elapsedMs}ms -> ${outPath} (${sizeMb} MB)`);
if (ramCsvPath) {
  console.log(`  RAM tags: ${stats.ramCount.toLocaleString()}`);
}
if (wdCsvPath) {
  const mappedPart = wdMapCsvPath ? `, mapped: ${stats.wdMappedCount.toLocaleString()}` : "";
  console.log(
    `  WD tags:  ${stats.wdCount.toLocaleString()} (keywords: ${stats.wdKeywordCount.toLocaleString()}, related: ${stats.wdRelatedCount.toLocaleString()}${mappedPart})`,
  );
}
