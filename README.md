## ram-danbooru-tags-kr

[nyantong](https://github.com/nyantong)님 기반 mengod-hf님의 [danbooru-tags-kr](https://huggingface.co/datasets/mengod-hf/danbooru-tags-kr) 번역 데이터셋과 LLM으로 자체 번역한 [recognize anything](https://github.com/xinyu1205/recognize-anything) 한국어 번역 데이터셋을 SQLite로 빌드하는 스크립트 입니다.

실제 데이터셋 및 결과물은 [HuggingFace](https://huggingface.co/datasets/craftingmod/ram-danbooru-tags-kr)에서 확인 가능합니다.

## 빌드 방법

[Bun 설치](https://bun.com/docs/quickstart) 후

```sh
bun run build                  # data/에 fetch 후 dist/tags.sqlite 생성
bun run build --no-fts         # FTS5 없이 dist/tags_nofts.sqlite 생성
bun run build --force          # CSV 강제 재다운로드 후 빌드
bun run build --out ./out.sqlite
```

## 테이블 구조

### `ram_tags`

RAM(Recognize Anything Model) 태그 테이블입니다.

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY` | 원본 CSV 인덱스 |
| `tag` | `TEXT NOT NULL UNIQUE` | 영문 태그 원문 |
| `tag_zh` | `TEXT NOT NULL` | 중국어 태그 원문 |
| `tag_ko` | `TEXT NOT NULL` | 한국어 번역 |
| `description_ko` | `TEXT NOT NULL` | 한국어 설명 |

### `wd_tags`

WD/Danbooru 태그 테이블입니다.

| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | 태그 고유 ID |
| `tag` | `TEXT NOT NULL UNIQUE` | 영문 태그 원문 |
| `tag_ko` | `TEXT` | 대표 한국어 키워드 (`wd_tag_keyword_map.csv` 매핑, 없으면 `NULL`) |
| `danbooru_category` | `INTEGER NOT NULL` | Danbooru 카테고리 코드 (0~5) |
| `post_count` | `INTEGER NOT NULL DEFAULT 0` | 게시물 수 |
| `category_1` | `TEXT` | 1차 분류 |
| `category_2` | `TEXT` | 2차 분류 |
| `category_3` | `TEXT` | 3차 분류 |
| `description_ko` | `TEXT NOT NULL` | 한국어 설명 |
| `is_copyright_tag` | `INTEGER NOT NULL DEFAULT 0` | 저작권 태그 여부 (`0` 또는 `1`) |

## 라이센스

[LICENSE](./LICENSE) 및
[THIRD_PARTY_LICENSE](./THIRD_PARTY_LICENSE.md)를 참조해주세요.