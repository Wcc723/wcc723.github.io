// 舊文裡的示範（components/demos/）：畫得出來、按得動。gemini 那篇和選取器練習在 demos.e2e.mjs。只畫圖、只有一顆按鈕的只在電腦跑
// 示範的程式照 2013 到 2021 年的原文跑，靠別人網站的 jQuery、d3 和 img.casper.tw 的舊樣式檔。測本機時由這裡給：第一次照網站寫的網址抓下來存在快取
// （jQuery、d3 核對網站寫的雜湊；樣式檔的規矩是不覆蓋，所以不會變），之後不連外
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { alive, noOldFont, ok, post } from './site.mjs'

const LIBS = new Map([...readFileSync(new URL('../../source/.vitepress/theme/components/demos/Embed.vue', import.meta.url), 'utf8').matchAll(/src: '(https:[^']+)',\s*integrity: 'sha384-([^']+)'/g)].map((m) => [m[1], m[2]]))
async function cached(url) {
  const sum = LIBS.get(url), dir = join(homedir(), '.cache/casper-e2e/libs'), file = join(dir, createHash('sha256').update(`${url} ${sum ?? ''}`).digest('hex').slice(0, 24)), right = (b) => (sum ? createHash('sha384').update(b).digest('base64') === sum : b.length > 0)
  if (existsSync(file) && right(readFileSync(file))) return readFileSync(file)
  const r = await fetch(url), b = Buffer.from(await r.arrayBuffer()); if (!r.ok || !right(b)) throw new Error(`${url} 回 ${r.status}，或內容跟網站寫的雜湊不一樣`)
  mkdirSync(dir, { recursive: true }); writeFileSync(`${file}.${process.pid}`, b); renameSync(`${file}.${process.pid}`, file); return b
}
/** 死亡率那三張 Google 試算表：測本機時給 12 個月的假資料，欄位和現在的一樣（2026-12-25 看過） */
const SHEET = { 0: '台北市', 1272070461: '高雄市', 697734144: '高雄縣市(合併)' }, sheet = (gid) => ['"id","time","value","percent"', ...Array.from({ length: 12 }, (_, i) => `"${i + 1}","1999-${String(i + 1).padStart(2, '0')}-01","1,0${i + 10}","0.${30 + i * 3 + String(gid).length}"`)].join('\n')
const sheetUrl = (gid) => `https://docs.google.com/spreadsheets/d/1hX3lqWLHFuwYiQeaBL0WevleUEOBAPKzshj2fJHogsM/gviz/tq?tqx=out:csv&gid=${gid}`
const rows = async (p, gid) => (p.live ? await (await fetch(sheetUrl(gid))).text() : sheet(gid)).trim().split('\n').slice(1).map((l) => { const [id, time, , percent] = [...l.matchAll(/"([^"]*)"/g)].map((m) => m[1]); return { id, time, percent } })
/** 左右兩半顏色不一樣的圖，讀得出像素對不對；n 不一樣，顏色就不一樣 */
const photoOf = (n) => ok('image/svg+xml', `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="rgb(200,${60 + n * 20},50)"/><rect width="20" height="40" fill="rgb(50,100,${120 + n * 15})"/></svg>`)
/** 示範要的外部檔案。正式站用真的，只換掉一定會被擋的 http 字型 */
const serve = (p) => p.route(async (q) => {
  if (/^https:\/\/img\.casper\.tw\/demoFile\/css\//.test(q.url)) return ok('text/css', noOldFont(String(p.live ? Buffer.from(await (await fetch(q.url)).arrayBuffer()) : await cached(q.url))))
  if (p.live) return null
  if (LIBS.has(q.url)) return ok('text/javascript', await cached(q.url))
  const gid = Object.keys(SHEET).find((g) => q.url === sheetUrl(g)); if (gid) return ok('text/csv', sheet(gid))
  if (q.url.startsWith('https://api.flickr.com/services/feeds/photos_public.gne?jsoncallback=jQuery')) return ok('text/javascript', `${new URL(q.url).searchParams.get('jsoncallback')}(${JSON.stringify({ items: Array.from({ length: 20 }, (_, i) => ({ media: { m: `https://live.staticflickr.com/${i}.jpg` } })) })})`)
  const pic = /^https:\/\/(?:live\.staticflickr\.com\/\d+\.jpg|img\.casper\.tw\/images\/(?:2013-winter\/cd2|mayday\/00(\d))\.jpg|images\.unsplash\.com\/photo-1513313778780-9ae4807465f0\?.*)$/.exec(q.url); return pic && photoOf(Number(pic[1] ?? 0))
})
const near = (a, b, d = 0.6) => Math.abs(a - b) <= d
/** SVG 裡的每一個 q：文字和要的屬性（數字） */
const marks = (p, q, ...names) => p.eval((s, list) => [...document.querySelectorAll(`.demo svg ${s}`)].map((e) => ({ t: e.textContent, ...Object.fromEntries(list.map((n) => [n, Number(e.getAttribute(n))])) })), q, names)
/** 上面的圖捲到附近才載，載好版面會動：要用滑鼠、手指之前，先等文章的圖都載完 */
const settled = (p) => p.wait(() => [...document.querySelectorAll('main img')].map((i) => { i.loading = 'eager'; return i.complete }).every(Boolean), { timeout: 10000, why: '文章的圖沒有載完' })
/** 真的看得到：把那一塊截下來，跟底色不一樣的點至少佔 least。藏起來、透明、被蓋住、線沒有顏色都會是 0 */
async function seen(p, q, least = 0.002) {
  const clip = await p.eval((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: Math.min(r.width, innerWidth - r.x), height: Math.min(r.height, 700), scale: 1 } }, q)
  const { data } = await p.raw.send('Page.captureScreenshot', { format: 'png', clip })
  const ink = await p.eval(async (src) => {
    const i = new Image(); i.src = src; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, n = new Map()
    for (let k = 0; k < d.length; k += 4) { const key = (d[k] >> 4 << 8) | (d[k + 1] >> 4 << 4) | d[k + 2] >> 4; n.set(key, (n.get(key) ?? 0) + 1) } return 1 - Math.max(...n.values()) / (d.length / 4)
  }, `data:image/png;base64,${data}`); if (ink < least) throw new Error(`${q} 看起來是空白的（有畫的地方只佔 ${(ink * 100).toFixed(2)}%）`)
}
/** 等示範畫出 n 個 q，而且真的看得到 */
const drew = async (p, q, n) => { await p.wait((s, k) => document.querySelectorAll(`.demo svg ${s}`).length === k, { args: [q, n], timeout: 8000, why: `示範沒有畫出 ${n} 個 ${q}` }); await seen(p, '.demo svg') }
/** 下拉選單、滑桿選好一個值 */
const pick = (p, q, v) => p.eval((s, x) => { const e = document.querySelector(s); e.value = x; if (e.value !== x) throw new Error(`${s} 沒有 ${x} 可以選`); for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })) }, q, v)
const css = (p, q, name) => p.eval((s, n) => getComputedStyle(document.querySelector(s))[n], q, name)
/** canvas 上那一點的顏色 [r, g, b, a] */
const dot = (p, q, x, y) => p.eval((s, a, b) => [...document.querySelector(s).getContext('2d').getImageData(a, b, 1, 1).data], q, x, y)
/** 自己把那張圖讀一次，回每一點的顏色 */
const photo = (p, url) => p.eval(async (u) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = u; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data; let sum = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) sum = sum.map((v, n) => v + d[k + n]); const at = (Math.floor(i.height / 2) * i.width + Math.floor(i.width * 0.8)) * 4; return { w: i.width, h: i.height, avg: sum.map((v) => Math.floor(v / (d.length / 4))), some: [...d.slice(at, at + 3)] } }, url)
const demo = (name, slug, run, on) => ({ name, path: 'about:blank', on, slug, run })
const D3 = (n) => `Ironman-30-days-${n}`, PEOPLE = 'Tyler 234 Boy 124 Joe 357 Alan 946 Cristin 689 Joshua 436 Kathy 654 Lucy 245 Mickey 358 Jeffery 421 Alexander 526 Hilton 313 Sammy 134 Shawn 367'.split(' ').reduce((l, x, i, a) => (i % 2 ? [...l, [a[i - 1], x]] : l), [])

