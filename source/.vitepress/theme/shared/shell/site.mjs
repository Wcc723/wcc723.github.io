// 部落格（VitePress）和每支工具共用的站名、網址與 AdSense head 片段。正本在 workspace 的 shared/shell/，
// 由 scripts/shell-sync.mjs 複製進各專案：GitHub Actions 和 Workers Builds 只 clone 子專案，建置時讀不到這裡。
// 只用標準 JavaScript，不 import 任何套件，Node 腳本、Vite、VitePress config 都能直接 import。

// 站名。P2 維持「卡斯伯 Blog」；P3（2026-11-06，站長核可，見 docs/decisions/0005-site-name.md）改成卡斯伯工具，
// 英文站名 Casper's Sidekick（站長 2026-11-03 選定）。改名只動這兩個常數和它們出現的位置
// （首頁 title、og:site_name、WebSite JSON-LD、字標、頁尾署名），網址不動。
// SITE_TITLE_LEGACY 照留：文章與列表頁 title 的尾巴、atom.xml 的標題、WebSite 的 alternateName 還用它（改名穩定 4 週後另案評估）。
export const SITE_NAME = '卡斯伯工具'
// 型別明寫成 string：寫成字面值的話，TypeScript 會把型別收窄，比較式會被判成永遠成立或永遠不成立
/** @type {string} */
export const SITE_NAME_EN = "Casper's Sidekick"
/** P3 之前的站名，WebSite 的 alternateName 列它（品牌查詢還在用舊名） */
export const SITE_NAME_LEGACY = '卡斯伯 Blog'
export const SITE_TITLE_LEGACY = '卡斯伯 Blog - 前端，沒有極限'
export const SITE_CODE_NAME = 'caspers-sidekick' // 需要英文代號的地方（帳號名、識別字）用這個
export const SITE_URL = 'https://www.casper.tw'

// 子網域工具（決策 0015，站長 2026-11-17 選 1A：插圖站放 illustrations.casper.tw）：projects.json 有 host 的工具住在自己的
// casper.tw 子網域，網址從 https://<host>/ 開始。host 只能是「一段小寫英數字與單一連字號」加 .casper.tw；
// www.casper.tw 不行（www 永遠不建 Workers Custom Domain，會接走整個主機名），casper.tw 本身也不行（它 301 到 www）。
// bootstrap、site-data、GA4 片段、網址函式都用這一支判斷
export const isSubdomainHost = (host) => typeof host === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*\.casper\.tw$/.test(host) && `https://${host}` !== SITE_URL

// 作者名。外殼字串的 {author} 依語系登錄表的 brand 代入（shared/shell/i18n/）：brand 'zh' 用中文，其他用英文。
// 署名列、頁尾、JSON-LD Person 一律讀這兩個常數，任何字串都不寫死人名。
export const AUTHOR_NAME = '卡斯伯'
export const AUTHOR_NAME_EN = 'Casper'

// 分頁圖示（SEO 掃描第 5 條）：整個 www 只能有一個，部落格、外語首頁 /<code>/ 與每支工具共用這一組常數，
// 外語首頁在搜尋結果裡顯示的也是它。Google 的網站圖示要正方形（1:1）、至少 48x48：
// https://developers.google.com/search/docs/appearance/favicon-in-search
// 2026-12-27 起是站長的卡通頭像（站長從四張選了 C「只有臉」）。原圖與做法在 workspace 的 docs/projects/wcc723.github.io/blog-icon-2026-12-27/。
// 之前是小幽靈頭像 ghost-144.png，再之前是橫式字標 images/blog_logo.svg（檔案都留著）。
// 每個尺寸一個檔，16 是另外畫的簡化版，瀏覽器照 sizes 挑，所以 head 一律輸出 SITE_ICONS 整組，不要只輸出 FAVICON_URL（其中最大的那張）。
// 換檔是獨立的一版：整組用新的物件鍵上傳到 img.casper.tw（不覆蓋舊檔），只改 ICON_BASE，再跑 node scripts/shell-sync.mjs --write。
// 例外只有背景音樂站 /free-music/：站長 2026-11-12 決定它用自己的分頁圖示（決策 0016「自己的站名與 logo」，正本在那個 repo 的
// src/components/brand.mjs 的 TOOL_BRAND）。這裡照舊是部落格與其他工具的唯一正本，不因為它改。
const ICON_BASE = 'https://img.casper.tw/brand/favicon/casper-face-'
export const FAVICON_URL = `${ICON_BASE}192.png`
export const FAVICON_IS_SQUARE = true
/**
 * 分頁圖示與 iPhone 主畫面圖示，照這個順序輸出。180 不透明、不切圓角（iOS 自己切）。
 * 一條一條寫，不用 map 或展開產生：那樣打包工具會把它留在瀏覽器的程式檔裡，換圖示就連程式檔名一起換，上線時會有空窗。
 */
