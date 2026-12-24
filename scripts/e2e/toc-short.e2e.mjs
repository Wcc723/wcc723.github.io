// 2026-12-24 補測試時抓到（d6abe709ad 修好）：目錄拿畫面上方三成當判定線，內容比三成短的段落，以前點下去標的是下一段
import { headings, post } from './site.mjs'
const LONG = post('weiya-lottery-ideas'), SHORT = '4. 老闆加碼'
export default [
  { name: '目錄點很短的一段，標的也是那一段', path: LONG.url, on: ['desktop'], async run(p, assert) {
    const n = headings(LONG).indexOf(SHORT); assert.ok(n > 0)
    await p.click(`.post-toc__item:nth-child(${n + 1}) a`)
    // 先等捲動停好（同一個位置連看 5 次），再看標的是哪一段：捲的路上會經過那一段，太早看會誤判成對的
    await p.wait((t) => {
      const h = [...document.querySelectorAll('.prose :is(h2, h3)')].find((e) => e.innerText.trim() === t).getBoundingClientRect(), s = window.__still ??= { y: -1, n: 0 }
      s.n = scrollY === s.y ? s.n + 1 : 0; s.y = scrollY; return s.n >= 5 && h.top >= 0 && h.top < innerHeight / 3
    }, { args: [SHORT] })
    await p.wait((t) => document.querySelector('.post-toc [aria-current]')?.innerText.trim() === t, { args: [SHORT], timeout: 2000 }).catch(() => {})
    assert.equal(await p.text('.post-toc [aria-current]'), SHORT)
  } },
]
