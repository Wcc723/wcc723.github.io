import { readFileSync } from 'node:fs'
import { TOOLS, loaded, post, texts, toolName, toolUrl } from './site.mjs'
const nav = (p) => (p.phone ? '.cs-menu__panel' : '.cs-hdr__nav')
const menu = async (p) => { if (p.phone) { await p.click('.cs-menu__btn'); await p.wait(() => document.querySelector('.cs-menu').open) } }
const lang = async (p, code) => { await loaded(p); await p.click('.cs-lang__btn'); return p.nav(() => p.click(`.cs-lang__list a[hreflang="${code}"]`)) }
/** 每張工具卡：[名稱, 連到哪] */
const cards = (p) => p.eval(() => [...document.querySelectorAll('#tools .cs-toolcard')].map((a) => [a.querySelector('.cs-toolcard__name > span').innerText.trim(), a.href]))
const home = (code) => JSON.parse(readFileSync(new URL(`../../source/.vitepress/i18n/home/${code}.json`, import.meta.url), 'utf8'))

export default [
  { name: '分批載入的檔都載不到時，頁首的搜尋和深淺色照樣能用', path: post('install-nvm').url, messy: true, live: false, async run(p, assert) {
    // 預先載入清單裡的（主題、框架、這一頁）載得到，其他分批載入的都斷線
    const first = await p.eval(() => [...document.querySelectorAll('link[rel=modulepreload], script[type=module][src]')].map((e) => e.href ?? e.src).map((u) => new URL(u, location.href).pathname)); assert.ok(first.length > 2); let cut = 0
    p.route((r) => { const u = new URL(r.url).pathname; if (!/^\/assets\/chunks\/.*\.js$/.test(u) || first.includes(u) || /\/(metadata|theme|framework)\./.test(u)) return null; cut += 1; return 'fail' })
    await p.go('/development/2020/10/12/frosted-glass/'); await p.sleep(300); assert.ok(cut > 0, '沒有檔案被擋，這一次沒有測到')
    const dark = () => p.eval(() => document.documentElement.outerHTML.split('>')[0]), was = await dark(); await p.click('.theme-toggle'); await p.wait((w) => document.documentElement.outerHTML.split('>')[0] !== w, { args: [was], why: '深淺色鈕按了沒反應' }); await p.click('.theme-toggle')
    await p.click('header .search-btn'); await p.wait('.search-modal__input', { why: '搜尋鈕按了沒反應' })
  } },
  { name: '手機首頁的自我介紹：文字用頭像旁邊整個寬度，按鈕在下一列', path: '/', on: ['phone', 'safari'], async run(p, assert) {
    const r = await p.eval(() => Object.fromEntries(['avatar', 'text'].map((k) => [k, document.querySelector(`.about-strip__${k}`)]).concat([['btn', document.querySelector('.about-strip a')], ['all', document.querySelector('.about-strip')]]).map(([k, e]) => { const b = e.getBoundingClientRect(); return [k, { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width }] })))
    assert.ok(r.text.width > r.all.width * 0.55, `文字只有 ${Math.round(r.text.width)}px 寬`); assert.ok(r.text.left >= r.avatar.right && r.text.top < r.avatar.bottom, '文字要在頭像右邊'); assert.ok(r.btn.top >= r.text.bottom, '按鈕要在下一列'); assert.ok(r.btn.right <= r.all.right)
  } },
  { name: '從文章的選單找到工具，點進第一個工具', path: post('install-nvm').url, async run(p, assert) {
    await menu(p); assert.deepEqual(await texts(p, `${nav(p)} a`), ['工具', '文章', '關於'])
    assert.equal(await p.nav(() => p.click(`${nav(p)} a:nth-of-type(1)`)), '/#tools')
    await p.wait(() => { const r = document.querySelector('#tools').getBoundingClientRect(); return r.top >= -5 && r.top < innerHeight / 2 })
    // 名稱跟網址一起比：兩張卡的網址互換，單看網址清單是一樣的
    const seen = await cards(p); assert.deepEqual([...seen].sort(), TOOLS.map((t) => [toolName(t), toolUrl(t)]).sort()); assert.equal(await p.count('#tools a'), TOOLS.length)
    // 到了別的站，不能用 p.nav：它會等部落格自己的「能操作」記號。看網址對、那一頁回 200
    await p.click('#tools li:first-child a')
    await p.wait((u) => location.href === u && document.readyState === 'complete' && performance.getEntriesByType('navigation')[0].responseStatus === 200, { args: [toolUrl(TOOLS.find((t) => toolName(t) === seen[0][0]))], timeout: 15000 })
  } },
  { name: '選單的文章、關於都到得了', path: '/', async run(p, assert) {
    for (const [n, to, h1] of [[2, '/categories/', '文章分類'], [3, '/about/', '關於卡斯伯']]) { await menu(p); assert.equal(await p.nav(() => p.click(`${nav(p)} a:nth-of-type(${n})`)), to); assert.equal(await p.text('h1'), h1) }
  } },
  { name: '手機選單：點外面、按 Esc 都收起來，跟語言選單不會疊在一起', path: '/', on: ['phone', 'safari'], async run(p, assert) {
    const open = () => p.eval(() => [...document.querySelectorAll('header details[open]')].map((d) => d.className.split(' ')[0])), is = (want) => p.wait((w) => [...document.querySelectorAll('header details[open]')].map((d) => d.className.split(' ')[0]).join() === w, { args: [want] })
    await menu(p); await p.click('.cs-lang__btn'); await is('cs-lang'); await p.click('.cs-menu__btn'); await is('cs-menu')
    await p.at(195, 700); await is(''); assert.equal(await p.path(), '/', '點外面不能順便點到底下的連結')
    await menu(p); await p.key('Escape'); await is(''); assert.deepEqual(await open(), [])
  } },
  { name: '換語言：首頁換到同一頁的英文、日文，再換回來', path: '/', on: ['phone', 'desktop', 'safari'], async run(p, assert) {
    for (const code of ['en', 'ja']) {
      assert.equal(await lang(p, code), `/${code}/`); assert.equal(await p.eval(() => document.documentElement.lang), code)
      assert.equal(await p.text('.cs-shome__hero a.b3d'), home(code).hero.toolsButton, '內文不是那個語言')
      const own = TOOLS.filter((t) => t.locales[code]).map((t) => t.locales[code]), seen = await cards(p); assert.deepEqual(seen.slice(0, own.length).sort(), own.map((l) => [l.name, l.url]).sort(), `工具卡不是連到自己的 ${code} 版`)
      // 有介紹的工具多一顆按鈕，是第二個連結，跟主連結分開寫的
      const more = await p.eval(() => [...document.querySelectorAll('.cs-toolfeature')].map((e) => { const b = e.querySelector('.cs-toolfeature__cta'); return [e.querySelector('.cs-toolcard__name > span').innerText.trim(), b.innerText.trim(), b.href] }))
      assert.deepEqual(more.sort(), own.filter((l) => l.intro).map((l) => [l.name, l.cta, l.url]).sort(), `介紹區的按鈕不是連到那個工具的 ${code} 版`)
    }
    assert.equal(await lang(p, 'zh-Hant'), '/'); assert.equal(await p.text('h1'), '卡斯伯工具')
  } },
  // 文章只有繁中，外語只有首頁：選單要先說清楚，不能讓人以為會到這篇的英文版
  { name: '從文章換成英文：選單先說會到首頁，點了就到英文首頁', path: post('install-nvm').url, async run(p, assert) {
    await p.click('.cs-lang__btn'); assert.deepEqual(await texts(p, '.cs-lang__list a[hreflang=en]'), [`English ${home('en').menu.homeOnly}`])
    assert.equal(await p.nav(() => p.click('.cs-lang__list a[hreflang=en]')), '/en/'); assert.equal(await p.eval(() => document.documentElement.lang), 'en'); assert.equal(await p.text('.cs-shome__hero a.b3d'), home('en').hero.toolsButton)
  } },
  { name: '深色模式：換頁、重新整理都還在，再按一次變回來', path: post('install-nvm').url, on: ['phone', 'desktop'], async run(p, assert) {
    const is = async (dark, why) => {
      assert.equal(await p.eval(() => { const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number); return r + g + b < 380 }), dark, why)
      await p.wait((d) => document.querySelector('.theme-toggle').getAttribute('aria-pressed') === String(d), { args: [dark] })
    }
    await is(false); await p.click('.theme-toggle'); await is(true, '按了沒有變深色')
    await p.nav(() => p.click('.post-tags a.chip')); await is(true, '換一頁變回亮的'); await p.reload(); await is(true, '重新整理變回亮的')
    await p.click('.theme-toggle'); await is(false, '再按一次沒有變亮'); await p.reload(); await is(false, '重新整理又變回深色')
  } },
  // 404 頁沒有程式，所以只能放連結，不能放按了沒反應的按鈕
  { name: '打錯網址：看得懂，也找得到路回去', async run(p, assert) {
    await p.go('/development/2099/01/01/not-here/', { status: 404 })
    assert.equal(await p.text('h1'), '這頁找不到'); assert.equal(await p.count('main button'), 0)
    assert.equal(await p.nav(() => p.click('.not-found__archives')), '/archives/'); await p.back(); await p.wait(() => location.pathname.includes('not-here'))
    await p.click('.cs-menu__btn'); assert.equal(await p.nav(() => p.click('.cs-menu__panel a:nth-of-type(2)')), '/categories/')
  } },
]
