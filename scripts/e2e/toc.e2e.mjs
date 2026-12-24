import { readFileSync } from 'node:fs'
import { headings, post, texts } from './site.mjs'
const LONG = post('weiya-lottery-ideas'), OLD = post('css-selector'), TALL = post('chrome-js-alert'), LINK = '.post-toc__link'
/** 標題停在畫面上半部，而且沒有被別的東西蓋住 */
const landed = (p, id) => p.wait((x) => {
  const h = document.getElementById(x); if (!h) return false
  const r = h.getBoundingClientRect(), t = document.elementFromPoint(r.x + 5, r.y + r.height / 2); return r.top >= 0 && r.top < innerHeight / 3 && !!t && (t === h || h.contains(t))
}, { args: [id] })
const current = (p) => p.eval(() => [...document.querySelectorAll('.post-toc [aria-current]')].map((a) => a.innerText.trim()))
const isCurrent = (p, want) => p.wait((t) => { const a = [...document.querySelectorAll('.post-toc [aria-current]')]; return t ? a.length === 1 && a[0].innerText.trim() === t : !a.length }, { args: [want] })
/** 像讀者一樣等畫面停好：同一個位置連看 5 次，看得到的圖也載好了。0.1 秒內連跳三段、圖還在載就按鍵，Safari 會不理第一下；隔 0.25 秒就正常，人碰不到 */
const still = async (p) => {
  await p.eval(() => { window.__still = { y: -1, n: 0 } })
  await p.wait(() => {
    const s = window.__still, busy = [...document.images].some((i) => { const r = i.getBoundingClientRect(); return !i.complete && r.bottom > 0 && r.top < innerHeight })
    s.n = scrollY === s.y && !busy ? s.n + 1 : 0; s.y = scrollY; return s.n >= 5
  })
}
const id = (p, text) => p.eval((t) => [...document.querySelectorAll('.prose h2, .prose h3')].find((h) => h.innerText.trim() === t)?.id, text)

export default [
  { name: '電腦的目錄：點哪一段就到哪一段，並標出現在讀到哪', path: LONG.url, on: ['desktop', 'safari-desktop'], async run(p, assert) {
    const want = headings(LONG); assert.deepEqual(await texts(p, LINK), want, '目錄跟文章的標題對不上'); await isCurrent(p, '')
    // 挑內容比畫面三成長的段落。短的段落另外測（toc-short）
    for (const n of [5, want.length - 1, 1]) {
      await p.click(`.post-toc__item:nth-child(${n + 1}) a`); await landed(p, await id(p, want[n])); await isCurrent(p, want[n]); await still(p)
    }
    // 不點目錄，自己往下讀，標的段落也要跟著往後。要真的按鍵捲：點過目錄以後，網站等讀者自己捲了才換標記，程式捲的不算
    const from = want.indexOf((await current(p))[0])
    for (let i = 0; i < 3; i += 1) { const y = await p.eval(() => scrollY); await p.key('PageDown'); await p.wait((old) => scrollY > old, { args: [y] }); await still(p) }
    // 標的要是正在讀的那一段：標題已經到畫面上半部，下一段的標題還沒捲出去
    await p.wait((n) => {
      const h = [...document.querySelectorAll('.prose :is(h2, h3)')].map((e) => e.getBoundingClientRect().top), i = [...document.querySelectorAll('.post-toc a')].findIndex((a) => a.hasAttribute('aria-current'))
      return i > n && h[i] < innerHeight / 2 && (h[i + 1] ?? 1) > 0
    }, { args: [from] })
    await p.eval(() => scrollTo({ top: 0, behavior: 'instant' })); await isCurrent(p, '')
  } },
  // 這一篇的目錄比 800 高的畫面還長，要自己捲。只量位置，不能用 p.box：它會幫忙捲過去
  { name: '目錄比畫面長：讀到哪，目錄就捲到看得見那一項', path: TALL.url, on: ['desktop'], async run(p, assert) {
    const end = headings(TALL).length - 1, seen = (n) => p.eval((i) => { const r = document.querySelectorAll('.post-toc a')[i].getBoundingClientRect(), b = document.querySelector('.post-toc').getBoundingClientRect(); return r.top >= Math.max(b.top, 0) && r.bottom <= Math.min(b.bottom, innerHeight) }, n)
    const read = async (n) => {
      await p.eval((i) => scrollTo({ top: document.querySelectorAll('.prose :is(h2, h3)')[i].getBoundingClientRect().top + scrollY - 100, behavior: 'instant' }), n)
      await p.wait((i) => document.querySelectorAll('.post-toc a')[i].hasAttribute('aria-current'), { args: [n] })
    }
    assert.equal(await p.count(LINK), end + 1); await read(1); assert.equal(await seen(end), false, '這篇的目錄整個放得下，測不到捲動，換一篇標題更多的')
    for (const n of [end, 0]) { await read(n); for (let i = 0; i < 25 && !await seen(n); i += 1) await p.sleep(40); assert.equal(await seen(n), true, `讀到第 ${n + 1} 段，目錄上看不到那一項`) }
  } },
  { name: '點了目錄再按上一頁，回到剛才讀的地方', path: LONG.url, on: ['desktop'], async run(p, assert) {
    const want = headings(LONG); await p.click(`.post-toc__item:nth-child(3) a`); await landed(p, await id(p, want[2]))
    await p.click(`.post-toc__item:nth-child(9) a`); await landed(p, await id(p, want[8])); await p.back(); await landed(p, await id(p, want[2]))
  } },
  // 別的網站、書籤存的是這種網址。標題 id 照 2026-11-03 搬家前的紀錄，一個字都不能變
  { name: '帶段落的舊網址打開就停在那一段', async run(p, assert) {
    const old = JSON.parse(readFileSync(new URL('../../baseline/hexo-2026-11-03/pages.json', import.meta.url), 'utf8')).pages.find((x) => x.url === OLD.url)
    const ids = old.headingIds.filter((x) => /[一-鿿]/.test(x)); assert.ok(ids.length > 5)
    for (const [i, x] of [ids[3], ids.at(-2)].entries()) { await p.go(`${OLD.url}?${i}#${encodeURIComponent(x)}`); await landed(p, x) }
  } },
]