export const SITE_ICONS = [
  { rel: 'icon', type: 'image/png', sizes: '16x16', href: `${ICON_BASE}16.png` },
  { rel: 'icon', type: 'image/png', sizes: '32x32', href: `${ICON_BASE}32.png` },
  { rel: 'icon', type: 'image/png', sizes: '48x48', href: `${ICON_BASE}48.png` },
  { rel: 'icon', type: 'image/png', sizes: '192x192', href: `${ICON_BASE}192.png` },
  { rel: 'apple-touch-icon', sizes: '180x180', href: `${ICON_BASE}180.png` },
]
/** 同一組，給工具的 head 注入用 */
export const siteIconsHtml = () => SITE_ICONS.map((a) => `<link ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}>`).join('\n')

// AdSense 發布商 ID，跟口袋工具共用同一個帳戶（線上 /ads.txt 與每頁的 loader 都公開這個值）。
export const ADSENSE_CLIENT = 'ca-pub-8296684122088055'
export const ADSENSE_LOADER_SRC = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`

// 廣告模式（docs/architecture/ads.md、docs/decisions/0003-auto-ads-only.md）：
// standard：casper.tw 在 AdSense 是「就緒」而且沒有政策通知；
// allowlist：狀態不是就緒、需要審查或還不知道，只在文章、/about/、工具頁載入。
// 2026-11-03 站長確認 casper.tw 的 AdSense 狀態正常，用 standard；收到政策通知或要重新審查時，一個 commit 改回 allowlist。
export const ADS_MODE = 'standard'

// 頁型對廣告 loader 的規則。never 的頁兩種模式都不載入，但仍保留 google-adsense-account meta。
export const AD_PAGE_TYPES = {
  always: ['post', 'about', 'tool'],
  // 首頁、/page/N/、分類與標籤列表（每頁 10 段摘要）、部落格的外語首頁 /<code>/
  // site-home：站長 2026-11-04 決定跟繁中首頁 home 一樣載入（docs/decisions/0008-multilingual-tool-template.md 更正第 9 點，推翻主站首頁規格 D.7 原本的 never）。
  // 外語首頁大多是工具卡片與文章入口，收到「有價值的廣告空間」這類政策通知時，退路是把 site-home 移回 never，或整站改 ADS_MODE = 'allowlist'（docs/architecture/ads.md）。
  standardOnly: ['home', 'blog-index', 'taxonomy-list', 'site-home'],
  // 404、工具 404、/categories/ /tags/ /archives/、/privacy/ /contact/ /terms/
  never: ['not-found', 'tool-not-found', 'nav-index', 'legal'],
}

/**
 * 這一頁要不要載入 Auto ads 的 loader。front matter 寫 ads: false 的頁一律不載入。
 * 不認得的頁型丟錯，避免新頁型默默載入或默默不載入。
 */
export function shouldLoadAds({ type, adsFalse = false }, mode = ADS_MODE) {
  if (!['standard', 'allowlist'].includes(mode)) throw new Error(`未知的 ADS_MODE：${mode}`)
  const known = Object.values(AD_PAGE_TYPES).flat()
  if (!known.includes(type)) throw new Error(`未知的頁型：${type}`)
  if (adsFalse || AD_PAGE_TYPES.never.includes(type)) return false
  if (AD_PAGE_TYPES.always.includes(type)) return true
  return mode === 'standard'
}

/** VitePress head 格式（[tag, attrs]）。loader: false 時只留 meta，給 404 這類不載入廣告的頁 */
export function adsenseHead({ loader = true } = {}) {
  const head = [['meta', { name: 'google-adsense-account', content: ADSENSE_CLIENT }]]
  if (loader) head.push(['script', { async: '', src: ADSENSE_LOADER_SRC, crossorigin: 'anonymous' }])
  return head
}

/** 同一段 head 的 HTML 字串，給工具的 index.html 或 vite-ssg 的 head 用 */
export function adsenseHeadHtml({ loader = true } = {}) {
  const meta = `<meta name="google-adsense-account" content="${ADSENSE_CLIENT}">`
  return loader ? `${meta}\n<script async src="${ADSENSE_LOADER_SRC}" crossorigin="anonymous"></script>` : meta
}

// 比照口袋工具 hub 的 transformHtml：建置時從產物 HTML 拿掉 loader，meta 保留。audit 用 countAdsLoaders 直接讀 dist。
const LOADER_RE = /\s*<script\b[^>]*\bsrc="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js[^"]*"[^>]*><\/script>/g
export const stripAdsLoader = (html) => html.replace(LOADER_RE, '')
export const countAdsLoaders = (html) => (html.match(LOADER_RE) ?? []).length
