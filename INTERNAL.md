# tag-converter

RAM(Recognize Anything Model) 및 WD/Danbooru 한국어 태그 CSV를 정규화된 단일 SQLite 데이터베이스(`bun:sqlite`, 외부 의존성 없음)로 변환하는 도구입니다.

## 요구 사항

- [Bun](https://bun.sh/) (내장 `bun:sqlite` 사용)

## 사용법

```bash
bun run tools/tag-converter/src/cli.ts \
  --ram ./models/ram_tag_list_ko.csv \
  --wd ./models/danbooru-tags-wrt-kr-2026-11-10.csv \
  --wd-map ./models/wd_tag_keyword_map.csv \
  --out ./models/tags.sqlite
```

`--ram` 또는 `--wd` 중 하나만 지정해서 변환할 수도 있습니다. FTS5 가상 테이블 없이 경량 정규화 DB만 생성하려면 `--no-fts` 옵션을 추가하세요.

## 입력 CSV 형식

- **RAM CSV** (헤더 포함 5컬럼): `index,영문 원문,중국어 원문,한국어 번역,한국어 설명`
- **WD CSV** (헤더 없음 4컬럼): `tag,danbooru_category(0~5),post_count,raw_string`
  - `raw_string`: `[cat1 > cat2 > cat3] 설명. <키워드> kw1, kw2. <연관태그> rel1, rel2.`

- **WD 대표 키워드 맵 CSV** (선택, `--wd-map`, 2컬럼): `tag,keyword` (`wd_tags.tag_ko`에 매핑)

## SQLite 스키마

| 테이블              | 설명                                                                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta`              | 스키마 버전, 생성 시각, 건수, 원본 파일명                                                                                                          |
| `ram_tags`          | RAM 태그 (`id`, `tag`, `tag_zh`, `tag_ko`, `description_ko`)                                                                                       |
| `ram_tags_fts`      | `ram_tags`용 FTS5 (`trigram`, 3글자 이상 부분 검색)                                                                                                |
| `ram_tags_fts_word` | `ram_tags`용 FTS5 (`unicode61`, 1~2글자 어절 접두사 검색)                                                                                          |
| `wd_tags`           | WD 태그 (`id`, `tag`, `tag_ko`, `danbooru_category`, `post_count`, `category_1`, `category_2`, `category_3`, `description_ko`, `is_copyright_tag`) |
| `wd_tag_keywords`   | WD `<키워드>` 1:N 자식 테이블 (`tag_id`, `seq`, `keyword`)                                                                                         |
| `wd_tag_related`    | WD `<연관태그>` 1:N 자식 테이블 (`tag_id`, `seq`, `related_tag`)                                                                                   |
| `wd_tags_fts`       | `wd_tags`용 FTS5 (`trigram`, 3글자 이상 부분 검색, `rowid = wd_tags.id`)                                                                           |
| `wd_tags_fts_word`  | `wd_tags`용 FTS5 (`unicode61`, 1~2글자 어절 접두사 검색, `rowid = wd_tags.id`)                                                                     |

## 쿼리 예시

```sql
-- 1. WD 자동완성 (정확 일치 최상단 + 나머지는 post_count DESC)
--    1~2글자: wd_tags_fts_word MATCH '여자*'
--    3글자+:  wd_tags_fts MATCH '"고해상도"'
WITH exact_hits AS (
  SELECT id, 1 AS tier FROM wd_tags WHERE tag = '여자' COLLATE NOCASE
  UNION
  SELECT tag_id AS id, 1 AS tier FROM wd_tag_keywords WHERE keyword = '여자' COLLATE NOCASE
),
fts_hits AS (
  SELECT rowid AS id, 2 AS tier FROM wd_tags_fts_word WHERE wd_tags_fts_word MATCH '여자*'
),
merged AS (
  SELECT id, MIN(tier) AS tier
  FROM (SELECT * FROM exact_hits UNION ALL SELECT * FROM fts_hits)
  GROUP BY id
)
SELECT w.tag, w.post_count, w.category_1, w.category_2, w.description_ko
FROM merged m
JOIN wd_tags w ON w.id = m.id
ORDER BY m.tier ASC, w.post_count DESC
LIMIT 20;

-- 2. RAM 한글 검색 (1~2글자는 ram_tags_fts_word, 3글자 이상은 ram_tags_fts)
SELECT r.id, r.tag, r.tag_ko, r.description_ko
FROM ram_tags_fts_word f
JOIN ram_tags r ON r.id = f.rowid
WHERE ram_tags_fts_word MATCH '에어*'
LIMIT 20;
```
