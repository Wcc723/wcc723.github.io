// 已經在畫面上的內容不准被清掉（2026-12-25 找 bug 抓到兩個，lib/keep-content.mjs 修好）：
//   1. 這一頁自己的程式檔載不到（斷線、部署後舊檔不在、被過濾軟體擋掉）：VitePress 重試失敗後把整頁換成「這頁找不到」，網址其實是對的。
//   2. 自動廣告比程式早一步插進內容：Vue 接手時照位置數節點，插進一個廣告，文章最後就少一段。
// 廣告是照 Auto ads 的標記自己做的假節點，不連 Google
import { post } from './site.mjs'
const NVM = post('install-nvm').url, DEMO = post('css-selector').url, LONG = post('ten-mins-learn-markdown').url
const PAGE = /\/assets\/(?!chunks\/|app\.)[^/]+\.js$/      // 每一頁自己的程式檔；chunks/ 與 app 是共用的，讀者逛過別頁就有快取
/** 換到那一頁，只等伺服器給的內容出現，不等程式接手 */
const open = async (p, path, q) => { await p.eval((u) => { location.href = u }, path); await p.wait((u, s) => location.pathname === u && document.readyState !== 'loading' && !!document.querySelector(s), { args: [path, q] }) }
const mounted = (p) => p.eval(() => !!document.getElementById('app')?.__vue_app__)
/** 讀者看到的：分頁標題、語言、內容的 HTML（插進來的東西不算） */
const seen = (p, q = '#app') => p.eval((s) => { const e = document.querySelector(s)?.cloneNode(true); e?.querySelectorAll('[data-foreign-e2e]').forEach((x) => x.remove()); return `${document.title}｜${document.documentElement.lang}｜${e?.innerHTML ?? '（整塊不見了）'}` }, q)
/** 一字不差。不一樣時只印開始不同的地方，整頁 HTML 印出來看不懂 */
const same = (assert, now, want, why = '內容變了') => { if (now === want) return; let i = 0; while (now[i] === want[i]) i += 1; assert.fail(`${why}：長度 ${want.length} 變成 ${now.length}，從第 ${i} 個字開始不同\n原本 …${want.slice(Math.max(0, i - 40), i + 160)}\n現在 …${now.slice(Math.max(0, i - 40), i + 160)}`) }

/** 載不到的兩種樣子：斷線；檔案不見了，重試拿到的新清單指到的檔也沒有 */
const LOST = {
  斷線: (q) => (PAGE.test(q.url) || q.url.endsWith('/hashmap.json') ? 'fail' : null),
  檔案不見了: (q) => (PAGE.test(q.url) ? { status: 404, headers: { 'content-type': 'text/html' }, body: '' } : null),
}
const lost = (why, path, q, on) => ({
  name: `${path} 已經看得到了，這頁的程式檔卻載不到（${why}）：內容、標題都留著，不會變成「這頁找不到」`, path: '/about/', on, messy: true, live: false, async run(p, assert) {
    // 門先關著，記下讀者看到的樣子再放行，才確定比的是伺服器給的內容。放行後才數擋掉幾次
    const js = Promise.withResolvers(); let page = 0, list = 0
    p.route(async (r) => { if (/\/assets\/.*\.js/.test(r.url)) await js.promise; const no = LOST[why](r); if (no && PAGE.test(r.url)) page += 1; if (r.url.endsWith('/hashmap.json')) list += 1; return no })
    await open(p, path, q); const before = await seen(p, q); assert.ok(before.length > 2000, '內容還沒出現，這一次沒有測到'); assert.equal(await mounted(p), false); const logs = p.logs.length
    js.resolve()
    // 重試也失敗了：頁面程式檔擋掉兩次（斷線時拿不到新清單，只有一次）。然後不是留下一行說明，就是（沒修好時）換成找不到頁面，兩個都沒有就是沒測到
    const end = Date.now() + 8000, wait = async (ok, why) => { for (; !(await ok()); await p.sleep(40)) assert.ok(Date.now() < end, why) }
    await wait(() => list >= 1 && page >= (why === '斷線' ? 1 : 2), 'VitePress 沒有重試，這一次沒有測到')
    await wait(async () => p.logs.slice(logs).some((e) => e.text.includes('[blog] 這一頁的程式檔載不到')) || (await p.count('.not-found__title')) > 0, '重試失敗後什麼都沒發生，這一次沒有測到')
    await p.sleep(300); assert.equal(await p.count('.not-found__title'), 0, '變成「這頁找不到」了'); assert.equal(await mounted(p), false); same(assert, await seen(p, q), before)
    assert.deepEqual(await p.wide(), [], '頁面橫向捲動'); assert.deepEqual(p.logs.filter((e) => /hydration/i.test(e.text)), [])
    // 頁內連結是瀏覽器自己的，沒有程式也要能用
    if (path === NVM) { await p.eval(() => { document.querySelector('.prose h2').scrollIntoView(); location.hash = document.querySelectorAll('.prose h2')[1].id }); await p.wait(() => Math.abs(document.querySelectorAll('.prose h2')[1].getBoundingClientRect().top) < innerHeight / 2); await p.back(); await p.wait(() => !location.hash, { why: '按上一頁沒有回來' }); await p.sleep(300); same(assert, await seen(p, q), before) }
  },
})

