#!/usr/bin/env bun
import { existsSync, mkdirSync, statSync } from "node:fs"
import { basename, resolve } from "node:path"
import { parseArgs } from "node:util"
import { DataDir, hfMenKR, hfRAMTagsKR, hfWDKeyword } from "./constants.ts"
import { convertToSqlite } from "./converter.ts"

const HELP = `Usage:
  bun run build [options]

Options:
  --out <path>   Output SQLite file path (default: ./dist/tags.sqlite)
  --no-fts       Skip creating FTS5 virtual tables for a smaller DB
  --force        Re-download CSV files even if they already exist in data/
  -h, --help     Show this help message
`

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    out: { type: "string" },
    "no-fts": { type: "boolean", default: false },
    force: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
  strict: true,
})

if (values.help) {
  console.log(HELP)
  process.exit(0)
}

const fts = !values["no-fts"]
const defaultOut = fts ? "../dist/tags.sqlite" : "../dist/tags_nofts.sqlite"
const outPath = values.out
  ? resolve(values.out)
  : resolve(import.meta.dir, defaultOut)

const sources = [
  { key: "ram", label: "RAM Korean CSV", url: hfRAMTagsKR },
  { key: "wd", label: "WD/Danbooru Korean CSV", url: hfMenKR },
  { key: "wdMap", label: "WD keyword map CSV", url: hfWDKeyword },
] as const

function filenameFromUrl(url: string): string {
  return decodeURIComponent(basename(new URL(url).pathname))
}

async function downloadFile(
  label: string,
  url: string,
  destPath: string,
  force: boolean,
): Promise<void> {
  if (!force && existsSync(destPath)) {
    const sizeKb = (statSync(destPath).size / 1024).toFixed(1)
    console.log(`[skip] ${label}: ${destPath} (${sizeKb} KB)`)
    return
  }

  console.log(`[fetch] ${label} <- ${url}`)
  const res = await fetch(url, { redirect: "follow" })
  if (!res.ok) {
    throw new Error(
      `Failed to fetch ${label}: HTTP ${res.status} ${res.statusText} (${url})`,
    )
  }

  const data = await res.arrayBuffer()
  await Bun.write(destPath, data)
  const sizeKb = (data.byteLength / 1024).toFixed(1)
  console.log(`[saved] ${destPath} (${sizeKb} KB)`)
}

mkdirSync(DataDir, { recursive: true })

const paths: Record<(typeof sources)[number]["key"], string> = {
  ram: "",
  wd: "",
  wdMap: "",
}

for (const source of sources) {
  const destPath = resolve(DataDir, filenameFromUrl(source.url))
  await downloadFile(source.label, source.url, destPath, values.force)
  paths[source.key] = destPath
}

console.log(
  `[build] Converting CSVs -> ${outPath} (fts: ${fts ? "on" : "off"})`,
)
const stats = convertToSqlite({
  ramCsvPath: paths.ram,
  wdCsvPath: paths.wd,
  wdMapCsvPath: paths.wdMap,
  outPath,
  fts,
})

const sizeMb = (statSync(outPath).size / (1024 * 1024)).toFixed(2)
console.log(`Done in ${stats.elapsedMs}ms -> ${outPath} (${sizeMb} MB)`)
console.log(`  RAM tags: ${stats.ramCount.toLocaleString()}`)
console.log(
  `  WD tags:  ${stats.wdCount.toLocaleString()} (keywords: ${stats.wdKeywordCount.toLocaleString()}, related: ${stats.wdRelatedCount.toLocaleString()}, mapped: ${stats.wdMappedCount.toLocaleString()})`,
)
