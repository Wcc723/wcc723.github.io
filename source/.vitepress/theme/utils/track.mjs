// 部落格的 GA4 事件（workspace docs/architecture/analytics-events.md，Project 卡 ezhOR9Es）。
// 只用標準 JavaScript，主題（theme/index.ts）和 node:test 都能 import；模組頂層不碰 window 與 document。
// GA4 只在 www.casper.tw 載入（lib/seo.mjs 的 GA4 片段），本機與 preview 沒有 window.gtag，這裡就什麼都不送。
//   select_content：文章本文（.page-post .prose）裡點到本站工具的連結，content_type 'tool'、content_id 是工具 slug
//   copy_code：程式碼區塊的複製鈕複製成功，不帶參數，用 pagePath 分文章
// 參數只放我們自己的 id，不放連結網址或使用者輸入；語系由 gtag config 帶，這裡不另外帶。
import { SITE_URL } from '../shared/shell/site.mjs'

/** @typedef {'select_content' | 'copy_code'} BlogEvent */
export const EVENT = Object.freeze({ SELECT_CONTENT: 'select_content', COPY_CODE: 'copy_code' })
/**
 * select_content 的 content_type：工具（插圖站那張卡用 'illustration'，參數名相同）。
 * 參數用 GA4 官方的 content_type、content_id，報表直接用內建維度 Content type（contentType）、Content ID（contentId），不必登錄自訂維度
 */
export const CONTENT_TYPE_TOOL = 'tool'

/** 只算文章本文裡的連結：頁首、頁尾、側欄、接著讀、上下篇、首頁工具卡都不在 .page-post .prose 裡 */
export const POST_LINK = '.page-post .prose a[href]'
/** VitePress 1.6.4 的複製鈕，選擇器跟它的 useCopyCode（client/app/composables/copyCode.js）相同 */
export const COPY_BUTTON = 'div[class*="language-"] > button.copy'
/** 複製鈕按下後等 copied class 出現的上限；VitePress 複製失敗時不加 copied，等到這裡就放掉 */
export const COPY_WAIT_MS = 10_000

// 主站主機：www 的工具網址是 https://www.casper.tw/<slug>/；不帶 www 的寫法也算
const WWW_HOSTS = [new URL(SITE_URL).hostname, new URL(SITE_URL).hostname.replace(/^www\./, '')]

/**
 * 送一筆 GA4 事件：有 window.gtag 才送，失敗不丟錯
 * @param {BlogEvent} name
 * @param {Record<string, string>} params
 */
export function send(name, params) {
  if (typeof window === 'undefined') return
  const gtag = /** @type {{ gtag?: unknown }} */ (window).gtag
  if (typeof gtag !== 'function') return
  try {
    gtag('event', name, params)
  } catch {
    // 量測失敗不影響換頁與複製
  }
}

/** 文章裡點到本站工具 */
export function trackToolLink(slug) {
  send(EVENT.SELECT_CONTENT, { content_type: CONTENT_TYPE_TOOL, content_id: slug })
}

/** 程式碼區塊複製成功 */
export function trackCopyCode() {
  send(EVENT.COPY_CODE, {})
}

/**
 * 連結指到哪一支本站工具，回工具 slug；不是工具回 null。
 * tools 是 fm.site.tools（shared/shell/tools.mjs 的 siteToolLinks()，資料來自 theme/shared/data/tools.json），只用 slug 與 href：
 *   - www 的工具（href 在 www.casper.tw）：路徑第一段剛好等於 slug，/<slug> 或 /<slug>/...；/tools/、/tool/ 是部落格分類，不是工具
 *   - 子網域工具（tools.json 有 host，例如 illustrations.casper.tw）：主機相同就算，content_id 一樣是 slug
 * href 可以是相對網址，用 base（連結的 baseURI）解開
 * @param {string | null | undefined} href
 * @param {{ slug?: unknown, href?: unknown }[] | null | undefined} tools
 * @param {string} [base]
 * @returns {string | null}
 */
