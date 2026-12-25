// 其他找文章、找工具的路：標籤一覽、分類與麵包屑、頁尾、RSS、文章裡的工具連結、德文和西文首頁
import { readFileSync } from 'node:fs'
import { POSTS, TOOLS, blankEmbeds, full, loaded, post, texts, toolName, toolUrl } from './site.mjs'
const SITE = 'https://www.casper.tw', CARD = '.post-card__title a', LIVE = process.argv.includes('--live'), flat = (s) => s.replace(/\s+/g, ' ').trim()
/** 每個連結：[字, 連到哪]。一起比，兩個連結的網址互換才抓得到 */
const pairs = (p, q) => p.eval((s) => [...document.querySelectorAll(s)].map((a) => [a.innerText.replace(/\s+/g, ' ').trim(), a.href]), q)
/** 點下去，回傳到了哪個完整網址。只比路徑的話，連到別的網域也會過 */
const hop = async (p, q) => { await p.nav(() => p.click(q)); return decodeURI(await p.eval(() => location.href)) }
/** 列表第一頁應該有的文章：[標題, 網址] */
const page1 = (list) => list.slice(0, 10).map((x) => [flat(x.title), full(x)])
const home = (code) => JSON.parse(readFileSync(new URL(`../../source/.vitepress/i18n/home/${code}.json`, import.meta.url), 'utf8'), (k, v) => (typeof v === 'string' ? v.replaceAll('{author}', 'Casper') : v))
/** 文章本文裡連到自己工具的連結，從原始檔照順序找：Markdown 的 [字](網址) 和直接寫的 <a>，程式碼區塊不算 */
const HOMES = TOOLS.flatMap((t) => Object.values(t.locales).map((l) => l.url)), ours = (u) => HOMES.some((h) => u.startsWith(h))
const toolLinks = (x) => [...x.body.replace(/^```[\s\S]*?\n```[ \t]*$/gm, '').matchAll(/(?<!!)\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|<a\s[^>]*?href=(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/a>/g)].map(([, a, u, u2, u3, b]) => [flat((a ?? b).replace(/<[^>]+>|[*`]/g, '')), new URL((u ?? u2 ?? u3).replaceAll('&amp;', '&'), SITE).href]).filter(([, u]) => ours(u))
/** 那一頁接不接得住 #id：有這個 id 的元素，或是抽獎大師自己切換模式的分頁（#numbers 是用程式切的，沒有這個 id） */
const anchor = (html, id) => [...html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/g, '').matchAll(/<[a-z][^>]*>/gi)].some(([tag]) => { const at = Object.fromEntries([...tag.matchAll(/\s([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v])); return at.id === id || (at.class === 'lt-modes__tab' && at.href === `#${id}` && at['data-mode'] === id) })
/** 頁尾一定要有的連結：哪一組、字、網址、那一頁的 h1。之後多加連結不用回來改 */
const FOOTER = [['posts', '最新文章', '/', '卡斯伯工具'], ['posts', '所有分類', '/categories/', '文章分類'], ['posts', '標籤', '/tags/', '所有標籤'], ['posts', '封存', '/archives/', '封存'],
  ['topics', 'CSS', '/categories/CSS/', '分類：css'], ['topics', 'JavaScript', '/categories/javascript/', '分類：javascript'], ['topics', '開發環境', '/categories/development/', '分類：development'], ['topics', '設計', '/categories/design/', '分類：design'],
  ['site', '關於卡斯伯', '/about/', '關於卡斯伯'], ['site', '聯絡', '/contact/', '聯絡與問題回報'], ['site', '隱私權政策', '/privacy/', '隱私權政策'], ['site', '使用條款', '/terms/', '使用條款與免責聲明']]

export default [
  // 舊文寫死的位置早就換了內容：一個連到列表第 27 頁，一個連到首頁裡已經沒有的 #日期
  { name: '兩篇舊文的連結：「連續 100 篇發文」到 2013 年的封存，「上一集」到前一天那篇', path: post('design-to-developer').url, on: ['desktop'], live: false /* why-sass 那兩篇用 http 載 Google 字型，正式站的瀏覽器會擋並記成錯誤 */, async run(p, assert) {
    const at = POSTS.find((x) => x.url === '/design/2018/11/12/design-to-developer/'); assert.ok(at); await p.go(at.url)
    const go = async (text) => { await p.eval((t) => [...document.querySelectorAll('.prose a')].find((a) => a.innerText.trim() === t).setAttribute('data-go', ''), text); return hop(p, '[data-go]') }
    assert.equal(await go('連續 100 篇發文'), `${SITE}/archives/2013/`); assert.ok((await p.count('main a[href^="/"]')) > 50)
    await p.go('/sass/2013/08/31/why-sass/'); assert.equal(await go('上一集'), `${SITE}/sass/2013/08/30/why-sass/`); assert.match(await p.text('.prose'), /Compass/)
  } },
  { name: '標籤一覽：每個標籤的篇數、網址都對，點進去就是那個標籤的文章', path: '/tags/', async run(p, assert) {
    const of = Map.groupBy(POSTS.flatMap((x) => [...new Set(x.tags)].map((t) => [t, x])), ([t]) => t), url = (t) => `/tags/${t.replace(/[\s.]+/g, '-')}/`
    const seen = await p.eval(() => [...document.querySelectorAll('.tag-cloud__item')].map((a) => [a.firstChild.textContent.trim(), a.querySelector('.tag-cloud__count').innerText.trim(), decodeURI(a.href)]))
    assert.deepEqual([...seen].sort(), [...of].map(([t, l]) => [t, String(l.length), SITE + url(t)]).sort())
    // 挑一個不只一頁的和一個只有一篇的（有的話）
    for (const one of [seen.find((x) => x[1] > 10), seen.find((x) => x[1] === '1')].filter(Boolean)) {
      await p.go('/tags/'); assert.equal(await hop(p, `.tag-cloud__item:nth-of-type(${seen.indexOf(one) + 1})`), SITE + url(one[0]))
      assert.equal(await p.text('h1'), `標籤：${one[0]}`); assert.deepEqual(await pairs(p, CARD), page1(of.get(one[0]).map(([, x]) => x)))
    }
  } },
  { name: '首頁的「看文章分類」、文章上面的分類、麵包屑，都到得了那一類的文章', path: '/', async run(p, assert) {
    assert.equal(await p.text('.hero__actions a.b3d'), '看文章分類'); assert.equal(await hop(p, '.hero__actions a.b3d'), `${SITE}/categories/`); assert.equal(await p.text('h1'), '文章分類')
    // CSS 的資料夾是大寫，照搬家前的網址，寫成小寫會 404
    const to = '/categories/CSS/', list = POSTS.filter((x) => x.category === 'css'); assert.equal(await hop(p, `.category-card a[href$="${to}"]`), SITE + to); assert.equal(await hop(p, '.post-card:nth-child(1) .post-card__title a'), decodeURI(full(list[0])))
    assert.equal(await p.text('h1'), flat(list[0].title)); assert.deepEqual(await pairs(p, '.breadcrumbs a'), [['首頁', `${SITE}/`], ['文章', `${SITE}/categories/`], ['css', SITE + to]]); assert.equal(await p.text('.breadcrumbs [aria-current=page]'), flat(list[0].title))
    assert.deepEqual(await pairs(p, '.post-hero a.chip'), [['css', SITE + to]])
    for (const q of ['.post-hero a.chip', '.breadcrumbs li:nth-child(3) a']) { await p.go(list[0].url); assert.equal(await hop(p, q), SITE + to); assert.equal(await p.text('h1'), '分類：css'); assert.deepEqual(await pairs(p, CARD), page1(list)) }
  } },
  { name: '頁尾：工具、文章、關於本站的連結都到得了，RSS 有最新的文章', path: post('install-nvm').url, async run(p, assert) {
    assert.deepEqual((await pairs(p, '.cs-ftr__group--tools a')).map(([n, u]) => [n.replace(' （', '（'), u]).sort(), TOOLS.map((t) => [toolName(t) + (t.locales['zh-tw'] ? '' : '（英文）'), toolUrl(t)]).sort(), '頁尾的工具不齊，或連到別的地方')
    for (const g of new Set(FOOTER.map((x) => x[0]))) {
      const seen = await pairs(p, `.cs-ftr__group--${g} a`)
      for (const [, name, to] of FOOTER.filter((x) => x[0] === g)) assert.ok(seen.some(([n, u]) => n === name && u === SITE + to), `頁尾的 ${g} 少了「${name}」${to}，頁面上是 ${JSON.stringify(seen)}`)
    }
    const rss = await p.eval(async () => { const a = document.querySelector('.cs-ftr__group--posts a[href="https://www.casper.tw/atom.xml"]'), r = await fetch(a.href), x = new DOMParser().parseFromString(await r.text(), 'text/xml'); return [a.innerText.trim(), r.url, r.status, [...x.querySelectorAll('entry')].map((e) => [e.querySelector('title').textContent.replace(/\s+/g, ' ').trim(), e.querySelector('link').getAttribute('href')])] })
    assert.deepEqual(rss, ['RSS', `${SITE}/atom.xml`, 200, POSTS.slice(0, 20).map((x) => [flat(x.title), full(x)])])
    // 真的點一個，其他的直接打開，看是不是那一頁
    assert.equal(await hop(p, `.cs-ftr__group--posts a[href="${SITE}/categories/"]`), `${SITE}/categories/`)
    for (const [, name, to, h1] of FOOTER) { await p.go(to); assert.equal(await p.text('h1'), h1, `頁尾的「${name}」打開不是那一頁`) }
  } },
  // 從文章到工具是這個站帶人去用工具的路。開新分頁，所以比字和網址；對正式站跑時真的打開每一個
  { name: '文章裡的工具連結都跟原始檔寫的一樣，也真的有那一頁', path: post('weiya-lottery-ideas').url, async run(p, assert) {
    const all = POSTS.map((x) => [x, toolLinks(x)]).filter(([, l]) => l.length); for (const s of ['weiya-lottery-ideas', 'web-font']) assert.ok(all.some(([x]) => x.url.endsWith(`/${s}/`)), `${s} 應該有工具連結`)
    await blankEmbeds(p); for (const [x, want] of all) { await p.go(x.url); assert.deepEqual((await pairs(p, '.post .prose a[href^="https:"]')).filter(([, u]) => ours(u)), want, x.url) }
    if (LIVE) for (const u of new Set(all.flatMap(([, l]) => l.map((y) => y[1])))) {
      const res = await fetch(u), id = decodeURIComponent(new URL(u).hash.slice(1)); assert.equal(res.status, 200, `${u} 打不開`); if (id) assert.ok(anchor(await res.text(), id), `${u} 那一頁接不住 #${id}`)
    }
  } },
  { name: '換成德文、西文首頁：內文、按鈕、工具卡都對，換得回來', path: '/', async run(p, assert) {
    const go = async (code) => { await loaded(p); await p.click('.cs-lang__btn'); return hop(p, `.cs-lang__list a[hreflang="${code}"]`) }
    for (const code of ['de', 'es']) {
      const t = home(code); assert.equal(await go(code), `${SITE}/${code}/`); assert.equal(await p.eval(() => document.documentElement.lang), code)
      assert.equal(await p.text('.cs-shome__hero .cs-lead'), t.hero.lead); assert.deepEqual(await pairs(p, '.cs-shome__hero a.b3d'), [[t.hero.toolsButton, `${SITE}/${code}/#tools`]]); assert.deepEqual(await texts(p, 'main h2'), [t.tools.h2, t.articles.h2, t.about.title])
      // 有自己語言版的排前面，沒有的連到預設語系
      const card = (x) => { const l = x.locales[code] ?? x.locales[x.xDefaultLocale]; return [l.name, l.url] }, own = TOOLS.filter((x) => x.locales[code]), rest = TOOLS.filter((x) => !x.locales[code])
      const seen = await p.eval(() => [...document.querySelectorAll('#tools .cs-toolcard')].map((a) => [a.querySelector('.cs-toolcard__name > span').innerText.trim(), a.href]))
      assert.deepEqual(seen.slice(0, own.length).sort(), own.map(card).sort(), `工具卡不是連到自己的 ${code} 版`); assert.deepEqual(seen.slice(own.length).sort(), rest.map(card).sort(), '沒有這個語言的工具不齊')
    }
    assert.equal(await go('zh-Hant'), `${SITE}/`); assert.equal(await p.text('h1'), '卡斯伯工具')
  } },
]
