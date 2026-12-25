import { TOOLS, allHits, blankEmbeds, hits, swipe, toolUrl } from './site.mjs'
const INPUT = '.search-modal__input', HIT = '.search-hit a'
/** 每一列：[標題, 連到哪]，標題前面的「工具」標籤不算 */
const shown = (p) => p.eval((q) => [...document.querySelectorAll(q)].map((a) => [[...a.querySelector('.search-hit__title').childNodes].filter((n) => !n.classList?.contains('search-hit__kind')).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim(), a.href]), HIT)
const here = (p) => p.eval(() => location.href)
const focused = (p) => p.wait((q) => !!document.activeElement?.matches(q), { args: [INPUT] })
const open = async (p, q = 'header .search-btn') => { await p.click(q); await focused(p) }
const closed = (p) => p.wait(() => !document.querySelector('.search-modal'))
const search = async (p, q) => { await p.fill(INPUT, q); await p.wait((t) => document.querySelector('.search-modal__status').innerText.includes(`「${t}」`), { args: [q] }) }
const active = (p) => p.eval(() => [...document.querySelectorAll('.search-hit')].findIndex((e) => e.getAttribute('aria-selected') === 'true'))
/** 做一件不該換頁的事。換頁還在等回應時畫面是舊的，只看網址會漏掉，所以看有沒有送出去（送了就扣著不回）；最後補一個請求，它回來了，前面送的一定也記到了 */
const noTrip = async (p, assert, fn, why) => {
  const asked = []; p.route((q) => { if (q.type !== 'document') return null; asked.push(q.url); return 'hang' }); await fn(); await p.sleep(300); assert.deepEqual(asked, [], why)
  await p.eval(() => fetch('/cdn-cgi/trace').then((r) => r.text())); assert.deepEqual(asked, [], why); assert.equal(await p.path(), '/', why)
}

