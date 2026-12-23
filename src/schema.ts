import type { Database } from "bun:sqlite"

export const SCHEMA_VERSION = "1"

export interface SchemaOptions {
  fts: boolean
}

export function createSchema(
  db: Database,
  options: SchemaOptions = { fts: true },
): void {
  db.exec(`
    CREATE TABLE meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- RAM (Recognize Anything Model) tags
    CREATE TABLE ram_tags (
      id             INTEGER PRIMARY KEY,
      tag            TEXT NOT NULL UNIQUE,
      tag_zh         TEXT NOT NULL,
      tag_ko         TEXT NOT NULL,
      description_ko TEXT NOT NULL
    );

    CREATE INDEX idx_ram_tags_tag_nocase ON ram_tags(tag COLLATE NOCASE);
    CREATE INDEX idx_ram_tags_ko ON ram_tags(tag_ko COLLATE NOCASE);

    -- WD / Danbooru tags
    CREATE TABLE wd_tags (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      tag               TEXT NOT NULL UNIQUE,
      tag_ko            TEXT,
      danbooru_category INTEGER NOT NULL,
      post_count        INTEGER NOT NULL DEFAULT 0,
      category_1        TEXT,
      category_2        TEXT,
      category_3        TEXT,
      description_ko    TEXT NOT NULL,
      is_copyright_tag  INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX idx_wd_tags_tag_nocase ON wd_tags(tag COLLATE NOCASE);
    CREATE INDEX idx_wd_tags_ko ON wd_tags(tag_ko COLLATE NOCASE);
    CREATE INDEX idx_wd_tags_danbooru_cat ON wd_tags(danbooru_category, post_count DESC);
    CREATE INDEX idx_wd_tags_cat1 ON wd_tags(category_1);
    CREATE INDEX idx_wd_tags_cat12 ON wd_tags(category_1, category_2);
    CREATE INDEX idx_wd_tags_cat123 ON wd_tags(category_1, category_2, category_3);
    CREATE INDEX idx_wd_tags_post_count ON wd_tags(post_count DESC);

    -- 1:N keywords for WD tags
    CREATE TABLE wd_tag_keywords (
      tag_id  INTEGER NOT NULL REFERENCES wd_tags(id) ON DELETE CASCADE,
      seq     INTEGER NOT NULL,
      keyword TEXT NOT NULL,
      PRIMARY KEY (tag_id, seq),
      UNIQUE (tag_id, keyword)
    );

    CREATE INDEX idx_wd_tag_keywords_keyword ON wd_tag_keywords(keyword COLLATE NOCASE, tag_id);

    -- 1:N related tags for WD tags
    CREATE TABLE wd_tag_related (
      tag_id      INTEGER NOT NULL REFERENCES wd_tags(id) ON DELETE CASCADE,
      seq         INTEGER NOT NULL,
      related_tag TEXT NOT NULL,
      PRIMARY KEY (tag_id, seq),
      UNIQUE (tag_id, related_tag)
    );

    CREATE INDEX idx_wd_tag_related_target ON wd_tag_related(related_tag COLLATE NOCASE);
  `)

  if (options.fts) {
    db.exec(`
      CREATE VIRTUAL TABLE ram_tags_fts USING fts5(
        tag,
        tag_ko,
        description_ko,
        content='ram_tags',
        content_rowid='id',
        tokenize='trigram'
      );

      CREATE VIRTUAL TABLE ram_tags_fts_word USING fts5(
        tag,
        tag_ko,
        description_ko,
        content='ram_tags',
        content_rowid='id',
        tokenize='unicode61'
      );

      -- FTS5 trigram index for 3+ char substring search (rowid = wd_tags.id)
      CREATE VIRTUAL TABLE wd_tags_fts USING fts5(
        tag,
        tag_ko,
        keywords,
        description_ko,
        tokenize='trigram'
      );

      -- FTS5 unicode61 index for 1-2 char word prefix search (rowid = wd_tags.id)
      CREATE VIRTUAL TABLE wd_tags_fts_word USING fts5(
        tag,
        tag_ko,
        keywords,
        description_ko,
        tokenize='unicode61'
      );
    `)
  }
}
