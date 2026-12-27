// 這個站的操作測試設定（kit.mjs 讀）與共用的小工具。
// 要比對的答案從 source/_posts/ 的原始檔與 tools.json 自己算，不拿產物裡的 content.json、frontmatter 來比，才抓得到兩邊一起錯。
import { readFileSync, readdirSync } from 'node:fs'
import matter from 'gray-matter'
import { SITE_ICONS } from '../../source/.vitepress/theme/shared/shell/site.mjs'

const src = (path) => new URL(`../../source/${path}`, import.meta.url)
export const TOOLS = JSON.parse(readFileSync(src('.vitepress/theme/shared/data/tools.json'), 'utf8')).tools
/** 已發布的文章，新到舊，同一天照檔名：{ title, category, tags, url, date, css, body }，css 是舊文示範用的樣式檔。url 編碼成瀏覽器回的樣子，中文檔名才比得對 */
export const POSTS = readdirSync(src('_posts/')).filter((f) => f.endsWith('.md')).flatMap((file) => {
  const { data, content } = matter(readFileSync(src(`_posts/${file}`), 'utf8')), [, y, m, d, slug] = /^(\d{4})-(\d\d)-(\d\d)-(.+)\.md$/.exec(file)
  const category = String(data.category).trim(), tags = [data.tags ?? []].flat().map(String)
  return data.published === false ? [] : [{ file, title: String(data.title).trim(), category, tags, url: encodeURI(`/${category}/${y}/${m}/${d}/${slug}/`), date: `${y}-${m}-${d}`, css: [data.cssdemo ?? []].flat().filter(Boolean), body: content }]
}).sort((a, b) => (a.date === b.date ? (a.file < b.file ? -1 : 1) : a.date < b.date ? 1 : -1))
/** 同名的取最舊那一篇：之後用同一個檔名重寫，測試還是用原本這篇 */
export const post = (slug) => POSTS.findLast((p) => p.url.endsWith(`/${slug}/`))
export const full = (p) => `https://www.casper.tw${p.url}`
/** 原始檔裡的程式碼區塊與 h2、h3（程式碼裡的 # 不算） */
export const fences = (p) => [...p.body.matchAll(/^```(\w*)[^\n]*\n([\s\S]*?)\n```[ \t]*$/gm)].map(([, lang, code]) => ({ lang, code }))
export const headings = (p) => [...p.body.replace(/^```[\s\S]*?\n```[ \t]*$/gm, '').matchAll(/^#{2,3} +(.+?) *$/gm)].map((m) => m[1])
/** 工具在繁中頁的名稱與網址：有繁中版用繁中版，沒有就用它的預設語系 */
const zh = (t) => t.locales['zh-tw'] ?? t.locales[t.xDefaultLocale]
export const toolUrl = (t) => zh(t).url, toolName = (t) => zh(t).name

/**
 * 全部符合的，照順序，每列是 [標題, 網址]：工具在前、文章新到舊；每個詞都要出現在名稱、分類、標籤（工具是名稱、用途、關鍵字）裡。
 * 照打的字找得到的先列，全形轉半形、中英數字切開（「flex排版」當成 flex 和排版）才找到的接在後面。寫法跟網站的不同，才抓得到兩邊一起錯
 */
export const allHits = (q) => {
  const same = (s) => s, narrow = (s) => s.replace(/[\uff01-\uff5e]/g, (c) => c.normalize('NFKC')), typed = q.toLowerCase().trim().split(/\s+/), cut = typed.map(narrow).flatMap((t) => t.match(/[a-z\d]+|[^a-z\d]+/g).reduce((all, x) => { const last = all.at(-1) ?? ''; if (last && !(/[a-z\d]$/.test(last) && /^\p{Lo}/u.test(x)) && !(/\p{Lo}$/u.test(last) && /^[a-z\d]/.test(x))) all[all.length - 1] += x; else all.push(x); return all }, []))
  const find = (terms, as) => {
    const has = (list) => terms.every((t) => as(list.join(' ').toLowerCase()).includes(t))
    const tools = TOOLS.filter((t) => has([toolName(t), t.locales['zh-tw']?.summary, ...(t.keywords ?? [])])).sort((a, b) => !a.locales['zh-tw'] - !b.locales['zh-tw'])
    return [...tools.map((t) => [toolName(t), toolUrl(t)]), ...POSTS.filter((x) => has([x.title, x.category, ...x.tags])).map((x) => [x.title.replace(/\s+/g, ' '), full(x)])]
  }
  const first = find(typed, same), urls = new Set(first.map(([, url]) => url))
  return [...first, ...find(cut, narrow).filter(([, url]) => !urls.has(url))]
}
/** 畫面上列得出來的，最多 50 筆 */
export const hits = (q) => allHits(q).slice(0, 50)

/** 看得見的那幾個元素的字 */
export const texts = (p, q) => p.eval((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').trim()), q)
/** 每張文章卡、每一列封存連到哪。要完整網址：只比路徑的話，連到別的網域也會過 */
export const links = (p, q) => p.eval((s) => [...document.querySelectorAll(s)].map((a) => a.href), q)
/** 分批載入的元件接手了沒（Vue 把按鈕的事件記在元素的 Symbol 上） */
export const alive = (p, q) => p.wait((s) => { const e = document.querySelector(s); return !!e && Object.getOwnPropertySymbols(e).length > 0 }, { args: [q] })

/** 這一頁分批載入的檔都載完了。Safari 還沒載完就換頁，會替被丟下的那一頁報 module script failed；讀者看不到，新的那頁和按上一頁都正常 */
export const loaded = (p) => p.wait(() => [...document.querySelectorAll('link[rel=modulepreload]')].every((l) => performance.getEntriesByName(l.href).some((e) => e.responseEnd > 0)))

/** 真的滑一下：手機用手指、電腦用滾輪。從畫面上的 (x, y) 開始，往右看 dx、往下看 dy。只有 Chrome 有 */
export async function swipe(p, x, y, dx, dy) {
  if (!p.phone) { await p.raw.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: dx, deltaY: dy }); return }
  const touch = (type, k) => p.raw.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x - dx * k, y: y - dy * k }] })
  await touch('touchStart', 0); for (let i = 1; i <= 10; i += 1) await touch('touchMove', i / 10); await touch('touchEnd')
}

