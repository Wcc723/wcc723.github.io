import { POSTS, fences, full, links, post, texts } from './site.mjs'
const NVM = post('install-nvm'), CSS = post('css-selector'), WEIYA = post('weiya-lottery-ideas'), CODE = '.prose div[class*=language-]'

/** 每一段都按一次，剪貼簿要跟原始檔一字不差 */
const copyAll = (article) => async (p, assert) => {
  const want = fences(article); assert.equal(await p.count(`${CODE} > button.copy`), want.length, '複製鈕的數量跟原始檔的程式碼區塊對不上')
  await p.eval((q) => document.querySelectorAll(q).forEach((b, i) => { b.dataset.e2e = i }), `${CODE} > button.copy`)
  for (const [i, { code }] of want.entries()) {
    const b = `[data-e2e="${i}"]`; if (!p.phone) await p.hover(b)
    await p.wait((q) => getComputedStyle(document.querySelector(q)).opacity === '1', { args: [b] }); await p.click(b)
    await p.wait((k) => window.__e2e.clip.length === k, { args: [i + 1] }); assert.equal((await p.clipboard()).at(-1), code)
    await p.wait((q) => getComputedStyle(document.querySelector(q), '::after').content.includes('已複製'), { args: [b] })
  }
}

export default [
  { name: '複製鈕：nvm 那篇每一段指令都跟原始檔一字不差', path: NVM.url, on: ['phone', 'desktop', 'safari'], run: copyAll(NVM) },
  { name: '複製鈕：選取器那篇的 HTML 與 CSS，每一段都跟原始檔一字不差', path: CSS.url, run: copyAll(CSS) },
  // 2026-12-24 巡檢 blog-3：窄的欄一行只剩一個字，ls-remote 斷成 ls-remo／te
  { name: '手機的表格：一行不會只剩一個字，指令不從字中間斷開', path: WEIYA.url, on: ['phone', 'safari'], async run(p, assert) {
    for (const url of [WEIYA.url, NVM.url]) {
      if (url !== WEIYA.url) await p.go(url)
      const cells = await p.eval(() => [...document.querySelectorAll('.prose table :is(th, td)')].map((c) => {
        const lines = [], cut = []; let y = null; const walk = document.createTreeWalker(c, NodeFilter.SHOW_TEXT)
        for (let t = walk.nextNode(); t; t = walk.nextNode()) for (let i = 0; i < t.length; i += 1) {
          const g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 1); const r = g.getBoundingClientRect(); if (!r.width) continue
          const mid = r.y + r.height / 2; if (y === null || Math.abs(mid - y) > 8) { lines.push(''); if (y !== null && /\w\w/.test(t.data.slice(i - 1, i + 1))) cut.push(t.data) } y = mid; lines[lines.length - 1] += t.data[i]
        }
        return { lines, cut }
      }))
      assert.ok(cells.length > 10, `${url} 沒有表格`)
      assert.deepEqual(cells.map((c) => c.lines).filter((c) => c.slice(0, -1).some((l) => l.trim().length < 2)), [], '一行只有一個字'); assert.deepEqual(cells.flatMap((c) => c.cut), [], '英文字從中間斷開')
    }
  } },
  // 固定用一篇舊文，每次都從它點出去：前後的文章不會變，側欄推薦新文章時答案也跟著原始檔算
  { name: '看完一篇接著看：較舊、較新、接著讀、側欄的相關文章都是該推薦的那幾篇', path: NVM.url, async run(p, assert) {
    const i = POSTS.indexOf(NVM), newer = POSTS[i - 1], older = POSTS[i + 1], same = POSTS.filter((x) => x.category === NVM.category), far = (x) => same.indexOf(x) - same.indexOf(NVM)
    // 接著讀：同一類離這篇最近的 3 篇，一樣近先放舊的；較舊、較新已經有的排到後面
    const next = same.filter((x) => x !== NVM).sort((a, b) => (a === newer || a === older) - (b === newer || b === older) || Math.abs(far(a)) - Math.abs(far(b)) || far(b) - far(a)).slice(0, 3)
    // 側欄：一樣的標籤多的先，再來是同一類的，再來是新的，5 篇；這一頁已經有的不再放
    const shared = (x) => x.tags.filter((t) => NVM.tags.includes(t)).length, rank = (x) => shared(x) * 2 + (x.category === NVM.category)
    const side = POSTS.filter((x) => ![NVM, newer, older, ...next].includes(x) && rank(x) > 0).sort((a, b) => rank(b) - rank(a)).slice(0, 5)
    assert.deepEqual(await links(p, '.post-nav__item'), [older, newer].map(full), '較舊、較新不是前後那兩篇'); assert.deepEqual(await links(p, '.related__card'), next.map(full), '接著讀不是該推薦的那幾篇'); assert.deepEqual(await links(p, '.side-related__link'), side.map(full), '側欄不是該推薦的那幾篇')
    for (const [q, want] of [['.post-nav__item:not(.post-nav__item--next)', older], ['.post-nav__item--next', newer], ['.related__card:last-child', next.at(-1)], ['.side-related__item:last-child a', side.at(-1)]]) {
      if (await p.path() !== NVM.url) await p.go(NVM.url)
      assert.equal(await p.nav(() => p.click(q)), want.url); assert.equal(await p.text('h1'), want.title.replace(/\s+/g, ' '))
    }
  } },
  { name: '文章的標籤：點進去都是同一個標籤的文章', path: NVM.url, async run(p, assert) {
    const chips = await texts(p, '.post-tags a.chip'); assert.deepEqual([...chips].sort(), [...NVM.tags].sort())
    const n = chips.indexOf('nodejs') + 1, want = POSTS.filter((x) => x.tags.includes('nodejs')); assert.equal(await p.nav(() => p.click(`.post-tags a.chip:nth-of-type(${n})`)), '/tags/nodejs/')
    assert.deepEqual(await links(p, '.post-card__title a'), want.slice(0, 10).map(full))
  } },
]
