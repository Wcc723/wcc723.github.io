import { readFileSync } from 'node:fs'
import { POSTS, full, links, texts } from './site.mjs'
/** 分類的網址照 2026-11-03 搬家前的紀錄：資料夾大小寫跟名稱不一定一樣（css 是 /categories/CSS/） */
const OLD = JSON.parse(readFileSync(new URL('../../baseline/hexo-2026-11-03/pages.json', import.meta.url), 'utf8')).pages.map((x) => x.url)
const folder = (name) => { const u = encodeURI(`/categories/${name}/`); return full({ url: OLD.find((x) => x.toLowerCase() === u.toLowerCase()) ?? u }) }
const CARD = '.post-card__title a', urls = (list, n = 1) => list.slice((n - 1) * 10, n * 10).map(full), pages = Math.ceil(POSTS.length / 10)
/** 用滑鼠或手指在選單選一項。系統的下拉清單無頭瀏覽器開不出來，所以跟 Playwright 的 selectOption 一樣，選好再送出 change */
const select = (p, q, label) => p.eval((s, t) => { const e = document.querySelector(s); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.focus(); e.value = [...e.options].find((o) => o.text === t).value; for (const n of ['input', 'change']) e.dispatchEvent(new Event(n, { bubbles: true })) }, q, label)
/** 這一頁的程式載好了 */
const ready = (p) => p.wait(() => !!document.getElementById('app')?.__vue_app__)

export default [
  // 正式站不跑 Safari：離開首頁時還沒下載完的程式被取消，它會記成錯誤（換過去的頁是好的），測試分不出來
  { name: '用選單跳頁後按上一頁：選單寫的是現在這一頁，還能再選同一頁', path: '/', on: process.argv.includes('--live') ? ['phone', 'desktop'] : ['phone', 'desktop', 'safari'], async run(p, assert) {
    const now = () => p.eval(() => document.querySelector('.pager__select').selectedOptions[0].innerText.trim())
    for (let i = 0; i < 2; i += 1) { assert.equal(await p.nav(() => select(p, '.pager__select', '第 5 頁')), '/page/5/'); await ready(p); await p.back(); await p.wait(() => location.pathname === '/' && !!document.getElementById('app')?.__vue_app__ && document.querySelector('.pager__select').selectedIndex === 0, { why: '選單沒有回到第 1 頁' }) }
    // 回來之後按前進，還到得了第 5 頁
    assert.equal(await p.nav(() => p.eval(() => history.forward())), '/page/5/'); await ready(p); assert.equal(await now(), '第 5 頁'); await p.back(); await p.wait(() => location.pathname === '/' && !!document.getElementById('app')?.__vue_app__)
    // 整頁從快取拿回來，選單停在剛才選的那一頁（不是每次都會）：照它的樣子再試一次
    await p.eval(() => { document.querySelector('.pager__select').selectedIndex = 4; window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })) }); assert.equal(await now(), '第 1 頁')
    // 重新載入時瀏覽器照上次填的還原：程式還沒來之前就停在第 5 頁。正式站的程式檔在瀏覽器的快取裡，擋不到，這一段只測本機
    if (p.live) return
    const gate = Promise.withResolvers(); p.route(async (r) => { if (/\/assets\/.*\.js/.test(r.url)) await gate.promise; return null })
    await p.eval(() => { document.documentElement.dataset.old = ''; location.reload() }); await p.wait(() => !('old' in document.documentElement.dataset) && !!document.querySelector('.pager__select')); await p.eval(() => { document.querySelector('.pager__select').selectedIndex = 4 }); assert.equal(await now(), '第 5 頁')
    gate.resolve(); await p.wait(() => document.querySelector('.pager__select').selectedIndex === 0, { why: '選單沒有改回第 1 頁' })
  } },
  { name: '換頁選單用鍵盤或報讀軟體：改值不會跳走，按「前往」才去選單寫的那一頁', path: '/', on: ['desktop', 'safari'], async run(p, assert) {
    // 真的點下去時，瀏覽器有送出判斷用的事件（送不出來的話，用滑鼠的人也要多按一次「前往」）
    await p.eval(() => { const s = document.querySelector('.pager__select'); s.addEventListener('pointerdown', () => { window.__down = true }); s.addEventListener('mousedown', (e) => e.preventDefault()) })
    if (!p.phone) { await p.click('.pager__select'); assert.equal(await p.eval(() => window.__down), true) }
    // 用滑鼠打開又取消，再由報讀軟體改值（沒有按鍵）：不能當成滑鼠選的
    if (!p.phone) { assert.equal(await p.eval(() => { const s = document.querySelector('.pager__select'); s.focus(); const on = document.activeElement === s; document.querySelector('.pager a').focus(); return on }), true, '選單沒有拿到焦點，這一段沒有測到'); await p.sleep(100); await p.eval(() => { const s = document.querySelector('.pager__select'); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true })) }); await p.wait('.pager__go'); await p.sleep(150); assert.equal(await p.path(), '/', '取消選單後改值就跳走了') }
    // Windows、Linux 沒展開時按方向鍵，值在這一次按鍵裡就改好、送出 change；有的瀏覽器晚一點才送；報讀軟體可能完全沒有按鍵。測試用的 Mac 會先展開選單，所以照那個順序自己送
    const set = (i, keys = ['ArrowDown'], late = 0) => p.eval(async (n, ks, ms) => { const s = document.querySelector('.pager__select'); s.focus(); for (const key of ks) s.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); s.selectedIndex = n; if (ms) await new Promise((r) => { setTimeout(r, ms) }); for (const x of ['input', 'change']) s.dispatchEvent(new Event(x, { bubbles: true })) }, i, keys, late)
    for (const [i, keys, late] of [[1], [2, ['ArrowDown'], 200], [3, []], [4, ['ArrowDown', 'Enter']]]) { await set(i, keys, late); await p.wait('.pager__go'); await p.sleep(150); assert.equal(await p.path(), '/', '還沒按「前往」就跳走了'); assert.equal(await p.eval(() => document.querySelector('.pager__go').getAttribute('aria-label')), `前往第 ${i + 1} 頁`) }
    // 改回現在這一頁就不用去了
    await set(0); await p.wait(() => !document.querySelector('.pager__go')); await set(7); await p.wait('.pager__go'); assert.deepEqual(await p.wide(), [], '頁面橫向捲動')
    assert.equal(await p.nav(() => p.click('.pager__go')), '/page/8/'); assert.equal(await p.count('.pager__go'), 0)
    // 用 Tab 走到「前往」按 Enter。iPhone 沒有 Tab
    await set(5); await p.wait('.pager__go'); if (p.phone) { await p.nav(() => p.click('.pager__go')) } else { await p.key('Tab'); assert.equal(await p.eval(() => document.activeElement.className), 'b3d-lite pager__go'); await p.nav(() => p.key('Enter')) } assert.equal(await p.path(), '/page/6/')
  } },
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
