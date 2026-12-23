// GA4 片段（多語版型規格 C.9）。正本在 workspace 的 shared/shell/，由 scripts/shell-sync.mjs 複製進部落格與每支工具，不手改副本。
// 只用標準 JavaScript，不 import 任何套件，Node 腳本、Vite、VitePress config 都能直接 import。
//   - 整段（包含載入 gtag.js）只在 www.casper.tw 執行，本機與預覽環境不下載。
//     子網域工具（projects.json 有 host，決策 0015）傳 host（例如 'illustrations.casper.tw'），改在那個主機執行，評估 ID 相同；
//     gtag 的 cookie 預設寫在 casper.tw，www 與子網域共用同一個 client id，不必另設跨網域
//   - consent 的 default 一定寫在 config 之前，順序錯了 default 不會生效（M.1 第 11 題）
//   - content_group：部落格是 'blog'，工具是自己的 slug；多語工具與部落格的外語首頁另帶 page_locale（語系代碼，跟網址段一致）
//   - 事件不帶任何使用者輸入
//   - 網址帶使用者輸入的工具（站內搜尋的 ?q=）傳 dropParams（例如 ['q']）：config 改帶 page_location（拿掉這些參數與 hash）
//     與 page_referrer（去掉整段 query 與 hash，從搜尋頁點出去的下一頁 referrer 也會帶 ?q=），比照音效庫 src/seo/head.ts。
//     不傳時輸出逐字不變（插圖站 2026-12-03 起帶 ['q']，站長「可以，你來執行」）
//   - 從本機頁（localhost、127.0.0.1、[::1]、0.0.0.0、*.localhost）點進正式站的分頁不載 GA：sessionStorage 記 cs-internal，
//     同分頁換頁也不送。不擋的話，本機測試點出去的連結會被算成正式站的 Referral 工作階段，插圖站 28 天有 43 個、占瀏覽約兩成
//     （站長 2026-12-11 討論頁第 8 題「本機測試不送 GA」，卡 ezhQett4）。sessionStorage 不能用時只擋點進來的那一頁
import { isSubdomainHost } from './site.mjs'

export const GA4_ID = 'G-97433H4032'
export const GA4_HOST = 'www.casper.tw'
// EEA、英國、瑞士預設 denied（0008 M.1 第 11 題，站長 2026-11-04 確認）
export const CONSENT_REGIONS = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT',
  'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH']

/** 片段裡的一行：這個分頁是從本機頁點進來的就讓 csLocal 是 true（自己寫片段的音效庫 src/seo/head.ts 也用這一行） */
export const LOCAL_TAB_JS = "var csLocal=false;try{csLocal=/^(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\])$|\\.localhost$/.test(new URL(document.referrer).hostname)}catch(e){}try{if(csLocal)sessionStorage.setItem('cs-internal','1');else csLocal=sessionStorage.getItem('cs-internal')==='1'}catch(e){}"

const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c')

/**
 * GA4 的 <script> 片段；pageLocale 只有多語工具與部落格的外語首頁（/<code>/）才帶，單語工具與部落格的繁中頁給 null。
 * host 是執行 GA4 的主機：預設 GA4_HOST（www），子網域工具傳自己的 host；其他主機丟錯。
 * dropParams 是要從 page_location 拿掉的查詢參數名（英數、_、-），空陣列或不傳就不改 page_location、page_referrer
 */
export function ga4HeadHtml({ contentGroup, pageLocale = null, host = GA4_HOST, dropParams = [] }) {
  if (typeof contentGroup !== 'string' || !contentGroup) throw new Error('ga4HeadHtml：contentGroup 要是非空字串')
  if (host !== GA4_HOST && !isSubdomainHost(host)) throw new Error(`ga4HeadHtml：host 要是 ${GA4_HOST} 或 <名稱>.casper.tw：${JSON.stringify(host)}`)
  if (!Array.isArray(dropParams) || dropParams.some((k) => typeof k !== 'string' || !/^[A-Za-z0-9_-]+$/.test(k))) {
    throw new Error(`ga4HeadHtml：dropParams 要是查詢參數名的陣列（英數、_、-）：${JSON.stringify(dropParams)}`)
  }
  const cfg = pageLocale ? { content_group: contentGroup, page_locale: pageLocale } : { content_group: contentGroup }
  const strip = dropParams.length > 0
  return [
    '<script>',
    `if (location.hostname === ${js(host)}) {`,
    `  ${LOCAL_TAB_JS}`,
    '  if (!csLocal) {',
    '  window.dataLayer = window.dataLayer || []',
    '  window.gtag = function () { dataLayer.push(arguments) }',
    `  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied', wait_for_update: 500, region: ${js(CONSENT_REGIONS)} })`,
    "  gtag('js', new Date())",
    ...(strip
      ? [
          `  var u = new URL(location.href); ${js([...new Set(dropParams)])}.forEach(function (k) { u.searchParams.delete(k) }); u.hash = ''`,
          "  var c = " + js(cfg) + "; c.page_location = u.href; c.page_referrer = document.referrer ? document.referrer.split(/[?#]/)[0] : ''",
          `  gtag('config', ${js(GA4_ID)}, c)`,
        ]
      : [`  gtag('config', ${js(GA4_ID)}, ${js(cfg)})`]),
    "  var s = document.createElement('script'); s.async = true",
    `  s.src = ${js(`https://www.googletagmanager.com/gtag/js?id=${GA4_ID}`)}; document.head.appendChild(s)`,
    '  }',
    '}',
    '</script>',
  ].join('\n')
}
