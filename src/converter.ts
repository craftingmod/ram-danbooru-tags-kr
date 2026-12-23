import { Database } from "bun:sqlite"
import { existsSync, mkdirSync, readFileSync, unlinkSync } from "node:fs"
import { basename, dirname } from "node:path"
import { parseCsv } from "./csv.ts"
import { parseRamRow, parseWdKeywordMap, parseWdRow } from "./parsers.ts"
import { createSchema, SCHEMA_VERSION } from "./schema.ts"

export interface ConvertOptions {
  ramCsvPath?: string
  wdCsvPath?: string
  wdMapCsvPath?: string
  outPath: string
  fts?: boolean
}

export interface ConvertStats {
  ramCount: number
  wdCount: number
  wdMappedCount: number
  wdKeywordCount: number
  wdRelatedCount: number
  elapsedMs: number
}

export function convertToSqlite(options: ConvertOptions): ConvertStats {
  const startedAt = performance.now()

  if (!options.ramCsvPath && !options.wdCsvPath) {
    throw new Error("At least one of --ram or --wd CSV paths must be provided.")
  }
  if (options.wdMapCsvPath && !options.wdCsvPath) {
    throw new Error("--wd-map requires --wd to be provided.")
  }

  mkdirSync(dirname(options.outPath), { recursive: true })
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const target = `${options.outPath}${suffix}`
    if (existsSync(target)) unlinkSync(target)
  }

  const ftsEnabled = options.fts ?? true
  const db = new Database(options.outPath, { create: true })

  let ramCount = 0
  let wdCount = 0
  let wdMappedCount = 0
  let wdKeywordCount = 0
  let wdRelatedCount = 0

  try {
    db.exec(`
      PRAGMA journal_mode = OFF;
      PRAGMA synchronous = OFF;
      PRAGMA temp_store = MEMORY;
      PRAGMA foreign_keys = OFF;
    `)

    createSchema(db, { fts: ftsEnabled })

    if (options.ramCsvPath) {
      const text = readFileSync(options.ramCsvPath, "utf8")
      const rows = parseCsv(text)

      // Skip header row if first column is non-numeric (e.g. "index")
      const startIndex =
        rows.length > 0 && Number.isNaN(Number.parseInt(rows[0][0].trim(), 10))
          ? 1
          : 0

      const insertRam = db.prepare(
        `INSERT INTO ram_tags (id, tag, tag_zh, tag_ko, description_ko)
         VALUES (?, ?, ?, ?, ?)`,
      )

      const txRam = db.transaction(() => {
        for (let i = startIndex; i < rows.length; i++) {
          const row = rows[i]
          if (row.length === 1 && row[0].trim() === "") continue
          const parsed = parseRamRow(row, i + 1)
          insertRam.run(
            parsed.id,
            parsed.tag,
            parsed.tagZh,
            parsed.tagKo,
            parsed.descriptionKo,
          )
          ramCount++
        }
      })
      txRam()

      if (ftsEnabled) {
        db.exec(`
          INSERT INTO ram_tags_fts(ram_tags_fts) VALUES('rebuild');
          INSERT INTO ram_tags_fts(ram_tags_fts) VALUES('optimize');
          INSERT INTO ram_tags_fts_word(ram_tags_fts_word) VALUES('rebuild');
          INSERT INTO ram_tags_fts_word(ram_tags_fts_word) VALUES('optimize');
        `)
      }
    }

    if (options.wdCsvPath) {
      const wdKeywordMap = options.wdMapCsvPath
        ? parseWdKeywordMap(
            parseCsv(readFileSync(options.wdMapCsvPath, "utf8")),
          )
        : null

      const text = readFileSync(options.wdCsvPath, "utf8")
      const rows = parseCsv(text)

      const insertWd = db.prepare(
        `INSERT INTO wd_tags (
           tag, tag_ko, danbooru_category, post_count,
           category_1, category_2, category_3, description_ko, is_copyright_tag
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      const insertKw = db.prepare(
        `INSERT INTO wd_tag_keywords (tag_id, seq, keyword) VALUES (?, ?, ?)`,
      )
      const insertRel = db.prepare(
        `INSERT INTO wd_tag_related (tag_id, seq, related_tag) VALUES (?, ?, ?)`,
      )
      const insertWdFts = ftsEnabled
        ? db.prepare(
            `INSERT INTO wd_tags_fts (rowid, tag, tag_ko, keywords, description_ko) VALUES (?, ?, ?, ?, ?)`,
          )
        : null
      const insertWdFtsWord = ftsEnabled
        ? db.prepare(
            `INSERT INTO wd_tags_fts_word (rowid, tag, tag_ko, keywords, description_ko) VALUES (?, ?, ?, ?, ?)`,
          )
        : null

      const txWd = db.transaction(() => {
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i]
          if (row.length === 1 && row[0].trim() === "") continue
          const parsed = parseWdRow(row, i + 1)
          const tagKo = wdKeywordMap?.get(parsed.tag) ?? null
          if (tagKo !== null) wdMappedCount++

          const res = insertWd.run(
            parsed.tag,
            tagKo,
            parsed.danbooruCategory,
            parsed.postCount,
            parsed.category1,
            parsed.category2,
            parsed.category3,
            parsed.descriptionKo,
            parsed.isCopyrightTag ? 1 : 0,
          )
          const tagId = Number(res.lastInsertRowid)
          wdCount++

          for (let k = 0; k < parsed.keywords.length; k++) {
            insertKw.run(tagId, k, parsed.keywords[k])
            wdKeywordCount++
          }

          for (let r = 0; r < parsed.relatedTags.length; r++) {
            insertRel.run(tagId, r, parsed.relatedTags[r])
            wdRelatedCount++
          }

          if (insertWdFts && insertWdFtsWord) {
            const keywordsJoined = parsed.keywords.join(", ")
            insertWdFts.run(
              tagId,
              parsed.tag,
              tagKo ?? "",
              keywordsJoined,
              parsed.descriptionKo,
            )
            insertWdFtsWord.run(
              tagId,
              parsed.tag,
              tagKo ?? "",
              keywordsJoined,
              parsed.descriptionKo,
            )
          }
        }
      })
      txWd()

      if (ftsEnabled) {
        db.exec(`
          INSERT INTO wd_tags_fts(wd_tags_fts) VALUES('optimize');
          INSERT INTO wd_tags_fts_word(wd_tags_fts_word) VALUES('optimize');
        `)
      }
    }

    const insertMeta = db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?)`)
    const txMeta = db.transaction(() => {
      insertMeta.run("schema_version", SCHEMA_VERSION)
      insertMeta.run("fts_enabled", ftsEnabled ? "1" : "0")
      insertMeta.run("created_at", new Date().toISOString())
      insertMeta.run("ram_count", String(ramCount))
      insertMeta.run("wd_count", String(wdCount))
      insertMeta.run("wd_mapped_count", String(wdMappedCount))
      insertMeta.run("wd_keyword_count", String(wdKeywordCount))
      insertMeta.run("wd_related_count", String(wdRelatedCount))
      if (options.ramCsvPath)
        insertMeta.run("ram_source", basename(options.ramCsvPath))
      if (options.wdCsvPath)
        insertMeta.run("wd_source", basename(options.wdCsvPath))
      if (options.wdMapCsvPath)
        insertMeta.run("wd_map_source", basename(options.wdMapCsvPath))
    })
    txMeta()

    db.exec(`
      PRAGMA foreign_keys = ON;
      ANALYZE;
      PRAGMA journal_mode = DELETE;
      VACUUM;
    `)
  } finally {
    db.close()
  }

  return {
    ramCount,
    wdCount,
    wdMappedCount,
    wdKeywordCount,
    wdRelatedCount,
    elapsedMs: Math.round(performance.now() - startedAt),
  }
}
