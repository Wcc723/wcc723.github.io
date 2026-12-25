import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { keepContent, keepForeignNodes, keepPageOnLoadError } from './keep-content.mjs'
import { withoutRouterScroll } from './keep-scroll.mjs'

process.env.NODE_ENV = 'production' // 要測的是讀者拿到的那一版 Vue
const require = createRequire(import.meta.url)
const vitepress = dirname(require.resolve('vitepress/package.json'))
const vue = createRequire(require.resolve('vue/package.json'))
const runtimeDom = createRequire(vue.resolve('@vue/runtime-dom/package.json'))
const core = join(dirname(runtimeDom.resolve('@vue/runtime-core/package.json')), 'dist/runtime-core.esm-bundler.js')
const ROUTER = join(vitepress, 'dist/client/app/router.js')
const router = readFileSync(ROUTER, 'utf8')
const runtime = readFileSync(core, 'utf8')

// ── 改得到、換版會發現 ──
test('裝著的 VitePress：重試也失敗、畫面上有內容時停住不接手；順序跟 keep-scroll 對調也一樣', () => {
  const out = keepPageOnLoadError(router)
  const fallback = out.slice(out.indexOf('if (!isRetry)'), out.indexOf("route.data = { ...notFoundPageData, relativePath }"))
  assert.match(fallback, /if \(inBrowser && document\.getElementById\('app'\)\?\.firstElementChild\) \{[\s\S]+?new Promise\(\(\) => \{ \}\);\s+\}\s+route\.path =/)
  assert.equal(withoutRouterScroll(out), keepPageOnLoadError(withoutRouterScroll(router)))
})

test('套件換版後找不到原文，或出現兩次，都要失敗', () => {
  assert.throws(() => keepPageOnLoadError('go()'), /出現 0 次/)
  assert.throws(() => keepPageOnLoadError(router + router), /出現 2 次/)
  assert.throws(() => keepForeignNodes('hydrate()'), /出現 0 次/)
  assert.throws(() => keepForeignNodes(runtime.replace('return el.nextSibling;', '')), /return el\.nextSibling;」出現 0 次/)
})

test('外掛只動那兩個檔；整次建置少了一個就失敗', () => {
  const plugin = keepContent(), ctx = { error: (m) => { throw new Error(m) } }, app = (code) => ({ 'app.js': { type: 'chunk', fileName: 'app.js', code } })
  const good = "'[blog] 這一頁的程式檔載不到','.google-auto-placed, .adsbygoogle'"
  plugin.configResolved({ build: { ssr: false } })
  assert.equal(plugin.transform(router, '/x/vitepress/dist/client/app/index.js'), null)
  assert.ok(plugin.transform(router, ROUTER).code)
  assert.throws(() => plugin.generateBundle.call(ctx, {}, app(good)), /runtime-core/)
  assert.ok(plugin.transform(runtime, core).code)
  plugin.generateBundle.call(ctx, {}, app(good))
  // 轉換過但沒有進到輸出、固定區塊裡有註解，也要失敗
  assert.throws(() => plugin.generateBundle.call(ctx, {}, app("'[blog] 這一頁的程式檔載不到'")), /runtime-core/)
  for (const bad of ["'<p>甲</p><!--x--><p>乙</p>',3", "`<p>甲</p>  <p>乙</p>`,3", String.raw`"<img src=\"a\">\n<p>乙</p>",3`]) assert.throws(() => plugin.generateBundle.call(ctx, {}, app(`${good};s(${bad})`)), /固定區塊最外層/, bad)
  for (const ok of ["'<p>甲</p> <p>乙</p>',3", String.raw`"<pre>\n  <i>甲</i>\n  <b>乙</b><!--x--></pre><br><p>乙</p>",3`]) plugin.generateBundle.call(ctx, {}, app(`${good};s(${ok})`))
  plugin.generateBundle.call(ctx, {}, app(good + ";s('<p>甲</p><p>乙</p>',2);f({d:'<!-- SVG -->'},1)"))
  // 伺服器端那次不查；下一輪建置重新數，不會沿用上一輪的
  plugin.configResolved({ build: { ssr: true } }); plugin.generateBundle.call(ctx, {}, {})
  plugin.configResolved({ build: { ssr: false } }); assert.throws(() => plugin.generateBundle.call(ctx, {}, app(good)), /router/)
})