const LIST = [
  demo('CSS Animation 的練習：換動畫、秒數、次數，方塊真的跟著變，下面的程式碼也是', 'css-animation', async (p, assert) => {
    const box = '.css-animation-demo .box', code = () => p.eval(() => document.querySelector('.css-animation-demo pre').innerText); await alive(p, '#animationName')
    assert.equal(await css(p, box, 'animationName'), 'rotate-keyframe'); const was = await p.eval((q) => getComputedStyle(document.querySelector(q)).transform, box); await p.wait((q, t) => getComputedStyle(document.querySelector(q)).transform !== t, { args: [box, was], why: '方塊沒有在轉' })
    for (const [id, prop, v, want = v] of [['animationName', 'animation-name', 'move-object'], ['animationDuration', 'animation-duration', '500ms', '0.5s'], ['animationIterationCount', 'animation-iteration-count', '3'], ['animationTimingFunction', 'animation-timing-function', 'ease-in'], ['animationDirection', 'animation-direction', 'reverse'], ['animationFillMode', 'animation-fill-mode', 'both'], ['animationDelay', 'animation-delay', '2s'], ['animationPlayState', 'animation-play-state', 'paused']]) {
      await pick(p, `#${id}`, v); await p.wait((q, n, x) => getComputedStyle(document.querySelector(q)).getPropertyValue(n) === x, { args: [box, prop, want], why: `${prop} 沒有變成 ${want}` }); assert.ok((await code()).includes(`${prop}: ${v};`), `程式碼沒有 ${prop}: ${v}`)
    }
    // 每一個選項都要是有效的值，選了方塊真的照做：給了無效的值，瀏覽器會留著上一個，畫面跟印出來的程式碼就對不上
    for (const id of await p.eval(() => [...document.querySelectorAll('.css-animation-demo select')].map((e) => e.id))) {
      const prop = `animation-${id.slice(9).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).slice(1)}`, values = await p.eval((q) => [...document.querySelectorAll(`#${q} option`)].map((o) => o.value).filter(Boolean), id); assert.ok(values.length > 1)
      for (const v of values) {
        // 乾淨的元素單獨套這個值，算出來是多少，方塊就要是多少
        const want = await p.eval((n, x) => { if (!CSS.supports(n, x)) return null; const e = document.body.appendChild(document.createElement('i')); e.style.setProperty(n, x); const y = getComputedStyle(e).getPropertyValue(n); e.remove(); return y }, prop, v); assert.notEqual(want, null, `${prop}: ${v} 不是有效的值`)
        await pick(p, `#${id}`, v); await p.wait((q, n, x) => getComputedStyle(document.querySelector(q)).getPropertyValue(n) === x, { args: [box, prop, want], why: `選了 ${v}，方塊的 ${prop} 不是 ${want}` }); assert.ok((await code()).includes(`${prop}: ${v};`))
      }
    }
    // 文章裡教的每一行也都要是有效的值，讀者會照抄
    const bad = await p.eval(() => [...document.querySelectorAll('.prose div[class*=language-] code')].flatMap((c) => [...c.innerText.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/^\s*(animation-[a-z-]+):\s*([^;{}]+);/gm)]).map(([, n, v]) => [n, v.trim()])); assert.ok(bad.length > 15, `只找到 ${bad.length} 行`)
    assert.deepEqual(await p.eval((l) => l.filter(([n, v]) => !CSS.supports(n, v)), bad), [])
    await pick(p, '#animationName', ''); await p.wait((q) => getComputedStyle(document.querySelector(q)).animationName === 'none', { args: [box] }); assert.ok(!(await code()).includes('animation-name:'))
  }),
  demo('CSS 分欄的練習：每個選單都改得到範例', 'css-column', async (p, assert) => {
    await p.wait(() => window.jQuery?._data(document.querySelector('#column-count'), 'events')?.change)
    for (const [id, v, q, name, want = v] of [['column-count', '3', '.column-demo', 'columnCount'], ['column-gap', '30px', '.column-demo', 'columnGap'], ['column-rule-style', 'dashed', '.column-demo', 'columnRuleStyle'], ['column-rule-width', '5px', '.column-demo', 'columnRuleWidth'], ['column-rule-color', '#ff0000', '.column-demo', 'columnRuleColor', 'rgb(255, 0, 0)'], ['column-span', 'all', '.column-demo h3', 'columnSpan'], ['column-break-inside', 'avoid', '.column-demo p', 'breakInside'], ['column-break-before', 'always', '.columnBreak', 'breakBefore', 'column'], ['column-break-after', 'avoid', '.columnBreak', 'breakAfter'], ['column-width', '150px', '.column-demo', 'columnWidth']]) { await pick(p, `#${id}`, v); assert.equal(await css(p, q, name), want, id) }
  }),
  demo('毛玻璃的選單：選什麼特效，範例就套什麼，也寫出來', 'frosted-glass', async (p, assert) => {
    const q = '#backdrop-filter', list = await p.eval((s) => [...document.querySelectorAll(`${s} option:not([disabled])`)].map((o) => o.value), q); assert.ok(list.length > 5); await p.box(q); assert.ok(await p.eval((s) => document.querySelector(s).checkVisibility({ opacityProperty: true, visibilityProperty: true }), q), '選單看不見')
    // 程式晚一點才接手，沒有記號可以等：選第一個，選到有反應為止
    await p.wait((s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); return document.querySelector('#backdrop-text').innerText === v }, { args: [q, list[0]], why: '選了特效，範例沒有反應' })
    for (const v of list) { await pick(p, '#backdrop-filter', v); assert.equal(await p.text('#backdrop-text'), v); assert.equal((await css(p, '#custom-backdrop', 'backdropFilter')).split('(')[0], v.split('(')[0]) }
  }),
  demo('Canvas 畫圖：四個範例都畫出來', 'html5-canvas-01', async (p, assert) => {
    await p.wait(() => document.querySelector('#canvasC')?.getContext('2d').getImageData(125, 75, 1, 1).data[3] > 0); for (const q of ['canvas#Canvas', '#canvas2', '#canvasB', '#canvasC']) await seen(p, q, 0.02)
    for (const [q, x, y, want] of [['canvas#Canvas', 15, 15, [200, 0, 0, 255]], ['canvas#Canvas', 80, 75, [0, 0, 200, 128]], ['#canvas2', 15, 15, [200, 0, 0, 255]], ['#canvas2', 30, 30, [0, 0, 0, 0]], ['#canvasB', 75, 80, [0, 0, 0, 255]], ['#canvasB', 20, 30, [0, 0, 0, 0]]]) { const got = await dot(p, q, x, y); assert.ok(got.every((v, i) => near(v, want[i], 2)), `${q} 的 (${x}, ${y}) 是 ${got}`) }
    assert.deepEqual((await dot(p, '#canvas2', 40, 70)).slice(0, 3).map((v) => (v > 150 ? 1 : 0)), [0, 1, 0])
  }, ['desktop']),
  demo('Canvas 改圖片顏色：第一張是負片，第二張跟著三條滑桿變', 'html5-canvas-02', async (p, assert) => {
    const img = await photo(p, 'https://img.casper.tw/images/2013-winter/cd2.jpg'), at = [Math.floor(img.w * 0.8), Math.floor(img.h / 2)], [r, g, b] = img.some
    const is = (q, want) => p.wait((s, x, y, w) => { const c = document.querySelector(s); if (c.width !== w[3]) return false; const d = c.getContext('2d').getImageData(x, y, 1, 1).data; return [0, 1, 2].every((i) => Math.abs(d[i] - w[i]) <= 2) }, { args: [q, ...at, [...want, img.w]], why: `${q} 的顏色不是 ${want}` })
    await is('#canvas', [255 - r, 255 - g, 255 - b]); await is('#canvas2', [r, 0, 0]); await seen(p, '#canvas', 0.02); await seen(p, '#canvas2', 0.02)
    for (const [id, want] of [['#colorG', [r, g, 0]], ['#colorB', [r, g, b]]]) { await p.eval((q) => document.querySelector(q).focus(), id); await p.key('End'); await is('#canvas2', want) }
    await p.eval(() => document.querySelector('#colorR').focus()); await p.key('Home'); await is('#canvas2', [0, g, b])
  }),
  demo('Canvas 小畫家：調顏色、用滑鼠畫、存成圖', 'html5-canvas-03', async (p, assert) => {
    await p.wait(() => window.jQuery?._data(document.querySelector('#save'), 'events')?.click); await p.eval(() => document.querySelector('#red').focus()); await p.key('End'); assert.equal(await p.eval(() => document.querySelector('#vred').value), '255'); await settled(p)
    const b = await p.box('canvas#canvas'), at = (x, y) => [b.left + x, b.top + y]; await p.raw.mouse('Moved', ...at(100, 100)); await p.raw.mouse('Pressed', ...at(100, 100))
    for (let i = 1; i <= 10; i += 1) await p.raw.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.left + 100 + i * 10, y: b.top + 100, button: 'left', buttons: 1 }); await p.raw.mouse('Released', ...at(200, 100)); await p.raw.mouse('Moved', ...at(200, 200))
    const red = async (x, y) => { const d = await dot(p, 'canvas#canvas', x, y); return d[0] > 200 && d[1] < 40 && d[3] > 60 }; assert.ok(await red(150, 99) || await red(150, 100), '畫過的地方不是紅色'); assert.equal((await dot(p, 'canvas#canvas', 200, 150))[3], 0, '放開滑鼠還在畫')
    const f = await p.download(() => p.click('#save')); assert.equal(f.name, 'aShareaDay.png'); assert.equal(f.body.subarray(1, 4).toString(), 'PNG'); assert.ok(f.body.length > 500)
  }, ['desktop']),
  demo('專輯封面換背景色：選哪一張，背景就是那一張的平均色', 'html5-canvas-04', async (p, assert) => {
    await p.wait(() => window.jQuery?._data(document.querySelector('#cover-b'), 'events')?.change)
    await settled(p); const seenBg = new Set()
    for (const [id, n] of [['b', 2], ['e', 5]]) { const { avg } = await photo(p, `https://img.casper.tw/images/mayday/00${n}.jpg`); await p.click(`.controllor label[for="cover-${id}"]`); await p.wait((w) => getComputedStyle(document.querySelector('#album')).backgroundColor === w, { args: [`rgb(${avg.join(', ')})`], why: `選第 ${n} 張，背景不是 rgb(${avg})` }); assert.equal(await p.eval((x) => document.querySelector(`#cover-${x}`).checked, id), true); seenBg.add(String(avg)) }
    assert.equal(seenBg.size, 2, '兩張封面的平均色一樣，量不出有沒有換')
  }),
  demo('重複點擊的比較：紅色每一下都算，綠色動到一半不算', 'jquery-repeat-click', async (p, assert) => {
    await p.wait(() => window.jQuery?._data(document.querySelector('.d0818click'), 'events')?.click); await settled(p)
    const at = () => p.eval(() => ['.old', '.new'].map((q) => Math.round(document.querySelector(`.d0818 ${q}`).getBoundingClientRect().x))), [x0, x1] = await at(), left = async () => { const [a, b] = await at(); return [a - x0, b - x1] }, still = () => p.wait(() => !window.jQuery(':animated').length)
    for (const [q, want] of [['.old', 'rgb(255, 0, 0)'], ['.new', 'rgb(0, 128, 0)']]) assert.ok(await p.eval((s, w) => { const e = document.querySelector(`.d0818 ${s}`), r = e.getBoundingClientRect(), c = getComputedStyle(e).backgroundColor; return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 20 && r.height > 20 && c === w }, q, want), `${q} 那一塊看不到`)
    const r = await p.box('.d0818click'); for (let i = 0; i < 5; i += 1) await p.at(r.x, r.y); await still(); const [red, green] = await left(); assert.equal(red, 50); assert.ok(green >= 10 && green < 50, `連按 5 下，綠色走了 ${green}`)
    await p.at(r.x, r.y); await still(); assert.deepEqual(await left(), [60, green + 10])
  }),
  demo('jQuery 讀 JSON：放四張 Flickr 的照片', 'js-json', async (p, assert) => { await p.wait(() => { const l = [...document.querySelectorAll('#images img')]; return l.length === 4 && l.every((i) => i.naturalWidth > 0) }, { timeout: 8000, why: '沒有四張照片' }); assert.equal(new Set(await p.eval(() => [...document.querySelectorAll('#images img')].map((i) => i.src))).size, 4) }, ['desktop']),
  demo('fetch 抓圖片：抓到的圖放進文章', 'javascript-fetch', async (p, assert) => { await p.wait(() => document.querySelector('.newImg img')?.naturalWidth > 0, { timeout: 8000, why: '圖沒有出來' }); assert.match(await p.attr('.newImg img', 'src'), /^blob:/) }, ['desktop']),
  demo('d3 第一張圖：每一條的高度是數字的三倍', D3('08'), async (p, assert) => {
    await p.wait(() => document.querySelectorAll('.demo .bar').length === 20); const n = (await p.text('.pre')).split(',').map(Number); assert.ok(n.length === 20 && n.every((x) => x >= 5 && x < 35), String(n)); assert.deepEqual(await p.eval(() => [...document.querySelectorAll('.demo .bar')].map((e) => e.style.height)), n.map((x) => `${x * 3}px`)); await seen(p, '.demo', 0.05)
  }, ['desktop']),
  demo('d3 畫圓：位置和大小照資料', D3('09'), async (p, assert) => {
    await drew(p, 'circle', 20); const c = await marks(p, 'circle', 'cx', 'cy', 'r'), t = (await marks(p, 'text')).map((x) => x.t.split(',').map(Number)); assert.equal(t.length, 20); for (const [i, [a, b]] of t.entries()) assert.ok(c[i].cx === a + 10 && c[i].cy === b + 10 && near(c[i].r, Math.sqrt(250 - b), 0.01), `第 ${i + 1} 個`)
  }, ['desktop']),
  demo('d3 尺度：最小的在左下、最大的在右上，都沒有超出去', D3('10'), async (p, assert) => {
    await drew(p, 'circle', 20); const c = await marks(p, 'circle', 'cx', 'cy'), t = (await marks(p, 'text')).map((x) => x.t.split(',').map(Number)), scale = (list, a, b) => { const lo = Math.min(...list), hi = Math.max(...list); return (v) => a + (v - lo) / (hi - lo) * (b - a) }
    assert.equal(t.length, 20); const x = scale(t.map((v) => v[0]), 20, 580), y = scale(t.map((v) => v[1]), 230, 20); for (const [i, [a, b]] of t.entries()) assert.ok(near(c[i].cx, x(a)) && near(c[i].cy, y(b)), `第 ${i + 1} 個`)
  }, ['desktop']),
  ...[['11', '長條圖', 20], ['13', '讀 CSV 的長條圖', 14]].map(([n, what, many]) => demo(`d3 ${what}：每一條的高度照數字，都站在同一條底線上`, D3(n), async (p, assert) => {
    await drew(p, 'rect', many); const bars = await marks(p, 'rect', 'x', 'y', 'height', 'width'), v = (await marks(p, 'svg > text'.replace('svg > ', '> '))).map((x) => Number(x.t)); assert.equal(v.length, many); await seen(p, '.demo svg', 0.1); const lo = Math.min(...v), hi = Math.max(...v)
    for (const [i, b] of bars.entries()) assert.ok(near(b.height, 30 + (v[i] - lo) / (hi - lo) * 190) && near(b.y + b.height, 250) && near(b.x, 30 + i * 540 / many) && near(b.width, 540 / many - 2), `第 ${i + 1} 條：${v[i]} 高 ${b.height}，在 ${b.x}`)
    if (n === '13') { assert.deepEqual(v, PEOPLE.map((x) => Number(x[1]))); assert.deepEqual((await marks(p, 'g text')).map((x) => x.t), PEOPLE.map((x) => x[0])) }
  }, ['desktop'])),
  demo('d3 讀 CSV：讀到的資料印出來', D3('12'), async (p, assert) => { await p.wait(() => document.querySelector('.demo').innerText.startsWith('[{')); assert.deepEqual(JSON.parse(await p.text('.demo')), PEOPLE.map(([name, value]) => ({ name, value }))) }, ['desktop']),
  demo('d3 座標軸：一百個點都在軸的範圍裡', D3('14'), async (p, assert) => {
    // 原文的範圍也是亂數，大約千分之三的機會小到全部是 0，那一次沒有刻度：重新整理換一批
    let c, t, X, Y; for (let k = 0; k < 4 && !(X && Y); k += 1) { if (k) await p.reload(); await drew(p, 'circle', 100); c = await marks(p, 'circle', 'cx', 'cy'); t = (await marks(p, '> text')).map((x) => x.t.split(',').map(Number)); assert.equal(t.length, 100); [X, Y] = [0, 1].map((n) => Math.max(...t.map((v) => v[n]))) }
    for (const [i, [a, b]] of t.entries()) assert.ok(near(c[i].cx, 30 + a / X * 540) && near(c[i].cy, 370 - b / Y * 340), `第 ${i + 1} 個`)
    for (const k of [1, 2]) assert.ok((await p.eval((n) => document.querySelectorAll('.demo svg .axis')[n - 1].querySelectorAll('.tick').length, k)) > 2, '軸上沒有刻度')
  }, ['desktop']),
  demo('d3 折線圖：五十個點連成一條線', D3('15'), async (p, assert) => {
    await drew(p, 'g > path:not(.domain)', 1); const d = await p.eval(() => document.querySelector('.demo svg g > path:not(.domain)').getAttribute('d')), pts = d.slice(1).split('L').map((x) => x.split(',').map(Number)); assert.equal(pts.length, 50); const pen = await p.eval(() => { const c = getComputedStyle(document.querySelector('.demo svg g > path:not(.domain)')); return [c.stroke, parseFloat(c.strokeWidth)] }); assert.ok(/^rgb\(/.test(pen[0]) && pen[1] >= 1, `折線的顏色是 ${pen}`)
    for (const [i, [x]] of pts.entries()) assert.ok(near(x, (i + 1) / 50 * 580), `第 ${i + 1} 點`); const ys = pts.map((x) => x[1]); assert.ok(near(Math.min(...ys), 0) && near(Math.max(...ys), 300)); assert.equal(await p.count('.demo svg .axis'), 2)
  }, ['desktop']),
  demo('d3 接 Google 試算表：讀得到高雄市的資料', D3('17'), async (p, assert) => { const want = (await rows(p, 1272070461))[5].time; await p.wait(() => document.querySelector('.demo .log')?.innerText, { timeout: 8000 }); assert.equal(await p.text('.demo .log'), `success:高雄市,${want}`); assert.deepEqual(p.asked().filter((u) => u.startsWith('https://docs.google.com/')), [sheetUrl(1272070461)], '讀的不是高雄市那一張') }, ['desktop']),
  ...[['16', [0, 1272070461]], ['18', [0, 1272070461, 697734144]]].map(([n, gids]) => demo(`d3 死亡率折線圖（${gids.length} 條線）：每個月一個點，指到點就說明那個月`, D3(n), async (p, assert) => {
    const data = await Promise.all(gids.map((g) => rows(p, g))), months = data[0].length; await drew(p, 'circle.dot', months * gids.length); assert.equal(await p.count('.demo svg path[style*="stroke"]'), gids.length); assert.deepEqual((await p.eval(() => [...document.querySelectorAll('.demo svg g > text')].map((e) => e.textContent).filter((t) => /\D/.test(t.replace('.', ''))))).sort(), gids.map((g) => SHEET[g]).sort())
    const i = Math.floor(months / 2); assert.equal(await css(p, '#tooltip', 'opacity'), '0'); await settled(p); await p.eval(() => document.querySelector('.demo svg').scrollIntoView({ block: 'center', behavior: 'instant' }))
    const at = await p.eval((k) => { const r = document.querySelectorAll('.demo svg circle.dot')[k].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, i); await p.raw.mouse('Moved', ...at); await p.wait(() => getComputedStyle(document.querySelector('#tooltip')).opacity === '1', { why: '指到點，沒有跳出說明' })
    const tip = (await p.text('#tooltip')).replace(/\s+/g, ''); assert.ok(tip.startsWith(data[0][i].time), tip); for (const [k, g] of gids.entries()) assert.ok(tip.includes(`${SHEET[g]}/${data[k][i].percent}%`), `${tip} 沒有 ${SHEET[g]} 的 ${data[k][i].percent}`); await p.raw.mouse('Moved', 5, 5); await p.wait(() => getComputedStyle(document.querySelector('#tooltip')).opacity === '0', { why: '移開了，說明還在' })
  }, ['desktop'])),
  demo('d3 圈圈：滑到哪，圈圈就從哪裡冒出來，兩秒後消失', D3('19'), async (p, assert) => {
    await p.wait(() => document.querySelectorAll('.demo svg rect').length === 1); await settled(p); const b = await p.box('.demo svg rect'), at = [120, 200, 280], y = 150, touch = (type, x) => p.raw.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x: b.left + x, y: b.top + y }] })
    if (p.phone) { await touch('touchStart', 60); for (const x of at) await touch('touchMove', x) } else for (const x of at) await p.raw.mouse('Moved', b.left + x, b.top + y)
    await p.wait(() => document.querySelectorAll('.demo circle').length > 0, { why: '沒有冒出圈圈' }); for (const c of await marks(p, 'circle', 'cx', 'cy')) assert.ok(at.some((x) => near(c.cx, x, 2)) && near(c.cy, y, 2), `圈圈在 ${c.cx}, ${c.cy}`)
    if (p.phone) await touch('touchEnd'); await p.wait(() => !document.querySelectorAll('.demo circle').length, { timeout: 6000, why: '圈圈一直在' })
  }),
  demo('d3 分割圖：六十塊，滑鼠移到哪就重新分', D3('20'), async (p, assert) => {
    await drew(p, 'g path', 60); await settled(p); const look = () => p.eval(() => [...document.querySelectorAll('.demo svg g path')].map((e) => e.getAttribute('d')).sort().join()), first = await look(), b = await p.box('.demo svg')
    for (const [x, y] of [[80, 80], [260, 180]]) { await p.at(b.left + x, b.top + y); const here = await p.eval((a, c) => { const e = document.elementFromPoint(a, c); return e.matches('.demo svg g path, .demo svg circle') }, b.left + x, b.top + y); assert.ok(here); assert.equal(await p.count('.demo svg g path'), 60) }
    assert.notEqual(await look(), first, '滑鼠移動，圖沒有重新分')
  }),
  demo('d3 轉場：按一下，一百個點移到新的位置', D3('21'), async (p, assert) => {
    await drew(p, 'circle', 100); const look = () => marks(p, 'circle', 'cx', 'cy', 'r'), was = await look()
    // 新的資料是亂數，範圍太小會全部擠在一起；固定住，每一點不一樣
    await p.eval(() => { let k = 0; Math.random = () => { k = (k * 37 + 11) % 101; return 0.4 + k / 200 } }); await p.click('.demo .btn'); await p.wait(() => [...document.querySelectorAll('.demo circle')].every((c) => c.getAttribute('r') === '5' && /^(black|#000000|rgb\(0, ?0, ?0\))$/.test(c.getAttribute('fill'))), { timeout: 6000, why: '點沒有全部移好' })
    await seen(p, '.demo svg'); const now = await look(); assert.equal(now.length, 100); assert.ok(now.filter((c, i) => !near(c.cx, was[i].cx) || !near(c.cy, was[i].cy)).length > 50, '點沒有移動'); assert.ok(now.every((c) => c.cx >= 29 && c.cx <= 571 && c.cy >= 29 && c.cy <= 371), '有點跑到軸外面')
  }, ['desktop']),
  demo('d3 更新資料：按一下換一批，變多會補上、變少會拿掉，條寬跟著變', D3('22'), async (p, assert) => {
    await drew(p, 'rect', 20); const bars = await marks(p, 'rect', 'height'), v = (await marks(p, 'text')).map((x) => Number(x.t)); assert.equal(v.length, 20); for (const [i, b] of bars.entries()) assert.ok(near(b.height, v[i] / Math.max(...v) * 200), `第 ${i + 1} 條：${v[i]} 高 ${b.height}`)
    // 新的條數和數字是亂數，這裡固定住：原文的彈跳動畫會讓很矮的長條瞬間變成負的高度，瀏覽器記一行錯，讀者看不出來
    for (const [r, n] of [[0.84, 26], [0.21, 7]]) {
      await p.eval((x) => { Math.random = () => x }, r); await p.click('.demo .update_btn')
      await p.wait((k) => { const l = [...document.querySelectorAll('.demo svg rect')]; return l.length === k && document.querySelectorAll('.demo svg text').length === k && l.every((e, i) => [['height', 200], ['y', 0], ['width', 500 / k - 1], ['x', Math.floor(500 / k) * i + Math.round((500 - Math.floor(500 / k) * k) / 2)]].every(([a, w]) => Math.abs(e.getAttribute(a) - w) < 0.01)) }, { args: [n], timeout: 8000, why: `換成 ${n} 條以後，圖沒有排好` })
    }
  }, ['desktop']),
]

export default LIST.map(({ name, slug, on, run }) => ({ name, path: post('css-selector').url, ...(on && { on }), async run(p, assert) { await serve(p); await p.go(post(slug).url); await run(p, assert) } }))
