import { resolve } from "node:path"

export const DataDir = resolve(import.meta.dir, "../data")

export const hfURL =
  "https://huggingface.co/datasets/craftingmod/ram-danbooru-tags-kr"

const hfResolve = `${hfURL}/resolve/main`

export const hfRAMTagsKR = `${hfResolve}/dataset/ram_tag_list_ko.csv`
export const hfWDKeyword = `${hfResolve}/dataset/wd_tag_keyword_map.csv`
export const hfMenKR = `https://huggingface.co/datasets/mengod-hf/danbooru-tags-kr/resolve/main/with%20related%20tags/danbooru-tags-wrt-kr-2026-11-10.csv`

export const hfRAMTags = ``
