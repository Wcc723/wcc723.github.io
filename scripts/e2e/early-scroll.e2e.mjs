// 2026-12-24 補測試時抓到（e05afb8 修好）：VitePress 接手時固定捲到最上面（router.js 的 loadPage），網路慢的人先往下讀，程式載好就被拉回去。
// 這個站每一頁都是整頁載入，所以每開一頁都有一次；重新整理、點過目錄再按上一頁也會走到同一段。現在捲動位置交給瀏覽器（lib/keep-scroll.mjs、theme/utils/same-page.mjs）
import { alive, headings, post } from './site.mjs'
const NVM = post('install-nvm').url, LONG = post('weiya-lottery-ideas')
/** 捲過去，等真的到了 */
const to = async (p, top) => { await p.eval((t) => scrollTo({ top: t, behavior: 'instant' }), top); await p.wait((t) => Math.abs(scrollY - t) < 2, { args: [top] }) }
/** 一直記最高捲到哪：跳回最上面又跳回來，畫面閃一下，最後的位置還是對的。給 top 就等捲到那裡才開始記，沒給就從現在開始 */
const record = (top) => { if (top === undefined) window.__top = scrollY; const see = () => { if (window.__top !== undefined || Math.abs(scrollY - top) < 50) window.__top = Math.min(window.__top ?? scrollY, scrollY) }, frame = () => { see(); requestAnimationFrame(frame) }; addEventListener('scroll', see); setInterval(see, 4); frame() }
const watch = (p) => p.eval(record)
/** 重新整理會換一份新的頁面，外面的記錄帶不過去，所以放進頁面最前面。新頁面本來就從最上面開始，回到原位以後才算 */
const watchNext = async (p, top) => {
  const html = await p.eval(() => fetch(location.pathname).then((r) => r.text())), body = html.replace('<head>', `<head><script>(${record})(${top})</script>`); if (body === html) throw new Error('頁面裡沒有 <head>，記錄放不進去')
  p.route((q) => (q.type === 'document' ? { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body } : null))
}
/** 停在那裡，過一下也沒有被拉走，中間（watch 過的話）也沒有跳上去過 */
const stays = async (p, assert, top) => {
  const y = () => p.eval(() => Math.round(scrollY)); await p.wait((t) => Math.abs(scrollY - t) < 50, { args: [top], timeout: 3000 }).catch(() => {}); await p.sleep(300); assert.ok(Math.abs(await y() - top) < 50, `原本讀到 ${top}，變成 ${await y()}`)
  const high = await p.eval(() => Math.round(window.__top ?? 1e9)); assert.ok(high > top - 50, `中途跳到 ${high} 又跳回來`)
}
export default [
  { name: '程式還沒載好就先往下讀，載好後不會被拉回最上面', path: '/about/', on: ['phone', 'desktop', 'safari'], async run(p, assert) {
    // 程式先扣著，確定還沒接手、也已經捲到了才放行，不靠秒數
    const js = Promise.withResolvers(), mounted = () => p.eval(() => !!document.getElementById('app')?.__vue_app__)
    p.route(async (q) => { if (/\/assets\/.*\.js/.test(q.url)) await js.promise; return null })
    await p.eval((u) => { location.href = u }, NVM); await p.wait((u) => location.pathname === u && document.querySelectorAll('.prose p').length > 5, { args: [NVM] })
    await to(p, 900); assert.equal(await mounted(), false, '程式已經接手了，這一次沒有測到')
    await watch(p); js.resolve(); await alive(p, '.theme-toggle'); assert.equal(await mounted(), true); await stays(p, assert, 900)
  } },
  // 舊版看誰先跑完，不是每次都會被拉走，所以一次連做 4 遍。
  // 由頁面自己重新整理，不用 p.reload()：Safari 核心還沒記下捲到哪就被外面叫去重新整理，連沒有程式的頁都會回到最上面（2026-12-24 實測）
  { name: '讀到一半重新整理，還在剛才的地方', path: NVM, on: ['safari', 'safari-desktop'], async run(p, assert) {
    await watchNext(p, 1800)
    for (let i = 0; i < 4; i += 1) { await to(p, 1800); await p.nav(() => p.eval(() => { setTimeout(() => location.reload()) })); await stays(p, assert, 1800); assert.ok(await p.eval(() => window.__top !== undefined), '沒有記到，這一次沒有測到') }
  } },
  { name: '讀到一半點目錄跳到別段，按上一頁回到剛才讀的地方', path: LONG.url, on: ['desktop', 'safari-desktop'], async run(p, assert) {
    const n = headings(LONG).length - 1; await to(p, 1500); await p.click(`.post-toc__item:nth-child(${n + 1}) a`)
    await p.wait((i) => { const r = document.querySelectorAll('.prose :is(h2, h3)')[i].getBoundingClientRect(); return scrollY > 3000 && r.top >= 0 && r.top < innerHeight / 3 }, { args: [n] })
    await watch(p); await p.back(); await stays(p, assert, 1500)
  } },
]