// 同一個網域底下的工具站不在這個 repo：只有 tools.json 寫的那個網址才給假頁，連錯了照樣 404
const HOMES = new Set(TOOLS.flatMap((t) => Object.values(t.locales).map((l) => l.url))), ART = new Set(TOOLS.flatMap((t) => [t.mark, ...(t.images ?? []).map((i) => i.src)]))
export const ok = (type, body) => ({ status: 200, headers: { 'content-type': type, 'access-control-allow-origin': '*' }, body }), pic = (w, h) => ok('image/svg+xml', `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`)
const fake = (q) => (HOMES.has(q.url) ? ok('text/html; charset=utf-8', `<!doctype html><html data-e2e-other><link rel="icon" href="data:,"><title>別的站</title><h1>${q.url}</h1>`) : ART.has(q.url) ? pic(1, 1) : null)
// 文章的圖要給原圖的比例：給一個小方塊的話，圖一載好版面就跳，測到的是假圖不是網站
const SIZE = new Map(Object.entries(JSON.parse(readFileSync(src('.vitepress/lib/image-variants.json'), 'utf8')).images).flatMap(([url, i]) => [url, ...[i.body, i.card].filter(Boolean).map((v) => `https://img.casper.tw/${v}`)].map((u) => [u, i])))
// 文章嵌的影片、簡報、示範、樣式（YouTube、CodePen…）給空的。只認原始檔寫的那個網址，所以發了新文章不用回來改
const EMBEDS = new Set([
  'https://public.codepenassets.com/embed/index.js', 'https://static.jsbin.com/js/embed.min.js', // <Embed> 換成的官方網址（components/demos/Embed.vue）
  ...POSTS.flatMap((x) => x.css.map((name) => `https://img.casper.tw/demoFile/css/${name}.css`)),
  ...POSTS.flatMap((x) => [...x.body.matchAll(/<(?:iframe|script|video|audio|source|link)\b[^>]*?\s(?:src|href)=["']((?:https?:)?\/\/[^"']+)/g)].map((m) => new URL(m[1].replaceAll('&amp;', '&'), 'https://www.casper.tw').href)),
])
const embed = (q) => (EMBEDS.has(q.url) ? ok({ document: 'text/html', script: 'text/javascript', stylesheet: 'text/css' }[q.type] ?? 'video/mp4', '') : null)
/** 測正式站也把文章嵌的東西換成空的：只看有沒有到那一篇的測試用。不然點到哪一篇，就連那篇的 YouTube、舊示範自己的錯一起算 */
export const blankEmbeds = (p) => p.route((q) => (p.live && q.type === 'stylesheet' ? oldCss(q) : embed(q)))
/** 舊示範的樣式檔用真的，壞了要報錯；只拿掉裡面用 http 抓的 Google 字型（瀏覽器一定會擋，2026-12-24 決定先不修） */
export const noOldFont = (css) => css.replace(/@import url\("http:\/\/fonts\.googleapis\.com\/[^)]*\);/g, '')
const oldCss = async (q) => { const r = await fetch(q.url); return r.ok ? ok('text/css', noOldFont(await r.text())) : null }
// 沒有做過尺寸的舊圖、示範用的外站圖（例如 Unsplash）：只認原始檔寫的那個網址
const PICS = new Set(POSTS.flatMap((x) => [...x.body.matchAll(/(?:https?:)?\/\/[^\s"'<>()\\]+/g)].flatMap(([u]) => { try { return new URL(u.replaceAll('&amp;', '&'), 'https://www.casper.tw').href } catch { return [] } })))
const photo = (q) => { if (q.type !== 'image') return null; const i = SIZE.get(q.url); return i?.w ? pic(i.w, i.h) : PICS.has(q.url) ? pic(1, 1) : null }
export default {
  origin: 'https://www.casper.tw',
  // 頁首是分批載入的元件，比 #app 晚接手，太早按沒有反應
  ready: `(() => { const b = document.querySelector('.theme-toggle'); return !!document.getElementById('app')?.__vue_app__ && !!b && Object.getOwnPropertySymbols(b).length > 0 })()`,
  // cdn-cgi/trace 是 Cloudflare 給的，頁面拿它看讀者在哪一國
  serve: (q) => fake(q) ?? (q.url.endsWith('/cdn-cgi/trace') ? ok('text/plain', 'loc=TW\n') : null),
  images: /^https:\/\/img\.casper\.tw\/brand\/ghost\/s-(logo|deco|wave|hero|pose[1-4]|spot[1-4])\.webp$/,      // 版面用的小幽靈，真的有的那幾張；網址打錯就是 404、測試會失敗
  external: (q) => fake(q) ?? photo(q) ?? embed(q) ?? (SITE_ICONS.some((i) => i.href === q.url) ? pic(1, 1) : null),
}