export function toolSlugOf(href, tools, base) {
  if (typeof href !== 'string' || !href || !Array.isArray(tools)) return null
  let url
  try {
    url = new URL(href, base)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const segment = url.pathname.split('/')[1] ?? ''
  for (const tool of tools) {
    if (!tool || typeof tool.slug !== 'string' || !tool.slug || typeof tool.href !== 'string') continue
    let home
    try {
      home = new URL(tool.href)
    } catch {
      continue
    }
    if (WWW_HOSTS.includes(home.hostname)) {
      if (WWW_HOSTS.includes(url.hostname) && segment === tool.slug) return tool.slug
    } else if (url.hostname === home.hostname) {
      return tool.slug
    }
  }
  return null
}

/**
 * 複製鈕按下之後看它的 class：VitePress 在 clipboard 寫入成功後才加 copied（失敗不加），看到才送 copy_code。
 * 每顆鈕同時最多一個 observer：再按一次先停掉上一次還在等的（pending 記每顆鈕的 stop），
 * 不然上一次複製失敗留下的 observer 會跟這一次的一起看到 copied，一次複製送兩筆。
 * 送一次就停；COPY_WAIT_MS 內沒看到 copied 就停掉不送。
 * 2 秒內再按一次時 copied 本來就在，VitePress 再 add 一次，照 DOM 規格同樣會有一筆 class 的變動紀錄
 * @param {WeakMap<object, () => void>} pending
 */
function watchCopied(button, win, pending) {
  const Observer = win?.MutationObserver
  if (typeof Observer !== 'function' || typeof win.setTimeout !== 'function') return
  pending.get(button)?.()
  let done = false
  let timer = null
  const observer = new Observer(() => {
    if (done || !button.classList?.contains('copied')) return
    stop()
    trackCopyCode()
  })
  function stop() {
    done = true
    observer.disconnect()
    if (timer !== null) win.clearTimeout(timer)
    if (pending.get(button) === stop) pending.delete(button)
  }
  pending.set(button, stop)
  observer.observe(button, { attributes: true, attributeFilter: ['class'] })
  timer = win.setTimeout(stop, COPY_WAIT_MS)
}

/**
 * 在 document 掛一個委派的 click（加 auxclick）listener，只在瀏覽器端呼叫一次（theme/index.ts 的 enhanceApp）。
 * 不 preventDefault、不改變導覽與複製；回傳拿掉 listener 的函式。
 *   - 一次點擊只會觸發其中一種：click 只算主鍵（ctrl、cmd、shift 點開新分頁也是 click），auxclick 只算中鍵，右鍵不算
 *   - document 在 window 之前收到冒泡，observer 一定在 VitePress 的複製處理（掛在 window）之前接上
 *   - 連結的 click 已經被別的程式 preventDefault（沒有換頁）就不送
 * @param {Document} doc
 * @param {() => unknown} getTools 點擊當下這頁的 fm.site.tools
 * @returns {() => void}
 */
export function installBlogTracking(doc, getTools) {
  if (!doc || typeof doc.addEventListener !== 'function') return () => {}
  const win = doc.defaultView
  const pending = new WeakMap()
  const onClick = (e) => {
    try {
      if (e.type === 'auxclick' ? e.button !== 1 : e.button !== 0) return
      const target = e.target
      if (!target || typeof target.closest !== 'function') return
      if (e.type === 'click' && target.matches(COPY_BUTTON)) {
        watchCopied(target, win, pending)
        return
      }
      if (e.defaultPrevented) return
      const link = target.closest(POST_LINK)
      if (!link) return
      const tools = getTools()
      const slug = toolSlugOf(link.getAttribute('href'), Array.isArray(tools) ? tools : null, link.baseURI)
      if (slug) trackToolLink(slug)
    } catch {
      // 量測失敗不影響點擊
    }
  }
  doc.addEventListener('click', onClick)
  doc.addEventListener('auxclick', onClick)
  return () => {
    doc.removeEventListener('click', onClick)
    doc.removeEventListener('auxclick', onClick)
  }
}
