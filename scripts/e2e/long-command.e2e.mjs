// 2026-12-24 體驗巡檢 r2-blog-2：手機把長指令捲到底，最後幾個字以前被複製鈕蓋住（0510928 修好）
import { post, swipe } from './site.mjs'
const PRE = '.prose div[class*=language-] pre'
export default [
  { name: '手機把長指令滑到底，最後幾個字沒有被複製鈕蓋住', path: post('install-nvm').url, on: ['phone'], async run(p, assert) {
    const { y } = await p.box(PRE, { covered: true })
    /** 等手指放開後的慣性停下來，回 [捲了多少, 最多能捲多少] */
    const at = () => p.eval(async (q) => { const e = document.querySelector(q); for (let last = -1, same = 0; same < 4;) { await new Promise((r) => { setTimeout(r, 30) }); same = e.scrollLeft === last ? same + 1 : 0; last = e.scrollLeft } return [e.scrollLeft, e.scrollWidth - e.clientWidth] }, PRE)
    let [left, max] = await at(); assert.ok(left === 0 && max > 100, '這段指令整個放得下，測不到，換一段更長的')
    for (let i = 0; i < 6 && left < max - 1; i += 1) { await swipe(p, 300, y, 260, 0); [left] = await at() }
    assert.ok(left >= max - 1, `手指滑不到底：${left}／${max}`)
    const [end, button] = await p.eval((q) => {
      const pre = document.querySelector(q), walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT); let last; for (let t = walk.nextNode(); t; t = walk.nextNode()) if (t.data.trim()) last = t
      const g = document.createRange(); g.selectNodeContents(last); return [g.getBoundingClientRect().right, pre.parentElement.querySelector('.copy').getBoundingClientRect().left]
    }, PRE)
    assert.ok(end > 0 && end <= button, `最後一個字到 ${Math.round(end)}，複製鈕從 ${Math.round(button)} 開始`)
  } },
]