export default [
  { name: '打中文、英文、兩個詞都找得到，點下去就是那一篇', path: '/', on: ['phone', 'desktop', 'safari'], async run(p, assert) {
    blankEmbeds(p); await open(p)
    // NodeJS 大多只寫在標籤裡，標題沒有
    for (const q of ['NodeJS', '抽獎', 'css 選取器']) {
      await search(p, q); assert.ok(hits(q).length, `原始檔裡沒有「${q}」，換一個詞`); assert.deepEqual(await shown(p), hits(q), `「${q}」的結果不對`)
      if (q === '抽獎') assert.equal((await shown(p))[0][1], toolUrl(TOOLS.find((t) => t.slug === 'lottery-tool')), '搜尋「抽獎」第一筆要是工具')
    }
    // 點現在這份結果的最後一筆，不指定哪一篇：新文章多了，舊文章本來就會被擠出前 50 筆
    const list = hits('css 選取器'), [title, url] = list.at(-1); assert.ok(list.length > 1)
    await p.nav(() => p.click(`.search-hit:nth-child(${list.length}) a`)); assert.equal(await here(p), url); assert.equal(await p.text('h1'), title)
  } },
  // 大家常不打空格，輸入法停在全形也常見，以前這樣打都是 0 筆
  { name: '中英文黏在一起、打成全形也找得到，標題裡對得上的字有標出來', path: '/categories/', on: ['phone', 'desktop', 'safari'], async run(p, assert) {
    await open(p); const marked = () => p.eval((q) => [...document.querySelector(q).querySelectorAll('mark')].map((m) => m.textContent.toLowerCase()), HIT)
    for (const [q, marks] of [['vscode中文', ['vscode', '中文']], ['flex排版', ['flex', '排版']], ['IG抽獎', null], ['ｖｓｃｏｄｅ', ['vscode']]]) {
      await search(p, q); assert.ok(hits(q).length, `原始檔裡沒有「${q}」，換一個詞`); assert.deepEqual(await shown(p), hits(q), `「${q}」的結果不對`)
      if (marks) { const got = await marked(); for (const m of marks) assert.ok(got.includes(m), `「${q}」第一筆沒有標出「${m}」：${got}`) }
    }
    assert.deepEqual(hits('ｖｓｃｏｄｅ'), hits('vscode'), '全形和半形找到的要一樣')
  } },
  // 方向鍵是程式幫忙捲的，結果區鎖住了也會動；手指和滾輪不會，所以要真的滑
  { name: '結果很多時往下滑得到後面的，點到的就是那一篇', path: '/', async run(p, assert) {
    blankEmbeds(p); await open(p); await search(p, 'javascript'); const { x, y } = await p.eval(() => { const r = document.querySelector('.search-modal__results').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
    /** 等手指放開後的慣性停下來，回捲到哪 */
    const top = () => p.eval(async () => { const e = document.querySelector('.search-modal__results'); for (let last = -1, same = 0; same < 4;) { await new Promise((r) => { setTimeout(r, 30) }); same = e.scrollTop === last ? same + 1 : 0; last = e.scrollTop } return e.scrollTop })
    for (let i = 0; i < 3; i += 1) { await swipe(p, x, y + 80, 0, 160); await top() }
    assert.ok(await top() > 200, `滑了 3 次，結果只捲了 ${await top()}`); assert.equal(await p.eval(() => scrollY), 0, '滑到的是底下的頁面')
    const n = await p.eval((a, b) => [...document.querySelectorAll('.search-hit')].indexOf(document.elementFromPoint(a, b).closest('.search-hit')), x, y); assert.ok(n > 2)
    await p.nav(() => p.at(x, y)); assert.equal(await here(p), hits('javascript')[n][1])
  } },
  // 列出來的最多 50 筆，寫的筆數以前也停在 50（css 其實有 122 筆）
  { name: '超過 50 筆時寫的是真正的筆數，沒超過就不寫「只列出前 50 筆」', path: '/categories/', async run(p, assert) {
    await open(p); const status = () => p.text('.search-modal__status')
    for (const q of ['css', 'javascript']) { const n = allHits(q).length; assert.ok(n > 50, `「${q}」不到 51 筆，換一個詞`); await search(p, q); assert.equal((await shown(p)).length, 50); assert.equal(await status(), `「${q}」找到 ${n} 筆，只列出前 50 筆。`) }
    const n = allHits('css 選取器').length; assert.ok(n && n < 50); await search(p, 'css 選取器'); assert.equal(await status(), `「css 選取器」找到 ${n} 筆。`)
  } },
  // 剛好 50 筆就是全部列出來了，不能寫「只列出」
  { name: '剛好 50 筆：全部列出來，不寫「只列出前 50 筆」', path: '/categories/', on: ['desktop'], live: false, async run(p, assert) {
    const some = (n) => ({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(Array.from({ length: n }, (_, i) => ({ title: `剛好找得到 ${i}`, date: '2026-01-01T00:00:00.000Z', path: `x/${i}/`, categories: [], tags: [] }))) })
    for (const [n, want] of [[50, '「剛好找得到」找到 50 筆。'], [51, '「剛好找得到」找到 51 筆，只列出前 50 筆。']]) {
      p.route((q) => (q.url.endsWith('/content.json') ? some(n) : null)); await p.go('/categories/'); await open(p); await search(p, '剛好找得到'); assert.equal((await shown(p)).length, 50); assert.equal(await p.text('.search-modal__status'), want)
    }
  } },
  { name: '快捷鍵打開，方向鍵選，Enter 開選到的那一篇', path: '/categories/', on: ['desktop', 'safari-desktop'], async run(p, assert) {
    blankEmbeds(p); await p.key('/'); await focused(p); await p.key('Escape'); await closed(p)
    await p.key('k', { meta: true }); await focused(p); await search(p, 'javascript')
    // 這個詞的文章超過 50 篇，只列前 50 筆
    const urls = await shown(p); assert.equal(urls.length, 50); assert.deepEqual(urls, hits('javascript'))
    await p.key('ArrowUp'); assert.equal(await active(p), 49, '在第一筆往上要繞到最後一筆')
    await p.wait(() => { const r = document.querySelector('.search-hit[aria-selected=true]').getBoundingClientRect(), b = document.querySelector('.search-modal__results').getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 })
    await p.key('ArrowDown'); assert.equal(await active(p), 0, '在最後一筆往下要繞回第一筆')
    // 選第 3 筆，不是第一筆，才知道 Enter 開的是選到的
    for (let i = 0; i < 3; i += 1) await p.key('ArrowDown'); await p.key('ArrowUp')
    assert.equal(await active(p), 2); await p.nav(() => p.key('Enter')); assert.equal(await here(p), urls[2][1])
  } },
  { name: '關掉搜尋：焦點回到剛才的按鈕、頁面捲得動、再打開是空的', path: '/', async run(p, assert) {
    const b = '.hero__actions button'
    for (const how of p.phone ? ['.search-modal .icon-btn'] : ['.search-modal .icon-btn', 'Escape']) {
      await open(p, b); assert.equal(await p.eval((q) => document.querySelector(q).value, INPUT), '', '上次打的字還在'); await search(p, 'css')
      if (how === 'Escape') await p.key(how); else await p.click(how)
      await closed(p); await p.wait((q) => document.activeElement === document.querySelector(q), { args: [b] })
      await swipe(p, p.phone ? 195 : 640, 600, 0, 400); await p.wait(() => scrollY > 200, { timeout: 3000 }); await p.eval(() => scrollTo({ top: 0, behavior: 'instant' }))
    }
  } },
  { name: '找不到時講清楚，按 Enter 不會跑掉', path: '/', async run(p, assert) {
    // 要現在真的一筆都沒有的詞：哪天有文章這樣寫了，就再加長
    let q = '沒有人會這樣寫'; while (hits(q).length) q += '嗎'
    await open(p); await search(p, q); assert.ok((await p.text('.search-modal__status')).startsWith(`找不到「${q}」`)); assert.equal(await p.count(HIT), 0)
    await noTrip(p, assert, () => p.key('Enter'), '沒有結果，按 Enter 卻跑去別頁'); assert.equal(await p.count(INPUT), 1)
  } },
  { name: '索引載不到時說一聲，再打開一次就好了', path: '/', on: ['desktop'], async run(p, assert) {
    p.route((q) => (q.url.endsWith('/content.json') ? 'fail' : null))
    await open(p); await p.wait(() => document.querySelector('.search-modal__status').innerText.startsWith('無法載入')); await p.key('Escape'); await closed(p)
    p.route(() => null); await open(p); await search(p, 'NodeJS'); assert.deepEqual(await shown(p), hits('NodeJS'))
  } },
  // 注音、拼音選字按的 Enter 是「就用這個字」，不是送出
  { name: '注音組字中按 Enter 不會跳走，選好字接著找', path: '/', on: ['desktop'], async run(p, assert) {
    await open(p); await search(p, 'css'); await p.type(' ')
    await p.raw.send('Input.imeSetComposition', { text: 'ㄒㄩㄢˇ', selectionStart: 4, selectionEnd: 4 })
    await p.eval(() => addEventListener('keydown', (e) => { window.__composing = e.isComposing }, { capture: true, once: true }))
    await noTrip(p, assert, () => p.key('Enter'), '還在選字就跳走了')
    assert.equal(await p.eval(() => window.__composing), true, '測試沒有真的在組字')
    await p.type('選取器'); await p.wait(() => document.querySelector('.search-modal__status').innerText.includes('選取器'))
    assert.deepEqual(await shown(p), hits('css 選取器'))
  } },
]
