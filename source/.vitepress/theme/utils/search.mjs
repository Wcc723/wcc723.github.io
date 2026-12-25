// ⌘K 搜尋的資料處理：/content.json（hexo-generator-json-content 格式）加上已上線的工具，
// 只比對標題、分類、標籤（工具比對名稱、用途和關鍵字），跟 Hexo 版的行為相同。
// 只用標準 JavaScript，元件和 node:test 都能 import。

import { dateFromPath } from './format.mjs'

const names = (list) => (Array.isArray(list) ? list.map((x) => (typeof x === 'string' ? x : x?.name ?? '')).filter(Boolean) : [])

const toUrl = (p) => {
  const u = String(p ?? '')
  if (!u || /^https?:\/\//.test(u) || u.startsWith('/')) return u
  return `/${u}`
}

/** 空白分開的詞，轉小寫 */
const words = (query) => String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean)

// 全形英數和半形也有的符號轉半形（ｎｏｄｅ．ｊｓ → node.js）。一個字換一個字，長度不變，標黃字的位置才對得上
const half = (s) => s.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))

// 中文（含注音、日文、韓文）和英數相接的地方。不用 lookbehind：iOS 16.3 以前的 Safari 看不懂，整個檔會壞掉
const CJK = '\\p{Script=Han}\\p{Script=Bopomofo}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}'
const EDGE = new RegExp(`[a-z0-9](?=[${CJK}])|[${CJK}](?=[a-z0-9])`, 'gu')
/** 全形轉半形，再從中英數字相接的地方切開：「ｖｓｃｏｄｅ中文」→ vscode、中文 */
const pieces = (query) => words(half(words(query).join(' ')).replace(EDGE, '$& '))

/** content.json → [{ kind: 'post', title, url, date, category, hay }] */
export function buildPostIndex(data) {
  const posts = Array.isArray(data) ? data : Array.isArray(data?.posts) ? data.posts : []
  return posts.map((p) => {
    const cats = names(p.categories)
    const tags = names(p.tags)
    const url = toUrl(p.path ?? p.permalink)
    return {
      kind: 'post',
      title: p.title || '（無標題）',
      url,
      date: dateFromPath(url) || String(p.date ?? '').slice(0, 10),
      category: cats[0] ?? '',
      hay: [p.title ?? '', ...cats, ...tags].join(' ').toLowerCase()
    }
  })
}

/** 工具清單（theme/tools.mjs 的格式）→ [{ kind: 'tool', title, url, description, hay }] */
export function buildToolIndex(tools) {
  return (Array.isArray(tools) ? tools : []).map((t) => ({
    kind: 'tool',
    title: t.name,
    url: `/${t.slug}/`,
    description: t.description ?? '',
    hay: [t.name, t.description ?? '', ...(t.keywords ?? [])].join(' ').toLowerCase()
  }))
}

/**
 * S 版起的工具：fm.site.tools（shared/shell/tools.mjs 的 siteToolLinks()，主站首頁規格 F.7）。
 * 名稱是頁面語系的 label，連結用 href（完整網址，不經 withBase），keywords 照 tool-card 的。
 */
export function buildSiteToolIndex(links) {
  return (Array.isArray(links) ? links : []).map((t) => ({
    kind: 'tool',
    title: t.label,
    url: t.href,
    description: t.summary ?? '',
    hay: [t.label, t.summary ?? '', ...(t.keywords ?? [])].join(' ').toLowerCase()
  }))
}

/**
 * 每個詞都要出現。照打的字就找得到的排前面，全形轉半形、中英數字切開才找到的接在後面；
 * 兩段裡面都是工具在文章前面，其餘照原本順序（文章是新到舊）
 */
export function searchIndex(entries, query, limit = 50) {
  const whole = words(query)
  const cut = pieces(query)
  if (!whole.length) return []
  const groups = [[], [], [], []]
  for (const e of entries) {
    const typed = whole.every((t) => e.hay.includes(t))
    if (!typed && !cut.every((t) => half(e.hay).includes(t))) continue
    groups[(typed ? 0 : 2) + (e.kind === 'tool' ? 0 : 1)].push(e)
  }
  return groups.flat().slice(0, limit)
}

/** 把標題切成 [{ text, hit }]，元件用 <mark> 標出命中的字，不用 v-html */
export function highlightParts(text, query) {
  const src = String(text ?? '')
  const terms = pieces(query)
  if (!terms.length || !src) return [{ text: src, hit: false }]
  const lower = half(src.toLowerCase())
  const marks = new Array(src.length).fill(false)
  for (const t of terms) {
    let i = lower.indexOf(t)
    while (i !== -1) {
      for (let k = i; k < i + t.length; k++) marks[k] = true
      i = lower.indexOf(t, i + t.length)
    }
  }
  const parts = []
  for (let i = 0; i < src.length; i++) {
    const last = parts[parts.length - 1]
    if (last && last.hit === marks[i]) last.text += src[i]
    else parts.push({ text: src[i], hit: marks[i] })
  }
  return parts
}
