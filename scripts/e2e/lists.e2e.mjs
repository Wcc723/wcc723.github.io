import { readFileSync } from 'node:fs'
import { POSTS, full, links, texts } from './site.mjs'
/** 分類的網址照 2026-11-03 搬家前的紀錄：資料夾大小寫跟名稱不一定一樣（css 是 /categories/CSS/） */
const OLD = JSON.parse(readFileSync(new URL('../../baseline/hexo-2026-11-03/pages.json', import.meta.url), 'utf8')).pages.map((x) => x.url)
const folder = (name) => { const u = encodeURI(`/categories/${name}/`); return full({ url: OLD.find((x) => x.toLowerCase() === u.toLowerCase()) ?? u }) }
const CARD = '.post-card__title a', urls = (list, n = 1) => list.slice((n - 1) * 10, n * 10).map(full), pages = Math.ceil(POSTS.length / 10)
/** 選單選一項。系統的下拉清單無頭瀏覽器開不出來，所以跟 Playwright 的 selectOption 一樣，選好再送出 change */
const select = (p, q, label) => p.eval((s, t) => { const e = document.querySelector(s); e.focus(); e.value = [...e.options].find((o) => o.text === t).value; for (const n of ['input', 'change']) e.dispatchEvent(new Event(n, { bubbles: true })) }, q, label)

export default [
  { name: '首頁翻頁：下一頁、跳到最後一頁、上一頁，文章不重複也不漏', path: '/', async run(p, assert) {
    assert.deepEqual(await links(p, CARD), urls(POSTS)); assert.deepEqual(await texts(p, CARD), POSTS.slice(0, 10).map((x) => x.title.replace(/\s+/g, ' ')))
    assert.equal(await p.nav(() => p.click('.pager a[rel=next]')), '/page/2/'); assert.deepEqual(await links(p, CARD), urls(POSTS, 2))
    assert.equal(await p.nav(() => select(p, '.pager__select', `第 ${pages} 頁`)), `/page/${pages}/`); assert.deepEqual(await links(p, CARD), urls(POSTS, pages)); assert.equal(await p.count('.pager a[rel=next]'), 0)
    assert.equal(await p.nav(() => p.click('.pager a[rel=prev]')), `/page/${pages - 1}/`); assert.deepEqual(await links(p, CARD), urls(POSTS, pages - 1))
    await p.nav(() => select(p, '.pager__select', '第 1 頁')); assert.equal(await p.path(), '/')
  } },
  { name: '分類：篇數對，點進去翻頁都是那一類的文章', path: '/categories/', async run(p, assert) {
    const by = Map.groupBy(POSTS, (x) => x.category)
    // 名稱、篇數、網址一起比：兩張卡的網址互換，分開看都是對的
    const cards = await p.eval(() => [...document.querySelectorAll('.category-card a')].map((a) => [a.innerText.replace(/\s+/g, ' ').trim(), a.href]))
    assert.deepEqual(cards.sort(), [...by].map(([k, v]) => [`${k} ${v.length} 篇`, folder(k)]).sort())
    const list = by.get('css'); assert.equal(await p.nav(() => p.click('.category-card a[href$="/categories/CSS/"]')), '/categories/CSS/'); assert.deepEqual(await links(p, CARD), urls(list))
    assert.equal(await p.nav(() => p.click('.pager a[rel=next]')), '/categories/CSS/page/2/'); assert.deepEqual(await links(p, CARD), urls(list, 2))
    await p.nav(() => p.click(`.post-card:nth-child(3) .post-card__title a`)); assert.equal(await p.text('h1'), list[12].title.replace(/\s+/g, ' '))
  } },
  { name: '封存：照年、月找得到那個月的每一篇', path: '/archives/', async run(p, assert) {
    const row = '.archive-row__title', of = (t) => POSTS.filter((x) => x.date.startsWith(t)).map(full)
    assert.deepEqual((await links(p, row)).sort(), of('').sort()); assert.equal(await p.nav(() => p.click('#y2020 a')), '/archives/2020/'); assert.deepEqual(await links(p, row), of('2020'))
    assert.equal(await p.nav(() => p.click('.archive-list__month a')), '/archives/2020/12/'); assert.deepEqual(await links(p, row), of('2020-12'))
  } },
  // Safari 核心以前常常回到最上面，跟 early-scroll 是同一個原因（e05afb8 修好）
  { name: '看完文章按上一頁，清單停在剛才那一篇', path: '/page/2/', on: ['phone', 'desktop', 'safari'], async run(p, assert) {
    const a = '.post-card:nth-child(8) .post-card__title a', y = (await p.box(a)).top, scroll = await p.eval(() => scrollY); assert.ok(scroll > 500)
    await p.nav(() => p.click(a)); await p.back(); await p.wait(() => location.pathname === '/page/2/' && document.readyState === 'complete' && scrollY > 0)
    await p.wait((s) => Math.abs(scrollY - s) < 5, { args: [scroll] }); assert.ok(Math.abs((await p.box(a)).top - y) < 5, '剛才那一篇不在原來的位置')
  } },
]