// ── 真的跑 Vue 的接手，節點樹用下面這棵假的 ──
class Node {
  constructor(nodeType, data = '') { this.nodeType = nodeType; this.data = data; this.parentNode = null; this.childNodes = [] }
  get firstChild() { return this.childNodes[0] ?? null }
  get lastChild() { return this.childNodes.at(-1) ?? null }
  get firstElementChild() { return this.childNodes.find((n) => n.nodeType === 1) ?? null }
  get nextSibling() { const s = this.parentNode?.childNodes; return s?.[s.indexOf(this) + 1] ?? null }
  get previousSibling() { const s = this.parentNode?.childNodes; return s?.[s.indexOf(this) - 1] ?? null }
  get isConnected() { return this.nodeType === 9 || !!this.parentNode?.isConnected }
  get id() { return this.attrs?.id ?? '' }
  get tagName() { return this.tag?.toUpperCase() }
  get namespaceURI() { return 'http://www.w3.org/1999/xhtml' }
  get classList() { const c = (this.attrs?.class ?? '').split(' ').filter(Boolean); return { length: c.length, contains: (x) => c.includes(x) } }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.filter((n) => n.nodeType !== 8).map((n) => n.textContent).join('') }
  set textContent(t) { for (const n of [...this.childNodes]) n.remove(); if (t) this.insertBefore(new Node(3, t), null) }
  get outerHTML() { return this.nodeType === 3 ? this.data : this.nodeType === 8 ? `<!--${this.data}-->` : `<${this.tag}${Object.entries(this.attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}>${this.innerHTML}</${this.tag}>` }
  get innerHTML() { return this.childNodes.map((n) => n.outerHTML).join('') }
  hasChildNodes() { return this.childNodes.length > 0 }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null }
  getAttribute(k) { return this.attrs[k] ?? null }
  hasAttribute(k) { return k in this.attrs }
  matches(q) { assert.equal(q, '.google-auto-placed, .adsbygoogle'); return this.classList.contains('google-auto-placed') || this.classList.contains('adsbygoogle') }
  querySelector(q) { for (const n of this.childNodes) { if (n.nodeType !== 1) continue; const hit = n.matches(q) ? n : n.querySelector(q); if (hit) return hit } return null }
  remove() { const s = this.parentNode?.childNodes; if (s) s.splice(s.indexOf(this), 1); this.parentNode = null }
  replaceChild(n, old) { this.insertBefore(n, old); old.remove() }
  insertBefore(n, ref) { n.remove(); n.parentNode = this; const s = this.childNodes; s.splice(ref ? s.indexOf(ref) : s.length, 0, n) }
}
const el = (tag, attrs = {}, ...kids) => { const n = Object.assign(new Node(1), { tag, attrs }); for (const k of kids.flat()) n.insertBefore(typeof k === 'string' ? new Node(3, k) : k, null); return n }
const note = (s) => new Node(8, s)

