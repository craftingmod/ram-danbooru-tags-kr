export interface RamTagRow {
  id: number;
  tag: string;
  tagZh: string;
  tagKo: string;
  descriptionKo: string;
}

export interface WdTagRow {
  tag: string;
  danbooruCategory: number;
  postCount: number;
  category1: string | null;
  category2: string | null;
  category3: string | null;
  descriptionKo: string;
  isCopyrightTag: boolean;
  keywords: string[];
  relatedTags: string[];
}

const KEYWORD_MARKER = "<키워드>";
const RELATED_MARKER = "<연관태그>";
const COPYRIGHT_TAG_SUFFIX = "·저작권 태그";

function dedupeOrdered(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const item = raw.trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}

function splitCommaList(segment: string): string[] {
  const cleaned = segment.trim().replace(/\.$/, "").trim();
  if (!cleaned) return [];
  return dedupeOrdered(cleaned.split(", "));
}

/**
 * Parse a RAM CSV row:
 * `index, 영문 원문, 중국어 원문, 한국어 번역, 한국어 설명`
 */
export function parseRamRow(row: string[], lineNumber: number): RamTagRow {
  if (row.length < 5) {
    throw new Error(`RAM CSV line ${lineNumber}: expected 5 columns, got ${row.length}`);
  }

  const id = Number.parseInt(row[0].trim(), 10);
  if (!Number.isFinite(id)) {
    throw new Error(`RAM CSV line ${lineNumber}: invalid index "${row[0]}"`);
  }

  const tag = row[1].trim();
  const tagZh = row[2].trim();
  const tagKo = row[3].trim();
  const descriptionKo = row[4].trim();

  if (!tag) {
    throw new Error(`RAM CSV line ${lineNumber}: empty English tag`);
  }

  return { id, tag, tagZh, tagKo, descriptionKo };
}

/**
 * Parse a headless WD/Danbooru CSV row:
 * `tag, danbooru_category (0..5), post_count, raw_string`
 *
 * raw_string format:
 * `[cat1 > cat2 > cat3] description. <키워드> kw1, kw2. <연관태그> rel1, rel2.`
 */
export function parseWdRow(row: string[], lineNumber: number): WdTagRow {
  if (row.length < 4) {
    throw new Error(`WD CSV line ${lineNumber}: expected 4 columns, got ${row.length}`);
  }

  const tag = row[0].trim();
  const danbooruCategory = Number.parseInt(row[1].trim(), 10);
  const postCount = Number.parseInt(row[2].trim(), 10);
  const raw = row[3].trim();

  if (!tag) {
    throw new Error(`WD CSV line ${lineNumber}: empty tag`);
  }
  if (!Number.isFinite(danbooruCategory)) {
    throw new Error(`WD CSV line ${lineNumber}: invalid danbooru_category "${row[1]}"`);
  }
  if (!Number.isFinite(postCount)) {
    throw new Error(`WD CSV line ${lineNumber}: invalid post_count "${row[2]}"`);
  }

  // 1. Leading [cat1 > cat2 > cat3]
  let category1: string | null = null;
  let category2: string | null = null;
  let category3: string | null = null;
  let rest = raw;

  const catMatch = raw.match(/^\[([^\]]*)\]\s*(.*)$/s);
  if (catMatch) {
    const cats = catMatch[1]
      .split(" > ")
      .map((s) => s.trim())
      .filter(Boolean);
    category1 = cats[0] ?? null;
    category2 = cats[1] ?? null;
    category3 = cats.length > 3 ? cats.slice(2).join(" > ") : (cats[2] ?? null);
    rest = catMatch[2];
  }

  // 2. Split description / <키워드> / <연관태그>
  const kwIdx = rest.indexOf(KEYWORD_MARKER);
  const relIdx = rest.indexOf(RELATED_MARKER);

  let descriptionKo = "";
  let keywords: string[] = [];
  let relatedTags: string[] = [];

  if (kwIdx !== -1) {
    descriptionKo = rest.slice(0, kwIdx).trim();
    const kwSlice =
      relIdx !== -1 && relIdx > kwIdx
        ? rest.slice(kwIdx + KEYWORD_MARKER.length, relIdx)
        : rest.slice(kwIdx + KEYWORD_MARKER.length);
    keywords = splitCommaList(kwSlice);
  } else if (relIdx !== -1) {
    descriptionKo = rest.slice(0, relIdx).trim();
  } else {
    descriptionKo = rest.trim();
  }

  if (relIdx !== -1) {
    const relSlice = rest.slice(relIdx + RELATED_MARKER.length);
    relatedTags = splitCommaList(relSlice);
  }

  descriptionKo = descriptionKo.replace(/\.$/, "").trim();

  let isCopyrightTag = false;
  if (descriptionKo.endsWith(COPYRIGHT_TAG_SUFFIX)) {
    isCopyrightTag = true;
    descriptionKo = descriptionKo.slice(0, -COPYRIGHT_TAG_SUFFIX.length).trim();
  }

  return {
    tag,
    danbooruCategory,
    postCount,
    category1,
    category2,
    category3,
    descriptionKo,
    isCopyrightTag,
    keywords,
    relatedTags,
  };
}

/**
 * Parse a WD representative Korean keyword map CSV:
 * `tag,keyword` (optional header row)
 */
export function parseWdKeywordMap(rows: string[][]): Map<string, string> {
  const map = new Map<string, string>();
  if (rows.length === 0) return map;

  const firstTag = rows[0][0]?.trim().toLowerCase();
  const firstKw = rows[0][1]?.trim().toLowerCase();
  const startIndex = firstTag === "tag" && (firstKw === "keyword" || firstKw === "tag_ko") ? 1 : 0;

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    if (row.length === 1 && row[0].trim() === "") continue;
    if (row.length < 2) {
      throw new Error(`WD map CSV line ${i + 1}: expected 2 columns, got ${row.length}`);
    }
    const tag = row[0].trim();
    const keyword = row[1].trim();
    if (tag && keyword) {
      map.set(tag, keyword);
    }
  }

  return map;
}