/** 不關 Google 的事，自己做的假節點。data-foreign-e2e 只給測試認，網站的程式不看 */
const NODES = {
  // Auto ads 真的用的標記
  廣告: '<div class="google-auto-placed" data-foreign-e2e style="width:100%;height:auto;clear:both;text-align:center"><ins class="adsbygoogle adsbygoogle-noablate" data-ad-format="auto" data-adsbygoogle-status="done" style="display:block;height:90px"><iframe title="假廣告" srcdoc="假廣告" style="width:100%;height:90px;border:0"></iframe></ins></div>',
  // 認不得的：外面多包一層、完全沒看過的東西
  包一層的廣告: '<div data-foreign-e2e><div class="google-auto-placed"><ins class="adsbygoogle" style="display:block;height:90px"><iframe title="假廣告" srcdoc="假廣告" style="width:100%;height:90px;border:0"></iframe></ins></div></div>',
  沒看過的東西: '<section class="xx-unit" id="xx" data-foreign-e2e><p>不認得的東西</p><iframe title="不認得" srcdoc="不認得" style="width:100%;height:60px;border:0"></iframe></section>',
}
/** 把假節點插進去：[哪一種, 放在哪個元素, 第幾個, 'before' 前面 | 'end' 裡面最後, 前後要不要加空白與註解] */
const put = (p, spots) => p.eval(async (list, nodes) => {
  window.__put ??= []; const loads = []
  for (const [kind, q, i, at = 'before', loose = false] of list) {
    const t = document.querySelectorAll(q)[i]; if (!t) throw new Error(`沒有 ${q} 第 ${i} 個`)
    const box = document.createElement('template'); box.innerHTML = nodes[kind]; const e = document.importNode(box.content.firstChild, true)
    const all = loose ? [document.createTextNode('\n  '), document.createComment(' ad '), e, document.createComment(' /ad '), document.createTextNode('\n')] : [e]
    const f = e.querySelector('iframe'); if (f) loads.push(new Promise((ok) => f.addEventListener('load', () => { f.contentWindow.__same = true; ok() }, { once: true })))
    if (at === 'end') t.append(...all); else t.before(...all)
    window.__put.push({ kind, q, all, e, f, parent: e.parentNode, html: e.outerHTML })
  }
  // 框載完才有自己的視窗（Safari），那時候做記號。前後的鄰居等全部放好再記
  await Promise.all(loads)
  for (const x of window.__put) { x.prev = x.all[0].previousSibling; x.next = x.all.at(-1).nextSibling }
}, spots, NODES)
/** 插進來的都還在原來的地方：沒被刪、沒被改、前後的人沒換，裡面的框也沒有重新載入（搬動 iframe 會重載，真的廣告等於多一次曝光） */
const stays = async (p, assert) => assert.deepEqual(await p.eval(() => window.__put.flatMap(({ kind, q, all, e, f, parent, html, prev, next }) => {
  const bad = [all.some((n) => !n.isConnected) && '被刪掉了', e.parentNode !== parent && '換了地方', e.outerHTML !== html && '被改了', all[0].previousSibling !== prev && '前面換人了', all.at(-1).nextSibling !== next && '後面換人了', f && !f.contentWindow?.__same && '裡面的框重新載入了'].filter(Boolean)
  return bad.length ? [`${kind}（${q}）${bad.join('、')}`] : []
})), [])
/** 多出來的空白與註解不是元素，比內容之前先拿掉 */
const tidy = (p) => p.eval(() => { for (const x of window.__put) for (const n of x.all) if (n !== x.e) n.remove() })
const JS = /\/assets\/.*\.js/, LATE = /\/assets\/chunks\/(SharedFooter|HomeTools|[A-Za-z0-9]+Demo)\./      // LATE 是分批載入、比較晚接手的元件（頁首 2026-12-25 起跟主題一起載）
const ready = (p) => p.wait(() => !!document.getElementById('app')?.__vue_app__ && Object.getOwnPropertySymbols(document.querySelector('.theme-toggle') ?? {}).length > 0)
/** when：before 接手前插好；between 主要的接手了、頁尾和範例還沒，這時插；after 全部接手後才插 */
const early = (when, name, path, spots, on, then) => ({
  name: `${{ before: '接手前', between: '接手到一半', after: '接手後' }[when]}插進${name}：內容一個字都不少，插進來的也留在原地`, path: '/about/', on, live: false, messy: true, async run(p, assert) {
    // 這一頁一定要是第一次開：開過的話，Safari 會直接用記憶體裡的程式，擋不到，就沒有「接手到一半」。對照用的那一次放到最後
    const logs = p.logs.length, first = Promise.withResolvers(), late = Promise.withResolvers(); let held = 0
    p.route(async (r) => { if (LATE.test(r.url)) { held += 1; await late.promise } else if (JS.test(r.url)) await first.promise; return null })
    await p.eval((u) => { document.documentElement.dataset.old = ''; location.replace(u) }, path); await p.wait((u) => location.pathname === u && !('old' in document.documentElement.dataset) && document.readyState !== 'loading' && !!document.querySelector('.site-footer, .cs-ftr, footer'), { args: [path] })
    assert.equal(await mounted(p), false, '程式已經接手了，這一次沒有測到')
    if (when === 'before') { await put(p, spots); await p.sleep(100) }
    first.resolve(); await p.wait(() => !!document.getElementById('app')?.__vue_app__)
    if (when === 'between') { for (const end = Date.now() + 5000; !held; await p.sleep(20)) assert.ok(Date.now() < end, '沒有擋到晚載的檔，這一次沒有測到'); await put(p, spots); await p.sleep(100) }
    late.resolve(); await ready(p)
    if (when === 'after') await put(p, spots)
    if (then) await then(p)
    await p.sleep(300); await stays(p, assert); await tidy(p); const got = await seen(p); assert.ok(got.length > 2000)
    // 接手的東西真的能用：深淺色按得動。放在頁首裡的假節點會把按鈕擠出畫面，上面都驗過了，先拿掉
    await p.eval(() => { for (const x of window.__put) if (x.parent.closest('header')) x.e.remove() })
    const dark = () => p.eval(() => document.documentElement.outerHTML.split('>')[0]); const was = await dark(); await p.click('.theme-toggle'); await p.wait((w) => document.documentElement.outerHTML.split('>')[0] !== w, { args: [was] }); await p.click('.theme-toggle')
    assert.deepEqual(p.logs.slice(logs).filter((e) => e.level === 'error' && /TypeError|ReferenceError/.test(e.text)).map((e) => e.text), []); assert.deepEqual(await p.wide(), [], '頁面橫向捲動')
    // 沒有人插東西時接手後的樣子，要跟上面一字不差
    p.route(() => null); await p.eval(() => localStorage.clear()); await p.go('/about/'); await p.go(path); await ready(p); if (then) await then(p); await p.sleep(300); assert.equal(await p.count('[data-foreign-e2e]'), 0); same(assert, got, await seen(p))
  },
})
const B = '.prose > div > div > ', IN = B.slice(0, -3)
/** 文章裡外都插：段落之間、最前面、最後面、本文外面、頁首下面；head 是頁首、頁尾、互動範例裡面也插（頁尾和範例比較晚接手） */
const POST = (kind, loose, head) => [[kind, `${B}*`, 0, 'before', loose], [kind, `${B}h2`, 1, 'before', loose], [kind, `${B}h2`, 2, 'before', loose], [kind, IN, 0, 'end', loose], [kind, '.post-foot', 0, 'before', loose], [kind, '.post-tags', 0, 'before', loose], [kind, '.related', 0, 'before', loose], [kind, '.site-main', 0, 'before', loose], ...(head ? [[kind, 'header .theme-toggle', 0, 'before', loose], [kind, 'header.cs-hdr', 0, 'end', loose], [kind, 'footer a', 0, 'before', loose], [kind, 'footer', 0, 'end', loose], [kind, '#demo .card-body', 0, 'before', loose]] : [])]
const practice = async (p) => { await p.fill('#selectorPractice', 'textarea'); await p.key('End'); await p.wait(() => document.querySelectorAll('#demo .outline').length === 1) }
export default [
  lost('斷線', NVM, '#app', ['phone', 'desktop', 'safari']), lost('檔案不見了', NVM, '#app', ['phone']), lost('斷線', '/', '#app', ['desktop']), lost('斷線', '/en/', '#app', ['phone']),
  early('before', '文章的段落之間', NVM, POST('廣告'), ['phone', 'desktop', 'safari']),
  early('before', '文章、外面多包一層', NVM, POST('包一層的廣告'), ['phone', 'safari']),
  early('before', '文章、前後多出空白和註解', NVM, POST('廣告', true), ['desktop', 'safari']),
  early('before', '文章、沒看過的東西', NVM, POST('沒看過的東西', true), ['phone', 'desktop']),
  early('before', '清單、引用、表格、程式碼旁邊', LONG, [['廣告', '.prose ul li', 1], ['包一層的廣告', '.prose ol li', 1, 'end'], ['廣告', '.prose table', 0], ['沒看過的東西', '.prose blockquote', 0, 'end'], ['廣告', '.prose blockquote p', 0]], ['phone', 'desktop']),
  early('before', '有互動範例的文章', DEMO, POST('廣告'), ['phone', 'safari'], practice),
  early('before', '有互動範例的文章、沒看過的東西', DEMO, POST('沒看過的東西', true), ['desktop'], practice),
  early('before', '首頁的文章卡之間', '/', [['廣告', '.post-list > *', 2], ['沒看過的東西', '.post-list > *', 5], ['包一層的廣告', '.home-section', 0], ['廣告', '.pager', 0]], ['desktop', 'phone']),
  early('between', '文章的段落之間、頁首、頁尾和範例裡', DEMO, POST('廣告', false, true), ['phone', 'desktop'], practice),
  early('between', '文章、頁首、頁尾和範例裡、沒看過的東西', DEMO, POST('沒看過的東西', true, true), ['desktop', 'safari'], practice),
  early('after', '文章的段落之間', DEMO, POST('廣告'), ['phone'], practice),
]