const dir = mkdtempSync(join(tmpdir(), 'keep-content-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))
const real = createRequire(core)
const esm = (name) => pathToFileURL(join(dirname(real.resolve(`${name}/package.json`)), `dist/${name.split('/')[1]}.esm-bundler.js`)).href
const load = async (name, code) => { const f = join(dir, name); writeFileSync(f, code.replace(/from (['"])(@vue\/[a-z-]+)\1/g, (_, q, m) => `from '${esm(m)}'`)); return import(pathToFileURL(f).href) }
const patched = await load('patched.mjs', keepForeignNodes(runtime))
const plain = await load('plain.mjs', runtime)

/** 規格 → 伺服器給的節點；接手時按鈕的事件綁到哪個節點 */
const made = new Map(), bound = new Map()
const ops = {
  patchProp(n, key, _, fn) { if (key === 'onClick') bound.set(fn.spec, n) }, createText: (t) => new Node(3, t), createComment: (t) => new Node(8, t), createElement: (t) => el(t),
  setText: (n, t) => { n.data = t }, setElementText: (n, t) => { n.textContent = t }, parentNode: (n) => n.parentNode, nextSibling: (n) => n.nextSibling, querySelector: () => null,
  insert: (n, p, a) => p.insertBefore(n, a ?? null), remove: (n) => n.remove(), setScopeId() {}, cloneNode() { throw new Error('用不到') },
  // 建置後的文章只記幾個區塊，內容是空的：重做一次就真的沒了
  insertStaticContent: (html, p, a) => { const n = new Node(3, html); p.insertBefore(n, a ?? null); return [n, n] }
}

/** 跟瀏覽器讀 HTML 一樣：相鄰的文字併成一個 */
const merge = (list) => list.flat().reduce((out, n) => { const last = out.at(-1); if (n.nodeType === 3 && last?.nodeType === 3) last.data += n.data; else out.push(n); return out }, [])
/**
 * 同一份規格做兩份：server 是伺服器給的節點，vnode 是 Vue 手上的。
 *   ['static', n] 建置後只剩數量的區塊｜['el', tag, attrs, ...kids]｜字串是文字｜['comp', kid] 元件｜['late', kid] 晚一點才載到的元件｜['frag', ...kids] 片段｜['none'] v-if 沒出現
 */
let count = 0
const server = (s) => {
  if (typeof s === 'string') return [new Node(3, s)]
  const [type, ...rest] = s
  if (type === 'static') return Array.from({ length: rest[0] }, (_, i) => el(['p', 'h2', 'ul', 'blockquote'][i % 4], {}, `區塊 ${(count += 1)}`))
  if (type === 'el') { const n = el(rest[0], rest[1], merge(rest.slice(2).map(server))); made.set(s, n); return [n] }
  if (type === 'comp' || type === 'late') return server(rest[0])
  if (type === 'frag') return [note('['), ...merge(rest.map(server)), note(']')]
  return [note('')]
}
const vnode = (V, s, gates) => {
  if (typeof s === 'string') return V.createTextVNode(s)
  const [type, ...rest] = s
  if (type === 'static') return V.createStaticVNode('', rest[0])
  if (type === 'el') { const kids = rest.slice(2); return V.h(rest[0], { ...rest[1], onClick: Object.assign(() => {}, { spec: s }) }, kids.length === 1 && typeof kids[0] === 'string' ? kids[0] : kids.map((k) => vnode(V, k, gates))) }
  if (type === 'comp') return V.h({ render: () => vnode(V, rest[0], gates) })
  if (type === 'late') return V.h(V.defineAsyncComponent(() => new Promise((ok) => gates.push(() => ok({ render: () => vnode(V, rest[0], gates) })))))
  if (type === 'frag') return V.h(V.Fragment, null, rest.map((k) => vnode(V, k, gates)))
  return V.createCommentVNode('')
}
const all = (n) => [n, ...n.childNodes.flatMap(all)]
/** 不認得的節點以外，剩下的內容；晚接手的元件裡 Vue 會留空字串節點，不算 */
const content = (root, foreign) => { const f = new Set(foreign.flatMap(all)); const walk = (n) => (f.has(n) ? '' : n.nodeType === 1 ? `<${n.tag} ${JSON.stringify(n.attrs)}>${n.childNodes.map(walk).join('')}</>` : n.nodeType === 8 ? `<!--${n.data}-->` : n.data); return root.childNodes.map(walk).join('') }

/** 接手一次。put 在接手前、late 在主要的接手了而晚載的元件還沒接手時呼叫，回插進去的節點 */
async function hydrate(V, spec, { put = () => [], late = () => [] } = {}) {
  const root = new Node(9), gates = [], errors = [], log = console.error
  made.clear(); bound.clear()
  for (const n of server(spec)) root.insertBefore(n, null)
  const want = content(root, []), foreign = put(root), home = () => foreign.map((n) => [n.parentNode, n.outerHTML])
  let was = home(); console.error = (m) => errors.push(String(m))
  try {
    V.createHydrationRenderer(ops).createApp({ render: () => vnode(V, spec, gates) }).mount(root, true)
    const more = late(root); foreign.push(...more); was = [...was, ...more.map((n) => [n.parentNode, n.outerHTML])]
    while (gates.length) { gates.shift()(); for (let i = 0; i < 8; i += 1) await null }
  } finally { console.error = log }
  return { root, errors, want, got: content(root, foreign), 
    // 只比是不是同一個父層、內容有沒有變。不用 deepEqual：節點互相參照，失敗時印不完
    kept: () => home().forEach(([p, html], i) => assert.ok(p === was[i][0] && html === was[i][1], `插進來的被刪掉、搬走或改掉了：${JSON.stringify(was[i][1])} 變成 ${JSON.stringify(html)}${p === was[i][0] ? '' : '，不在原來的地方'}`)),
    // 每一個可以按的東西，事件都要綁在伺服器給的那一個上面，不是綁到別人身上
    works: () => { assert.equal(bound.size, made.size); for (const [spec, n] of made) assert.ok(bound.get(spec) === n, `綁錯了：${JSON.stringify(spec).slice(0, 200)}`) } }
}
const AD = { 廣告: () => el('div', { class: 'google-auto-placed' }, el('ins', { class: 'adsbygoogle' }, el('iframe'))) }
const KINDS = {
  ...AD,
  包一層的廣告: () => el('div', {}, AD.廣告()),
  沒看過的東西: () => el('section', { class: 'xx' }, el('p', {}, '不認得')),
  光溜溜的標籤: () => el('aside'),
  空白: () => new Node(3, '\n  '),
  註解: () => note(' ad ')
}

const ARTICLE = ['el', 'div', { class: 'site' },
  ['late', ['el', 'header', { class: 'cs-hdr' }, 'Casper']],
  ['el', 'main', { id: 'main' }, ['comp', ['el', 'div', { class: 'page-post' },
    ['el', 'div', { class: 'prose' }, ['comp', ['el', 'div', {}, ['static', 9], ['late', ['el', 'div', { class: 'demo' }, ['el', 'button', {}, '按我']]], ['static', 3]]]],
    ['el', 'div', { class: 'post-foot' }, ['frag', ['el', 'a', { class: 'chip' }, 'css'], ['el', 'a', { class: 'chip' }, 'js']], ['none']]]]],
  ['late', ['frag', ['el', 'footer', { class: 'cs-ftr' }, '版權'], ['none']]]]
const find = (root, cls) => all(root).find((n) => n.nodeType === 1 && n.attrs.class === cls)
const putIn = (make, where) => (root) => where(root).map(([p, ref]) => { const n = make(); p.insertBefore(n, ref); return n })

test('沒有人插東西：改過的跟原本的 Vue 做出一樣的結果，也沒有不一致的警告', async () => {
  for (const V of [plain, patched]) { const r = await hydrate(V, ARTICLE); assert.equal(r.got, r.want); r.works(); assert.deepEqual(r.errors, []) }
})

test('原本的 Vue：文章裡插一個廣告，最後的區塊就不見（這就是要修的事，換版後不會了就能拿掉整段）', async () => {
  const spec = ['el', 'div', { class: 'prose' }, ['static', 5]], put = putIn(AD.廣告, (r) => [[r.firstChild, r.firstChild.childNodes[2]]])
  const old = await hydrate(plain, spec, { put }), now = await hydrate(patched, spec, { put })
  assert.notEqual(old.got, old.want)
  assert.equal(now.got, now.want); now.kept(); now.works(); assert.deepEqual(now.errors, [])
})

for (const [kind, make] of Object.entries(KINDS)) {
  test(`${kind}插在文章段落之間、最前面、最後面、本文外、頁首前，接手前或接手到一半都一樣：內容不少，插的留著`, async () => {
    const spots = (root) => { const body = find(root, 'prose').firstChild, s = body.childNodes; return [[body, s[0]], [body, s[4]], [body, s[9]], [body, null], [find(root, 'page-post'), find(root, 'post-foot')], [find(root, 'site'), find(root, 'cs-hdr')], [find(root, 'site'), null], [find(root, 'post-foot'), find(root, 'chip')], [find(root, 'demo'), null]] }
    for (let i = 0; i < 9; i += 1) for (const when of ['put', 'late']) {
      const r = await hydrate(patched, ARTICLE, { [when]: putIn(make, (root) => [spots(root)[i]]) })
      assert.equal(r.got, r.want, `${when} 第 ${i} 個位置`); r.kept(); r.works()
    }
    const every = await hydrate(patched, ARTICLE, { put: putIn(make, spots) })
    assert.equal(every.got, every.want); every.kept(); every.works()
  })
}

// Codex 2026-12-25 審出來的三種：沒有人插東西也會走錯
test('沒有人插東西：相鄰的文字併成一個、同樣的字後面又出現，不會跳過中間的按鈕', async () => {
  const spec = ['el', 'div', {}, 'A', 'B', ['el', 'button', {}, '按我'], 'A'], r = await hydrate(patched, spec)
  assert.equal(r.root.innerHTML, '<div>AB<button>按我</button>A</div>'); r.works(); assert.deepEqual(r.errors, [])
})

test('沒有人插東西：<Transition appear> 放在 <template> 裡的內容，不會綁到後面同標籤的元素', async () => {
  const root = new Node(9), inner = el('button', {}, '甲'), next = el('button', {}, '乙'), t = el('template')
  t.content = new Node(11); t.content.insertBefore(inner, null); root.insertBefore(el('div', {}, t, next), null)
  const on = (k) => ({ onClick: Object.assign(() => {}, { spec: k }) }); bound.clear()
  patched.createHydrationRenderer(ops).createApp({ render: () => patched.h('div', null, [patched.h('button', on('甲'), '甲'), patched.h('button', on('乙'), '乙')]) }).mount(root, true)
  assert.ok(bound.get('甲') === inner && bound.get('乙') === next); assert.equal(root.innerHTML, '<div><button>甲</button><button>乙</button></div>')
})

test('沒有人插東西：id 是數字 0、同樣的按鈕接連出現，都接到自己那一顆', async () => {
  const b = (props, t) => ['el', 'button', props, t]
  for (const list of [[b({ id: 0 }, '甲'), b({}, '乙')], [b({ id: 0, class: 'btn' }, '甲'), b({ class: 'btn' }, '乙')], [b({ class: 'btn' }, '甲'), b({ class: 'btn' }, '甲')], [b({ class: 'btn' }, ''), b({ class: 'btn' }, '甲')]]) {
    const r = await hydrate(patched, ['el', 'div', {}, ...list]); assert.equal(r.root.firstChild.childNodes.length, 2, r.root.innerHTML); r.works(); assert.deepEqual(r.errors, [])
  }
})

test('沒有人插東西：換行的空白、用 className 寫的類別，也都接到自己那一個', async () => {
  for (const list of [['\n', ['el', 'button', {}, '甲'], '\n'], ['\n  ', ['el', 'button', {}, '甲'], ' ', ['el', 'button', {}, '乙'], '\n  ', ['el', 'button', {}, '丙']]]) {
    const r = await hydrate(patched, ['el', 'div', {}, ...list]), plainly = await hydrate(plain, ['el', 'div', {}, ...list]); assert.equal(r.root.innerHTML, plainly.root.innerHTML); r.works(); assert.deepEqual(r.errors, [])
  }
  // 伺服器端把 className 寫成 class
  const root = new Node(9), first = el('button', { class: 'btn' }, '按'), second = el('button', {}, '按'), on = (k) => Object.assign(() => {}, { spec: k }); root.insertBefore(el('div', {}, first, second), null); bound.clear()
  patched.createHydrationRenderer(ops).createApp({ render: () => patched.h('div', null, [patched.h('button', { className: 'btn', onClick: on('a') }, '按'), patched.h('button', { onClick: on('b') }, '按')]) }).mount(root, true)
  assert.ok(bound.get('a') === first && bound.get('b') === second); assert.equal(root.firstChild.childNodes.length, 2)
})

test('廣告旁邊多一個空格：按鈕、後面接著片段的文字都不會重複，廣告也留著', async () => {
  const page = ['el', 'div', { class: 'day' }, '第 30 天', ['frag', ['el', 'b', {}, '階段']], ['el', 'button', { class: 'tab' }, '演算法測試']]
  for (const q of ['day', 'tab']) {
    const find = (n) => (n.attrs?.class === q ? n : n.childNodes.map(find).find(Boolean))
    const r = await hydrate(patched, page, { put: (root) => { const box = find(root), ad = el('ins', { class: 'adsbygoogle' }), space = new Node(3, ' '); box.insertBefore(space, box.childNodes[0]); box.insertBefore(ad, space); return [ad, space] } })
    assert.equal(r.got, r.want); r.kept(); r.works()
  }
})

test('固定區塊的內容本來就有註解或連續的空格：照它寫的數，不吃掉後面的；數不夠時卸載也不丟錯', async () => {
  const run = async (V, nodes, n) => {
    const root = new Node(9), button = el('button', {}, '按'); root.insertBefore(el('div', {}, ...nodes, button), null); bound.clear()
    const app = V.createHydrationRenderer(ops).createApp({ render: () => V.h('div', null, [V.createStaticVNode('<i>A</i><!--x--><b>B</b>', n), V.h('button', { onClick: Object.assign(() => {}, { spec: 'b' }) }, '按')]) }), log = console.error; console.error = () => {}
    try { app.mount(root, true); const html = root.innerHTML, same = bound.get('b') === button; app.unmount(); return [html, same, root.innerHTML] } finally { console.error = log }
  }
  const parts = () => [el('i', {}, 'A'), note('x'), el('b', {}, 'B')], wide = () => [el('i', {}, 'A'), new Node(3, '  '), el('b', {}, 'B')]
  assert.deepEqual(await run(patched, wide(), 3), ['<div><i>A</i>  <b>B</b><button>按</button></div>', true, '']); assert.deepEqual(await run(patched, wide(), 3), await run(plain, wide(), 3))
  assert.deepEqual(await run(patched, parts(), 3), ['<div><i>A</i><!--x--><b>B</b><button>按</button></div>', true, '']); assert.deepEqual(await run(patched, parts(), 3), await run(plain, parts(), 3))
  // 內容是空的、區塊又比記的少（被別的程式拿走）
  const root = new Node(9); root.insertBefore(el('div', {}, el('p', {}, '一'), el('p', {}, '二')), null); const gone = patched.ref(false)
  const app = patched.createHydrationRenderer(ops).createApp({ render: () => patched.h('div', null, [gone.value ? patched.createCommentVNode('') : patched.createStaticVNode('', 5)]) }); app.mount(root, true)
  gone.value = true; await patched.nextTick(); assert.equal(root.innerHTML, '<div><!----></div>'); app.unmount()
})

test('隨機的頁面、隨機插：內容不少、插的都留著', async () => {
  let seed = Number(process.env.SEED ?? 20261225); const rand = (n) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n }
  const kid = (d) => {
    const k = rand(d > 3 ? 4 : 8), deeper = () => Array.from({ length: 1 + rand(4) }, () => kid(d + 1))
    if (k === 0) return ['static', 2 + rand(6)]
    if (k === 1) return ['el', ['p', 'h2', 'a'][rand(3)], { class: ['chip', 'title', 'card'][rand(3)] }, `字 ${rand(1000)}`]
    if (k === 2) return rand(2) ? ['none'] : ['A', 'B', ' ', '甲乙'][rand(4)]
    if (k === 3) return ['el', 'span', {}, `字 ${rand(1000)}`]
    if (k === 4) return ['frag', ...deeper()]
    if (k === 5) return ['comp', ['el', 'div', { class: `c${rand(3)}` }, ...deeper()]]
    if (k === 6) return ['late', ['el', 'div', { class: `late-${(count += 1)}` }, ...deeper()]] // 這個站晚載的元件外框類別各不相同
    return ['el', ['div', 'section', 'ul'][rand(3)], rand(2) ? { class: `e${rand(3)}` } : {}, ...deeper()]
  }
  const names = Object.keys(KINDS)
  for (let i = 0; i < Number(process.env.ROUNDS ?? 400); i += 1) {
    const spec = ['el', 'div', { class: 'site' }, ...Array.from({ length: 4 }, () => kid(0))]
    const some = (root) => Array.from({ length: 1 + rand(5) }, () => { const boxes = all(root.firstChild).filter((n) => n.nodeType === 1 && !n.foreign && n.childNodes.length), p = boxes[rand(boxes.length)], n = KINDS[names[rand(names.length)]](); for (const x of all(n)) x.foreign = true; p.insertBefore(n, p.childNodes[rand(p.childNodes.length + 1)] ?? null); return n })
    const r = await hydrate(patched, spec, rand(2) ? { put: some } : { late: some })
    assert.equal(r.got, r.want, `第 ${i} 個：${JSON.stringify(spec)}`); r.kept(); r.works()
  }
})
