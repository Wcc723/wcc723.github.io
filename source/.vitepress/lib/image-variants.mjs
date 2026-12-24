// 文章圖片的縮小版（站長 2026-12-24「圖片或各項資源一定要壓縮」）。只在 Node 端執行。
// 清單 image-variants.json 由 npm run images:variants 產生（scripts/image-variants.mjs），不手改：
//   { images: { <原圖網址>: { w, h, asCard?, card?, body? } } }，card、body 是 R2 的 key，沒有就代表原圖已經夠小；
//   { gone: 403 } 是原圖早就打不開的舊文，照舊放原網址。
// 原圖的網址一律留在 src（Google 圖片收錄的是它），縮小版只放 srcset；srcset 只有一個候選、沒有 src 的份，瀏覽器一定挑它。
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

export const MANIFEST_FILE = fileURLToPath(new URL('./image-variants.json', import.meta.url))
export const PUBLIC_BASE = 'https://img.casper.tw'
/** 自己的圖才產縮小版：R2 與舊的 Firebase。別人網站的圖不複製 */
export const OWN_HOSTS = ['img.casper.tw', 'firebasestorage.googleapis.com']

let cache = null
export function imageVariants() {
  if (!cache) cache = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')).images
  return cache
}

export function isOwnImage(url) {
  try { return OWN_HOSTS.includes(new URL(url).host) } catch { return false }
}

const variantUrl = (key) => (key ? `${PUBLIC_BASE}/${key}` : null)
const decodeAmp = (s) => String(s).replace(/&amp;/g, '&')

/** 列表卡片封面的縮圖；沒有回 null */
export const cardVariant = (url, images = imageVariants()) => variantUrl(images[url]?.card)

/** 內文大小的縮小版；沒有回 null */
export const bodyVariant = (url, images = imageVariants()) => variantUrl(images[decodeAmp(url)]?.body)

// 網址有空白時寫成 <…>，markdown-it 輸出時空白變 %20，清單的 key 也用 %20
const BODY_IMG_RE = /!\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^)\s>]+))(?:\s+["'][^"']*["'])?\s*\)|<img(?=\s)[^>]*?\ssrc\s*=\s*['"]?([^\s'">]+)/gi

/** 一篇文章用到的圖：front matter 的 thumbnail 加內文（含 HTML 的 <img>） */
export function postImages(post) {
  const out = new Set(post.thumbnail ? [post.thumbnail] : [])
  for (const m of String(post.content ?? '').replace(/<!--[\s\S]*?-->/g, '').matchAll(BODY_IMG_RE)) out.add(decodeAmp(m[1]?.replace(/ /g, '%20') ?? m[2] ?? m[3]))
  return [...out]
}

/**
 * markdown-it 外掛：清單裡的內文圖加 srcset（有縮小版才加）、width、height（先留位置，圖載入時內文不跳），
 * 第二張起 loading="lazy"。作者自己寫過的屬性不蓋掉。HTML 的 <img> 只加 srcset 與 lazy，寬高照作者寫的。
 */
export function imageVariantsPlugin(md, { images = null } = {}) {
  md.core.ruler.push('image_variants', (state) => {
    const list = images ?? imageVariants()
    let seen = 0
    const attrsFor = (src, withSize) => {
      const first = seen++ === 0
      const row = list[decodeAmp(src)]
      if (!row || row.gone) return []
      const out = []
      if (row.body) out.push(['srcset', variantUrl(row.body)])
      if (withSize) out.push(['width', String(row.w)], ['height', String(row.h)])
      if (!first) out.push(['loading', 'lazy'])
      out.push(['decoding', 'async'])
      return out
    }
    const html = (t) => {
      t.content = t.content.replace(/<img\s[^>]*>/gi, (tag) => {
        const src = /\ssrc\s*=\s*['"]?([^\s'">]+)/i.exec(tag)?.[1]
        if (!src) return tag
        const add = attrsFor(src, false).filter(([k]) => !new RegExp(`\\s${k}\\s*=`, 'i').test(tag))
        return add.length ? tag.replace(/^<img/i, (s) => `${s}${add.map(([k, v]) => ` ${k}="${v}"`).join('')}`) : tag
      })
    }
    const walk = (tokens) => {
      for (const t of tokens) {
        if (t.type === 'image') { for (const [k, v] of attrsFor(t.attrGet('src') ?? '', true)) if (t.attrGet(k) == null) t.attrSet(k, v) } else if (t.type === 'html_block' || t.type === 'html_inline') html(t)
        else if (t.children) walk(t.children)
      }
    }
    walk(state.tokens)
  })
}
