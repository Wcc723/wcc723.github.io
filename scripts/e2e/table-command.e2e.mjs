// 2026-12-24 體驗巡檢 r2-blog-1：表格裡的指令以前會在減號後面換行（0510928 修好）
import { post } from './site.mjs'
export default [
  { name: '表格裡的指令不從減號折行：nvm install --lts 看起來不能像 - -lts', path: post('install-nvm').url, async run(p, assert) {
    // seen 是看得見的字數：整格不見、藏起來、變透明，都不能算沒折行（藏起來的字照樣量得到寬度）
    const cells = await p.eval(() => [...document.querySelectorAll('.prose td code')].map((c) => {
      const t = c.firstChild, s = getComputedStyle(c); let y = null, seen = 0, cut = false, clear = 1; for (let e = c; e; e = e.parentElement) clear *= getComputedStyle(e).opacity
      if (s.visibility !== 'visible' || clear < 0.5 || /^rgba\(.*, 0(\.[0-4]\d*)?\)$/.test(s.color)) return { text: t.data, seen, cut }
      for (let i = 0; i < t.length; i += 1) { const g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 1); const r = g.getBoundingClientRect(); if (!r.width) continue; seen += 1; if (y !== null && r.top > y + 4 && t.data[i - 1] !== ' ') cut = true; y = r.top }
      return { text: t.data, seen, cut }
    }))
    assert.ok(cells.some((c) => c.text === 'nvm install --lts' && c.seen >= 'nvminstall--lts'.length), '表格裡看不到 nvm install --lts'); assert.deepEqual(cells.filter((c) => c.cut).map((c) => c.text), [])
  } },
]
