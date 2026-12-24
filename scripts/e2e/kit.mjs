// 操作測試的瀏覽器（npm run check:e2e，跑的程式是 scripts/e2e.mjs）。每個站都是同一份，站的差別寫在 site.mjs。只用 Node 內建模組。
//   - Chrome：系統裝的那個，無頭、靜音、暫存設定檔，走 DevTools Protocol。一次測試只開一個，每一項是自己的無痕視窗，所以能同時跑。
//   - Safari 核心：Playwright 的 WebKit，讀這台電腦既有的快取，不下載瀏覽器。要先裝好對得上的 playwright-core（下面的 loadWebkit）。
//   - 網址就是正式網址：這個站的檔案由 dist 回應，其他網域照 site.mjs 給假的，沒寫到的一律擋掉，所以不會碰到線上，也不會送 GA。
//   - 整台電腦同時最多 4 個無頭瀏覽器（站長的電腦還有別的事在跑），滿了自己排隊。跟體驗巡檢的 kit.mjs 用同一個名額資料夾。
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { connect } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 要測的 dist：E2E_DIST 可以換成別的版本 */
const root = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
export const DIST = resolve(process.env.E2E_DIST ?? root(existsSync(root('source/.vitepress')) ? 'source/.vitepress/dist' : 'dist'))      // 部落格的產物在 source/.vitepress/dist
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** 測試寫的 on：phone、desktop 是 Chrome；safari、safari-desktop 是 Safari 核心 */
export const DEVICES = {
  phone: { engine: 'chrome', width: 390, height: 844, scale: 2, mobile: true },
  desktop: { engine: 'chrome', width: 1280, height: 800, scale: 1, mobile: false },
  safari: { engine: 'safari', width: 390, height: 844, scale: 2, mobile: true },
  'safari-desktop': { engine: 'safari', width: 1280, height: 800, scale: 1, mobile: false },
}
/** 好幾個 session 同時補測試時，共用一個已經開好的瀏覽器（各自的無痕視窗），就不用每次排名額。平常不用設 */
const SHARED = { chrome: process.env.E2E_CHROME_WS, safari: process.env.E2E_SAFARI_WS }
const CHROMES = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
/** 流量與廣告：線上模式也擋 */
export const TRACK = /googletagmanager|google-analytics|analytics\.google|googlesyndication|doubleclick|googleadservices|adtrafficquality|fundingchoices|facebook\.(net|com)|cloudflareinsights|cdn-cgi\/rum/
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.zip': 'application/zip', '.pdf': 'application/pdf', '.mp3': 'audio/mpeg', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' }
/** 全站工具清單（shared/data/tools.json）裡寫到的每一個網址：別的站的首頁、卡片圖 */
const LISTED = new Set(['src/shared/data/tools.json', 'source/.vitepress/theme/shared/data/tools.json'].map(root).filter(existsSync).flatMap((f) => readFileSync(f, 'utf8').match(/https:\/\/[^"\s]+/g) ?? []))
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

// ── 回應請求 ──
const names = new Map()
/** 有這個檔，而且大小寫一模一樣：Mac 的磁碟不分大小寫，正式站會分，網址寫錯大小寫在這裡也要是 404 */
function isFile(f) {
  if (!existsSync(f) || !statSync(f).isFile()) return false
  if (!names.has(f)) { const base = resolve(f, '..'); names.set(f, realpathSync.native(f).normalize('NFC') === join(realpathSync(base) === base ? base : realpathSync.native(base), f.slice(base.length + 1)).normalize('NFC')) }
  return names.get(f)
}
/** 照 Cloudflare 靜態資產的規則：少尾斜線就轉、找不到回最近一層的 404.html */
export function fromDist(dist, url) {
  const path = decodeURIComponent(new URL(url).pathname), abs = join(dist, path)
  if (!(abs + sep).startsWith(dist + sep)) return { status: 400, headers: {}, body: '' }
  if (!path.endsWith('/') && !isFile(abs) && isFile(join(abs, 'index.html'))) return { status: 307, headers: { location: `${path}/` }, body: '' }
  let file = [abs, join(abs, 'index.html')].find(isFile), status = 200
  if (!file) {
    status = 404
    const parts = path.split('/').filter(Boolean)
    for (let i = parts.length; i >= 0 && !file; i -= 1) { const f = join(dist, ...parts.slice(0, i), '404.html'); if (isFile(f)) file = f }
  }
  return { status, headers: { 'content-type': file ? TYPES[extname(file)] ?? 'application/octet-stream' : 'text/plain' }, body: file ? readFileSync(file) : 'not found' }
}
/** 給假檔用：照 Range 回 206（影音一定要，不然 Safari 核心不播） */
export function ranged(body, headers, type) {
  const m = /bytes=(\d+)-(\d*)/.exec(headers.range ?? ''), base = { 'content-type': type, 'accept-ranges': 'bytes', 'access-control-allow-origin': '*' }
  if (!m) return { status: 200, headers: { ...base, 'content-length': String(body.length) }, body }
  const from = Number(m[1]), to = m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1
  if (from >= body.length) return { status: 416, headers: { ...base, 'content-range': `bytes */${body.length}` }, body: '' }
  return { status: 206, headers: { ...base, 'content-range': `bytes ${from}-${to}/${body.length}`, 'content-length': String(to - from + 1) }, body: body.subarray(from, to + 1) }
}
/** 一段真的能播的無聲 mp3（MPEG-1 Layer III、32 kbps、32 kHz、單聲道，一格 144 位元組、36 毫秒），前面放 ID3 */
export function silentMp3(seconds) {
  const frame = Buffer.alloc(144); frame.set([0xff, 0xfb, 0x18, 0xc0])
  return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]), ...Array(Math.ceil(seconds / 0.036)).fill(frame)])
}

// ── 名額 ──
const SLOTS = join(tmpdir(), 'ux-patrol-slots'), MAX = 4
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
/** 占一個名額；limit 是最多等幾毫秒，超過就丟錯 */
export async function slot(limit = Infinity) {
  const since = Date.now()
  mkdirSync(SLOTS, { recursive: true })
  for (let told = false; ; await sleep(500)) {
    // 先看時間再搶：過了期限才空出來的名額也不拿
    if (Date.now() - since > limit) throw new Error(`等了 ${Math.round(limit / 1000)} 秒，這台電腦的 ${MAX} 個名額都沒有空出來`)
    for (let i = 1; i <= MAX; i += 1) {
      const f = join(SLOTS, String(i))
      const who = () => { try { return Number(readFileSync(f, 'utf8')) } catch { return 0 } }
      try {
        writeFileSync(f, String(process.pid), { flag: 'wx' })
        // 別人清掉過期的名額時可能剛好清到我的：等一下再看，還是我的才算數
        await sleep(60); if (who() === process.pid) return () => { if (who() === process.pid) rmSync(f, { force: true }) }
      } catch (e) { if (e.code !== 'EEXIST') throw e }
      const pid = who(); if (pid && pid !== process.pid && !alive(pid) && who() === pid) rmSync(f, { force: true })
      // 建好檔、還沒寫進編號就被中斷的，10 秒後收回來
      try { if (!pid && Date.now() - statSync(f).mtimeMs > 10000) rmSync(f, { force: true }) } catch { /* 剛好被別人收走 */ }
    }
    if (!told) { console.log(`這台電腦已經有 ${MAX} 個無頭瀏覽器在跑，排隊中`); told = true }
  }
}

// ── 每一頁載入前先放進去的 ──
// 剪貼簿：Chrome 真的寫（無頭的剪貼簿跟系統分開，2026-12-24 實測），寫成功才記下來；Safari 核心用的是系統那一份，所以只記不寫，
//   5 秒內沒有真的點過或按過鍵就寫，照樣拒絕（量東西的程式會被 WebKit 當成使用者操作，不能看 userActivation）。影音：記住播過的元素。列印：只數次數
const BOOT = (quiet) => `(() => {
  const w = window, c = w.__e2e = { clip: [], prints: 0, media: new Set(), touched: -1e9 }
  for (const k of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(k, (e) => { if (e.isTrusted) c.touched = performance.now() }, true)
  const cb = navigator.clipboard, real = cb && { writeText: cb.writeText.bind(cb), write: cb.write.bind(cb) }
  const ask = (k, v) => ${quiet ? "(performance.now() - c.touched < 5000 ? Promise.resolve() : Promise.reject(new DOMException('沒有使用者操作', 'NotAllowedError')))" : 'real[k](v)'}
  const own = { writeText: (t) => ask('writeText', t).then(() => { c.clip.push(String(t)) }), write: (items) => ask('write', items).then(async () => { for (const i of items) for (const t of i.types) { const b = await i.getType(t); c.clip.push(t.startsWith('text/') ? await b.text() : t + ' ' + b.size) } }) }
  if (cb) for (const k of Object.keys(own)) Object.defineProperty(cb, k, { configurable: true, value: own[k] })
  // 備用複製（execCommand）與自己選字複製：第一個聽到，當下就讀選取的字（暫時輸入框馬上會被拿掉）。頁面用 setData 改的，要 preventDefault 才算數（瀏覽器的規矩）；擋掉又沒改就是沒複製到
  addEventListener('copy', (e) => {
    if (!e.isTrusted) return      // 頁面自己造的假事件，瀏覽器不會真的複製
    const f = document.activeElement, own = f && typeof f.selectionStart === 'number' ? f.value.slice(f.selectionStart, f.selectionEnd) : '', d = e.clipboardData, set = d?.setData.bind(d); const picked = own || String(getSelection()); let wrote = null
    if (d) d.setData = (type, x) => { if (['text', 'text/plain'].includes(String(type).toLowerCase())) wrote = String(x); ${quiet ? '' : 'set(type, x)'} }
    ${quiet ? `// Safari 核心：先擋掉，什麼都不寫進這台電腦的剪貼簿；頁面自己有沒有擋另外記
    let held = false; e.preventDefault(); e.preventDefault = () => { held = true }; Object.defineProperty(e, 'defaultPrevented', { get: () => held })` : ''}
    setTimeout(() => { const got = e.defaultPrevented ? wrote : picked; if (got !== null) c.clip.push(got) })
  }, true)
  // 上一頁可能把舊頁原封不動叫回來，p.nav 的記號要清掉，不然以為沒有換頁
  addEventListener('pageshow', (e) => { if (e.persisted) window.__old = false })
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function () { ${quiet ? 'this.volume = 0; ' : ''}c.media.add(this); return play.apply(this, arguments) }
  ${quiet ? "const conn = w.AudioNode && AudioNode.prototype.connect; if (conn) AudioNode.prototype.connect = function (to, ...r) { if (to instanceof AudioDestinationNode) { const x = this.context; if (!x.__mute) { x.__mute = x.createGain(); x.__mute.gain.value = 0; conn.call(x.__mute, x.destination) } conn.call(this, x.__mute, ...r); return to } return conn.call(this, to, ...r) }" : ''}
  w.print = () => { c.prints += 1 }
  ${quiet ? `// 站內的 <a download>：交給 kit 存（見 openSafari 的 __e2eSave）。最後才聽，頁面自己擋掉的不算
  const save = (e) => {
    const a = e.currentTarget === w ? e.target?.closest?.('a[download][href]') : e.currentTarget; if (!a || e.defaultPrevented || !w.__e2eSave) return
    const u = new URL(a.href, location.href); if (!/^https?:$/.test(u.protocol) || u.origin !== location.origin) return
    e.preventDefault(); w.__e2eSave(u.href, a.getAttribute('download'))
  }, click = HTMLElement.prototype.click
  addEventListener('click', save)
  HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download') && !this.isConnected) this.addEventListener('click', save, { once: true }); return click.call(this) }` : ''}
})()`
/** 看不看得到：有大小，自己和外層都沒有藏起來、沒有全透明 */
const SEEN = `((e) => { const r = e?.getBoundingClientRect(); return !!r && r.width > 0 && r.height > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) })`
/** 畫面上看得到的字：innerText 會把全透明的也算進去。裡面有全透明的，就一段一段收，跳過那些 */
const TEXT = `((e) => {
  const clear = [...e.querySelectorAll('*')].filter((x) => getComputedStyle(x).opacity === '0'); if (!clear.length) return e.innerText || ''
  const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), range = document.createRange(), block = (x) => { while (x !== e && /^(inline|contents)/.test(getComputedStyle(x).display)) x = x.parentElement; return x }; let t = '', last = null
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.nodeType === 3 ? n.parentElement : n; if (clear.some((x) => x.contains(p)) || getComputedStyle(p).visibility !== 'visible') continue
    if (n.nodeType !== 3) { if (n.tagName === 'BR' && n.checkVisibility()) t += '\\n'; continue }
    range.selectNodeContents(n); if (!range.getClientRects().length) continue      // 沒有畫出來的不算
    const b = block(p); if (last && b !== last) t += '\\n'; t += n.data.replace(/\\s+/g, ' '); last = b
  }
  return t
})`
/** 找元素：CSS 選擇器；text=按鈕上的字（要完全相同）；text*=按鈕上有這幾個字。看得見的優先 */
const FIND = `((q) => {
  const vis = ${SEEN}, text = ${TEXT}
  if (!/^text\\*?=/.test(q)) { const all = [...document.querySelectorAll(q)]; return all.find(vis) || all[0] || null }
  const part = q[4] === '*', t = q.slice(part ? 6 : 5).trim(), name = (e) => (e.getAttribute('aria-label') || text(e) || e.value || '').replace(/\\s+/g, ' ').trim()
  const all = [...document.querySelectorAll('button,a,[role=button],[role=tab],[role=option],[role=menuitem],[role=radio],label,summary,input[type=submit],input[type=button]')].filter(vis)
  return all.find((e) => name(e) === t || text(e).trim() === t) || (part && all.find((e) => name(e).includes(t) || text(e).includes(t))) || null
})`
const KEYS = { Enter: ['Enter', 13, '\r'], ' ': ['Space', 32, ' '], Tab: ['Tab', 9], Escape: ['Escape', 27], Backspace: ['Backspace', 8], Delete: ['Delete', 46], Home: ['Home', 36], End: ['End', 35], PageUp: ['PageUp', 33], PageDown: ['PageDown', 34], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40] }
for (const [code, vk, plain, shifted] of [['Period', 190, '.', '>'], ['Comma', 188, ',', '<'], ['Slash', 191, '/', '?'], ['Semicolon', 186, ';', ':'], ['Quote', 222, "'", '"'], ['BracketLeft', 219, '[', '{'], ['BracketRight', 221, ']', '}'], ['Backslash', 220, '\\', '|'], ['Minus', 189, '-', '_'], ['Equal', 187, '=', '+'], ['Backquote', 192, '`', '~'], ...[...'!@#$%^&*()'].map((x, i) => [`Digit${(i + 1) % 10}`, 48 + ((i + 1) % 10), null, x])]) for (const k of [plain, shifted]) if (k) KEYS[k] = [code, vk, k]

// ── Chrome ──
/** 除了攔下來由測試回的，一律連不出去：新分頁和別的網域的框不經過攔截，會真的連線、送統計。測正式站時只擋流量與廣告 */
const OFFLINE = 'MAP * ~NOTFOUND', NO_TRACK = ['*.google-analytics.com', '*.analytics.google.com', '*.googletagmanager.com', '*.googlesyndication.com', '*.doubleclick.net', '*.googleadservices.com', '*.adtrafficquality.google', 'fundingchoicesmessages.google.com', '*.facebook.net', '*.facebook.com', '*.cloudflareinsights.com'].flatMap((x) => [x, x.replace(/^\*\./, '')]).map((x) => `MAP ${x} ~NOTFOUND`).join(', ')
export async function startChrome(live = false) {
  const bin = process.env.CHROME_PATH ?? CHROMES.find((p) => existsSync(p))
  if (!bin) throw new Error('找不到 Chrome：設定 CHROME_PATH')
  const profile = mkdtempSync(join(tmpdir(), 'cs-e2e-'))
  const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-pipe', `--host-resolver-rules=${live ? NO_TRACK : OFFLINE}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=document-user-activation-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] })      // 後兩條是 remote-debugging-pipe：測試被強制停掉時管線斷了，Chrome 自己結束
  for (const x of [proc.stdio[3], proc.stdio[4]]) x.on('error', () => {})
  const kill = () => { proc.kill('SIGKILL'); try { rmSync(profile, { recursive: true, force: true }) } catch { /* 留給系統清 */ } }
  process.once('exit', kill)
  const url = await new Promise((ok, no) => { let b = ''; proc.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) ok(m[1]) }); proc.once('exit', () => no(new Error(`Chrome 開不起來：${b.slice(-300)}`))); setTimeout(() => no(new Error('Chrome 30 秒還沒開好')), 30000).unref() }).catch((e) => { kill(); throw e })
  return { url, async stop() {
    const gone = new Promise((r) => { proc.once('exit', r) }); proc.kill()
    await Promise.race([gone, sleep(4000)]); kill(); process.off('exit', kill)
  } }
}
async function openChrome(shared, live) {
  const { url, stop } = shared ? { url: shared, stop: async () => {} } : await startChrome(live)
  const ws = new WebSocket(url), wait = new Map(), subs = new Set(); let id = 0
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('連不上 Chrome')) })
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (!d.id) { for (const f of subs) f(d); return }
    const w = wait.get(d.id); if (!w) return
    wait.delete(d.id); clearTimeout(w.t); d.error ? w.no(new Error(`${w.m}：${d.error.message}`)) : w.ok(d.result)
  }
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    const n = ++id; wait.set(n, { ok, no, m: method, t: setTimeout(() => { wait.delete(n); no(new Error(`${method} 30 秒沒回應`)) }, 30000) })
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }))
  })
  // 參數要剛好是斷網那一條，而且只有一條（後面的會蓋掉前面的）
  const flags = shared ? (await send('SystemInfo.getInfo')).commandLine : ''
  if (shared && !(flags.split('--host-resolver-rules').length === 2 && !flags.includes('EXCLUDE') && /--host-resolver-rules="?MAP \* ~NOTFOUND"?(\s|$)/.test(flags))) { ws.close(); throw new Error('共用的 Chrome 沒有斷網（--host-resolver-rules），新分頁會連到真的網站') }
  async function newPage(d, { respond, log, asks, begun, dir, reducedMotion }) {
    const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true })
    await send('Browser.setDownloadBehavior', { behavior: 'allowAndName', browserContextId, downloadPath: dir, eventsEnabled: true })
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, width: Math.max(d.width, 500), height: d.height + 90 })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const s = (m, p) => send(m, p, sessionId), frames = new Set([targetId]), files = new Map(), loaded = new Set(); let wake = () => {}, loader = ''
    const on = (e) => {
      const p = e.params
      if (e.method === 'Browser.downloadWillBegin' && frames.has(p.frameId)) { const x = { name: p.suggestedFilename, file: join(dir, p.guid), state: '' }; files.set(p.guid, x); begun.push(x) }
      if (e.method === 'Browser.downloadProgress' && files.has(p.guid) && p.state !== 'inProgress') files.get(p.guid).state = p.state
      if (e.sessionId !== sessionId) return
      if (e.method === 'Page.lifecycleEvent') { if (p.name === 'load' && p.frameId === targetId) { loaded.add(p.loaderId); wake() } }
      else if (e.method === 'Page.frameAttached') frames.add(p.frameId)
      else if (e.method === 'Page.frameNavigated') { if (p.frame.id === targetId) loader = p.frame.loaderId }
      else if (e.method === 'Fetch.requestPaused') answer(p)
      else if (e.method === 'Runtime.consoleAPICalled') log({ level: p.type, text: p.args.map((a) => a.value ?? a.description ?? '').join(' '), url: p.stackTrace?.callFrames?.[0]?.url ?? '' })
      else if (e.method === 'Runtime.exceptionThrown') log({ level: 'error', text: p.exceptionDetails.exception?.description ?? p.exceptionDetails.text, url: p.exceptionDetails.url ?? '' })
      else if (e.method === 'Log.entryAdded') log({ level: p.entry.level, text: p.entry.text, url: p.entry.url ?? '' })
      else if (e.method === 'Page.javascriptDialogOpening') s('Page.handleJavaScriptDialog', { accept: asks(p.message) }).catch(() => {})
    }
    async function answer({ requestId, request, resourceType }) {
      const headers = Object.fromEntries(Object.entries(request.headers).map(([k, v]) => [k.toLowerCase(), v]))
      const r = await respond({ url: request.url, method: request.method, headers, type: resourceType.toLowerCase() })
      if (r === 'hang') return
      if (r === 'continue') { await s('Fetch.continueRequest', { requestId }).catch(() => {}); return }
      if (r === 'fail' || r === 'block') { await s('Fetch.failRequest', { requestId, errorReason: r === 'fail' ? 'InternetDisconnected' : 'BlockedByClient' }).catch(() => {}); return }
      await s('Fetch.fulfillRequest', { requestId, responseCode: r.status, responseHeaders: Object.entries(r.headers ?? {}).map(([name, value]) => ({ name, value: String(value) })), body: Buffer.from(r.body ?? '').toString('base64') }).catch(() => {})
    }
    subs.add(on)
    await Promise.all(['Runtime', 'Page', 'Log', 'DOM'].map((m) => s(`${m}.enable`)))
    await s('Page.setLifecycleEventsEnabled', { enabled: true })
    await s('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
    await s('Page.addScriptToEvaluateOnNewDocument', { source: BOOT(false) })
    await s('Emulation.setFocusEmulationEnabled', { enabled: true })
    await s('Emulation.setDeviceMetricsOverride', { width: d.width, height: d.height, deviceScaleFactor: d.scale, mobile: d.mobile, screenWidth: d.width, screenHeight: d.height })
    if (d.mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    if (reducedMotion) await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    /** 等某一份文件載完：認 loaderId，不會認到上一頁的 */
    const until = (done) => new Promise((ok, no) => { const t = setTimeout(() => { wake = () => {}; no(new Error('20 秒還沒載完')) }, 20000); wake = () => { if (done()) { clearTimeout(t); wake = () => {}; ok() } }; wake() })
    return {
      send: s,
      async evaluate(expression) {
        const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
        return r.result.value
      },
      async navigate(url) {
        const r = await s('Page.navigate', { url }); if (r.errorText) throw new Error(`${r.errorText} ${url}`)
        if (r.loaderId) await until(() => loaded.has(r.loaderId))      // 沒有 loaderId 就是同一頁換 #，不會重新載入
      },
      async reload() { const old = loader; await s('Page.reload'); await until(() => loader !== old && loaded.has(loader)) },
      mouse: (type, x, y) => s('Input.dispatchMouseEvent', { type: `mouse${type}`, x, y, button: type === 'Moved' ? 'none' : 'left', buttons: type === 'Pressed' ? 1 : 0, clickCount: type === 'Moved' ? 0 : 1 }),
      async tap(x, y) { await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) },
      async key(key, { shift, ctrl, meta, alt } = {}) {
        if (!KEYS[key] && [...key].length > 1) throw new Error(`不認得的按鍵 ${key}`)
        const [code, vk, text] = KEYS[key] ?? (/^[0-9a-z]$/i.test(key) ? null : ['', 0, key]) ?? [/^[0-9]$/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`, key.toUpperCase().charCodeAt(0), key]
        const modifiers = (alt ? 1 : 0) | (ctrl ? 2 : 0) | (meta ? 4 : 0) | (shift ? 8 : 0), t = modifiers & 7 ? undefined : text, k = { key, code, windowsVirtualKeyCode: vk, modifiers }
        await s('Input.dispatchKeyEvent', { type: t ? 'keyDown' : 'rawKeyDown', ...k, ...(t ? { text: t } : {}) }); await s('Input.dispatchKeyEvent', { type: 'keyUp', ...k })
      },
      type: (text) => s('Input.insertText', { text }),
      async setFiles(q, list) { const { root } = await s('DOM.getDocument'); const { nodeId } = await s('DOM.querySelector', { nodeId: root.nodeId, selector: q }); if (!nodeId) throw new Error(`找不到 ${q}`); await s('DOM.setFileInputFiles', { nodeId, files: list }) },
      shot: async () => Buffer.from((await s('Page.captureScreenshot', { format: 'jpeg', quality: 70 })).data, 'base64'),
      pdf: async (o = {}) => Buffer.from((await s('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, ...o })).data, 'base64'),
      async close() { subs.delete(on); await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}) },
    }
  }
  return {
    newPage,
    async close() { ws.close(); await stop() },
  }
}

// ── Safari 核心 ──
const PW = join(homedir(), '.cache/casper-e2e')
/** 回 { webkit } 或 { why }。快取裡是哪一版 WebKit，就要用認得那一版的 playwright-core（版本不同指令會對不上） */
export function loadWebkit() {
  const cache = join(homedir(), 'Library/Caches/ms-playwright'), have = existsSync(cache) ? readdirSync(cache).filter((x) => /^webkit-\d+$/.test(x)) : []
  if (!have.length) return { why: `這台電腦沒有 Playwright 的 WebKit（${cache}）` }
  const dir = join(PW, 'node_modules/playwright-core')
  if (!existsSync(dir)) return { why: `沒有 playwright-core：npm i --prefix ${PW} --ignore-scripts playwright-core@1.60.0（只裝程式，不下載瀏覽器；1.60.0 對 webkit-2287）` }
  const want = JSON.parse(readFileSync(join(dir, 'browsers.json'), 'utf8')).browsers.find((b) => b.name === 'webkit').revision
  if (!have.includes(`webkit-${want}`)) return { why: `playwright-core 要 webkit-${want}，快取裡是 ${have.join('、')}：換一個對得上的 playwright-core，不要重裝瀏覽器（別的測試也在用）` }
  return { webkit: createRequire(import.meta.url)(dir).webkit }
}
/** 只轉送 https 連線的小代理，流量與廣告的網域不通 */
async function trackGate() {
  const srv = createServer((q, r) => { r.statusCode = 403; r.end() }), open = new Set()
  srv.on('connect', (q, a) => {
    const [host, port] = q.url.split(':'); if (TRACK.test(host)) { a.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return }
    const c = connect(Number(port), host, () => { a.write('HTTP/1.1 200 OK\r\n\r\n'); a.pipe(c); c.pipe(a) }); for (const x of [a, c]) { open.add(x); x.on('error', () => { a.destroy(); c.destroy() }).on('close', () => { open.delete(x); if (!x.readableEnded) { a.destroy(); c.destroy() } }) }      // 正常結束由 pipe 送完剩下的
  })
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok))
  return { url: `http://127.0.0.1:${srv.address().port}`, close() { for (const x of open) x.destroy(); srv.close() } }
}
async function openSafari(shared, live) {
  const { webkit, why } = loadWebkit()
  if (!webkit) throw new Error(why)
  // 開空白分頁，這時網站都還沒載入。這版 WebKit 幾百次會有一次沒有回應（2026-12-24 查過，原因不明），標成 stuck，由執行器換一個瀏覽器
  const within20 = (x) => { let t; return Promise.race([x, new Promise((_, no) => { t = setTimeout(() => no(Object.assign(new Error('瀏覽器開空白分頁，20 秒沒有回應'), { stuck: true })), 20000) })]).finally(() => clearTimeout(t)) }
  // 自己開的用 launchServer，才拿得到程序：關不掉時強制結束，名額才能交給下一個
  const srv = shared ? null : await webkit.launchServer({ timeout: 30000 }), b = await webkit.connect(shared || srv.wsEndpoint()).catch(async (e) => { await srv?.kill(); throw e })
  // 攔不到的（下載、轉址的第二跳）在瀏覽器這一層擋：測 dist 時代理指到不通的地方，測正式站時經過一個只擋流量與廣告的代理
  const gate = live ? await trackGate() : null, proxy = { server: gate ? gate.url : 'http://127.0.0.1:9' }
  async function newPage(d, { respond, log, asks, begun, dir, reducedMotion, live }) {
    // 兩步合用同一個 20 秒
    const { c, p } = await within20((async () => { const c = await b.newContext({ proxy, viewport: { width: d.width, height: d.height }, deviceScaleFactor: d.scale, hasTouch: d.mobile, isMobile: d.mobile, reducedMotion: reducedMotion ? 'reduce' : 'no-preference', serviceWorkers: 'block',
      ...(d.mobile ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1' } : {}) }); return { c, p: await c.newPage() } })())
    const given = new Set()      // 攔下來回過的網址
    p.on('console', (m) => log({ level: m.type(), text: m.text(), url: m.location().url })); p.on('pageerror', (e) => log({ level: 'error', text: e.stack ?? e.message, url: '' }))
    p.on('dialog', (x) => { (asks(x.message()) ? x.accept() : x.dismiss()).catch(() => {}) })
    // 這版 WebKit 的 <a download> 不經過 c.route，會真的連到正式站拿檔（2026-12-24 實測）。所以測 dist 時由這裡用同一份回應存檔，漏掉的當成錯
    if (!live) await c.exposeBinding('__e2eSave', async (_, url, name) => {
      const r = { name: name || decodeURIComponent(new URL(url).pathname.split('/').pop()), file: '', state: '' }, to = join(dir, `safari-${begun.push(r)}`)
      let a = null; for (let at = url, n = 0; n < 5; n += 1) { a = await respond({ url: at, method: 'GET', headers: {}, type: 'document' }); if (!(a.status >= 300 && a.status < 400)) break; at = new URL(a.headers.location, at).href }
      if (a === 'hang') return
      if (a.status !== 200) { r.state = 'canceled'; return }
      writeFileSync(to, Buffer.from(a.body ?? '')); r.file = to; r.state = 'completed'
    })
    p.on('download', async (x) => { if (!live && /^https?:/.test(x.url()) && !given.has(x.url())) log({ level: 'error', text: `kit：Safari 核心的下載沒有經過攔截，連到網路上了：${x.url()}`, url: '' }); const r = { name: x.suggestedFilename(), file: '', state: '' }; const to = join(dir, `safari-${begun.push(r)}`); r.state = await x.saveAs(to).then(() => { r.file = to; return 'completed' }, () => 'canceled') })
    // WebSocket 不走代理也不走 c.route（2026-12-24 實測），另外擋；測正式站時只擋流量與廣告
    await c.routeWebSocket((u) => !live || TRACK.test(u.href), (x) => { if (!live) log({ level: 'error', text: `頁面開了 WebSocket ${x.url()}：測試裡一律不通`, url: '' }); x.close() })
    await c.route('**/*', async (route) => {
      const q = route.request(); let r = await respond({ url: q.url(), method: q.method(), headers: q.headers(), type: q.resourceType() })
      if (r === 'hang') return
      // Playwright 的 WebKit 不能回轉址：網頁用一小段程式轉過去，其他檔直接給轉過去的那一份
      if (r.status >= 300 && r.status < 400) {
        const to = new URL(r.headers.location, q.url()).href
        r = q.resourceType() === 'document' ? { status: 200, headers: { 'content-type': 'text/html' }, body: `<script>location.replace(${JSON.stringify(to)})</script>` } : await respond({ url: to, method: q.method(), headers: q.headers(), type: q.resourceType() })
      }
      if (r === 'continue') await route.continue().catch(() => {})
      else if (r === 'fail' || r === 'block') await route.abort(r === 'fail' ? 'internetdisconnected' : 'blockedbyclient').catch(() => {})
      else given.add(q.url()), await route.fulfill({ status: r.status, headers: Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k, String(v)])), body: Buffer.from(r.body ?? '') }).catch((e) => { if (!p.isClosed() && !/Protocol error|closed|already handled/i.test(e.message)) log({ level: 'error', text: `kit：這個請求回不了 ${q.url()}：${e.message.split('\n')[0]}`, url: '' }) })
    })
    await c.addInitScript(BOOT(true))
    return {
      evaluate: (x) => p.evaluate(x), navigate: (url) => p.goto(url, { waitUntil: 'load', timeout: 20000 }), reload: () => p.reload({ waitUntil: 'load', timeout: 20000 }),
      mouse: (type, x, y) => (type === 'Moved' ? p.mouse.move(x, y) : type === 'Pressed' ? p.mouse.down() : p.mouse.up()),
      tap: (x, y) => p.touchscreen.tap(x, y),
      key: (k, { shift, ctrl, meta, alt } = {}) => p.keyboard.press([shift && 'Shift', ctrl && 'Control', meta && 'Meta', alt && 'Alt', k === ' ' ? 'Space' : k].filter(Boolean).join('+')),
      type: (text) => p.keyboard.insertText(text), setFiles: (q, list) => p.setInputFiles(q, list),
      shot: () => p.screenshot({ type: 'jpeg', quality: 70 }), close: () => c.close(),
    }
  }
  return { newPage, async close() { await Promise.race([b.close().catch(() => {}), sleep(8000)]); await srv?.kill(); gate?.close() } }
}

/** 開一個瀏覽器（先排名額）。site 是 site.mjs 匯出的設定，live 是直接測正式站，fresh 是一定要新開、不接共用的，held 是手上已經有的名額（換瀏覽器時接著用，不放掉再搶） */
export async function openBrowser(engine, { dist, site, live = false, fresh = false, held }) {
  const shared = fresh || (live && engine === 'chrome') ? '' : SHARED[engine], free = held ?? (shared ? undefined : await slot(fresh ? 180000 : Infinity)), b = await (engine === 'chrome' ? openChrome(shared, live) : openSafari(shared, live)).catch((e) => { free?.(); throw e })
  // 別的站的假頁不用等 Vue；這個站的頁一定要接手了才算好
  const READY = `(document.documentElement.hasAttribute('data-e2e-other') || (${site.ready ?? "!!document.getElementById('app')?.__vue_app__"}))`

  async function open(device, { reducedMotion = false } = {}) {
    const d = DEVICES[device], dir = mkdtempSync(join(tmpdir(), 'cs-e2e-dl-')), logs = [], begun = [], status = new Map(), broken = new Set(), unknown = [], asked = []
    const answers = [], dialogs = [], wide = [], missing = new Set(); let route = null; const loose = () => begun.filter((f) => !f.seen)
    /** 頁面跳出 alert、confirm：照測試先說好的回答；沒說好的算錯 */
    const asks = (text) => { const known = answers.length > 0, yes = known ? answers.shift() : true; dialogs.push(text); if (!known) logs.push({ level: 'error', text: `跳出沒預告的對話框「${text}」：會跳的話，按之前先寫 p.dialog(true 或 false)`, url: '' }); return yes }
    /** 每個請求怎麼回：測試自己接的 → 流量與廣告擋掉 → 這個站的 dist → site.mjs 給的假檔 → 圖給一個小點、其他擋掉 */
    async function respond(q) {
      const r = await answer(q); if (q.type === 'document' && r.status) status.set(q.url.split('#')[0], r.status)
      // Safari 核心的 worker 裡開 WebSocket 攔不到：程式一提到就不給，也算錯。之後哪個站真的要用再想辦法
      if (engine === 'safari' && !live && r.body && Object.entries(r.headers ?? {}).some(([k, v]) => /^content-type$/i.test(k) && /javascript/i.test(v)) && r.body.includes('WebSocket')) { logs.push({ level: 'error', text: `kit：${q.url} 用到 WebSocket，Safari 核心的 worker 裡擋不住，所以沒有給`, url: '' }); return 'block' }
      return r
    }
    async function answer(q) {
      if (/^(data|blob|about):/.test(q.url)) return 'continue'
      asked.push(q.url)
      const own = await route?.(q)
      if (own) { if (own === 'fail' || own.status >= 400) broken.add(q.url); return own }
      if (TRACK.test(q.url)) return 'block'
      // 正式站只讀不寫
      if (live && !/^(GET|HEAD|OPTIONS)$/.test(q.method)) { unknown.push(`${q.method} ${q.url}`); return 'block' }
      if (live) return 'continue'
      const u = new URL(q.url)
      if (u.origin === site.origin) { const r = await site.serve?.(q, dist); if (r) return r; if (!site.base || u.pathname.startsWith(site.base)) return fromDist(dist, q.url) }
      const fake = await site.external?.(q, dist)
      if (fake) return fake
      // 全站工具清單寫的圖與首頁、site.mjs 的 images 認得的圖。其他的沒有人認得：回 404 並算錯，網址打錯才看得出來
      if (LISTED.has(q.url.split('#')[0]) || (q.type === 'image' && site.images?.test(q.url))) return q.type === 'image' ? { status: 200, headers: { 'content-type': 'image/png' }, body: PIXEL } : { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<!doctype html><html data-e2e-other><link rel="icon" href="data:,"><title>別的站</title>' }
      unknown.push(q.url)
      return { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<!doctype html><html data-e2e-other><link rel="icon" href="data:,"><title>沒有這一頁</title>' }
    }
    const raw = await b.newPage(d, { respond, log: (e) => logs.push(e), asks, begun, dir, reducedMotion, live }).catch((e) => { rmSync(dir, { recursive: true, force: true }); throw e })
    const call = (fn, args) => (typeof fn === 'string' ? fn : `(${fn})(${args.map((a) => JSON.stringify(a) ?? 'undefined').join(',')})`)
    const evaluate = (fn, ...args) => raw.evaluate(call(fn, args))
    const wait = (what, { args = [], ...o } = {}) => until(typeof what === 'string' ? `${SEEN}(${FIND}(${JSON.stringify(what)}))` : call(what, args), { why: String(what), ...o })
    async function until(x, { timeout = 8000, why }) {
      const end = Date.now() + timeout
      for (let last = ''; ; await sleep(40)) {
        // 換頁的那一刻會執行失敗，再試就好
        try { const v = await raw.evaluate(x); if (v) return v; last = '' } catch (e) { last = e.message }
        if (Date.now() > end) throw new Error(`等了 ${timeout / 1000} 秒還沒有：${why}${last ? `（${last.split('\n')[0]}）` : ''}`)
      }
    }
    /** 元素的位置（折成好幾行的連結取最大那一段）。不在畫面裡就先捲到中間，位置連兩格不動才算數。被別的東西蓋住、裁掉、停用、要捲過人捲不動的地方才看得到，都算按不到，除非 covered: true */
    async function box(q, { covered = false } = {}) {
      for (let i = 0; ; i += 1) {
        const r = await evaluate(`(async () => { const e = ${FIND}(${JSON.stringify(q)}); if (!e) return null
          const frame = () => new Promise((r) => { const t = setTimeout(r, 100); requestAnimationFrame(() => { clearTimeout(t); r() }) }); const rect = () => [...e.getClientRects()].sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? e.getBoundingClientRect(); let b = rect(), stuck = ''
          const up = []; for (let a = e.parentElement; a; a = a.parentElement) up.push([a, a.scrollTop, a.scrollLeft])
          const locked = (a) => { const s = getComputedStyle(a === document.scrollingElement && getComputedStyle(a).overflowY === 'visible' ? document.body : a); return [/hidden|clip/.test(s.overflowY), /hidden|clip/.test(s.overflowX)] }
          // 中心點被外層裁掉（捲到別處的面板、收合的區塊）
          const cut = () => { const x = b.left + b.width / 2, y = b.top + b.height / 2; return up.some(([a]) => { const s = getComputedStyle(a), r = a.getBoundingClientRect(); return a !== document.documentElement && a !== document.body && ((s.overflowX !== 'visible' && (x < r.left || x > r.right)) || (s.overflowY !== 'visible' && (y < r.top || y > r.bottom))) }) }
          const off = () => { const x = b.left + b.width / 2, y = b.top + b.height / 2; return x < 0 || x > innerWidth || y < 0 || y > innerHeight || cut() }
          if (b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth || cut()) {
            e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); let held = false
            for (const [a, y, x] of up) { const [ly, lx] = locked(a); if (ly && Math.abs(a.scrollTop - y) > 1) { a.scrollTop = y; held = true } if (lx && Math.abs(a.scrollLeft - x) > 1) { a.scrollLeft = x; held = true } }
            b = rect(); if (held && off()) stuck = '畫面外，要捲的地方鎖住了'
          }
          for (let n = 0, p = null; n < 40; n += 1) { b = rect(); if (p && p.x === b.x && p.y === b.y && p.width === b.width) break; p = b; await frame() }
          const x = Math.min(Math.max(b.x + b.width / 2, 1), innerWidth - 1), y = b.y + b.height / 2, top = document.elementFromPoint(x, y)
          const css = getComputedStyle(e), over = stuck ? stuck : !b.width || !b.height || css.visibility !== 'visible' ? '（沒有東西，它自己是藏起來的）' : css.pointerEvents === 'none' ? '（沒有東西，它自己設成不能按）' : e.matches(':disabled') ? '（沒有東西，它自己停用了）' : !top ? '畫面外' : top !== e && !e.contains(top) && !(e.labels && [...e.labels].some((l) => l.contains(top))) ? top.tagName.toLowerCase() + (typeof top.className === 'string' && top.className ? '.' + top.className.trim().split(/\\s+/).join('.') : '') : ''
          return { x, y, left: b.x, top: b.y, w: b.width, h: b.height, over } })()`)
        if (!r) throw new Error(`找不到 ${q}`)
        if (!r.over || covered) return r
        if (i >= 10) throw new Error(`${q} 按不到，上面是 ${r.over}`)
        await sleep(100)
      }
    }
    async function at(x, y) { if (d.mobile) await raw.tap(x, y); else { await raw.mouse('Moved', x, y); await raw.mouse('Pressed', x, y); await raw.mouse('Released', x, y) } }
    /** 離開這一頁之前量一次有沒有比畫面寬 */
    async function measure() {
      const [w, inner, path] = await evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth, location.pathname]).catch(() => [0, 0, ''])
      if (w > inner) wide.push(`${path} 內容 ${w}，畫面 ${inner}`)
    }
    /** 焦點在一個打得了字的框 */
    async function typable() {
      const bad = await evaluate(() => { const e = document.activeElement; return !e || e === document.body ? '沒有焦點在任何框裡' : e.readOnly || e.disabled ? '這個框不能打字' : e.isContentEditable || e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|file|color|image)$/.test(e.type)) ? '' : `焦點在 ${e.tagName.toLowerCase()} ${e.type ?? ''}，不能打字` })
      if (bad) throw new Error(`打不了字：${bad}`)
    }
    /** 現在這一頁的狀態碼對不對 */
    async function check(want, name) {
      const [url, seen] = await evaluate(() => [location.href.split('#')[0], performance.getEntriesByType('navigation')[0]?.responseStatus]), got = status.get(url) || seen || 200
      if (want === 404) missing.add(url)
      if (got !== want) throw new Error(`${name ?? url} 回 ${got}，應該是 ${want}`)
    }
    const full = (path) => (path.startsWith('http') ? path : site.origin + path)
    const page = {
      device, phone: d.mobile, engine: d.engine, live, raw, logs, eval: evaluate, wait, box, at, sleep,
      /** 到網址去，等載完、等 Vue 接手。要看 404 頁就寫 { status: 404 } */
      async go(path, { status: want = 200 } = {}) {
        await measure(); await raw.navigate(full(path)); await check(want, path)
        if (want === 200) { await until(READY, { why: '頁面還沒能操作' }); await check(want, path) }      // 404 頁是靜態的，沒有 Vue
      },
      /** 重新整理。Safari 剛捲完就重新整理會回到最上面 */
      async reload() { await measure(); await raw.reload(); await until(READY, { why: '頁面還沒能操作' }) },
      /** 做一件會換頁的事，等新的那頁能操作。回新的路徑（含 ? 與 #）。連到 404 會失敗，本來就要看 404 才寫 { status: 404 } */
      async nav(fn, { status: want = 200 } = {}) {
        await measure(); await evaluate(() => { window.__old = true }); await fn()
        for (const end = Date.now() + 15000; ; await sleep(40)) {
          // 換頁的那一刻會執行失敗，再試就好。中間轉址的那一頁不是 200 也不是要的，繼續等
          const [left, done, url, seen] = await evaluate(`[!window.__old, document.readyState === 'complete' && ${want === 200 ? READY : 'true'}, location.href.split('#')[0], performance.getEntriesByType('navigation')[0]?.responseStatus]`).catch(() => [])
          const got = left ? status.get(url) || seen || 200 : 0
          if (got >= 400 && got !== want) throw new Error(`${url} 回 ${got}，應該是 ${want}`)
          if (got === want && done) { if (want === 404) missing.add(url); break }
          if (Date.now() > end) throw new Error(`等了 15 秒，${!left ? '沒有換頁' : got === want ? '新的那頁還沒能操作' : `停在 ${url}（${got}）`}`)
        }
        return evaluate(() => location.pathname + location.search + location.hash)
      },
      /** 走過的每一頁有沒有比畫面寬（執行器最後會看） */
      async wide() { await measure(); return wide },
      /** 等一下會跳 alert、confirm：先說好要按確定（true）還是取消（false），會跳幾次就給幾個答案，一個只用一次。回已經跳出來的字 */
      dialog(...yes) { answers.push(...yes); return dialogs },
      async back() { await measure(); await evaluate(() => { setTimeout(() => history.back(), 0) }) },
      /** 手機用手指、電腦用滑鼠。被別的東西蓋住會失敗 */
      async click(q, o) { const r = await box(q, o); await at(r.x, r.y); return r },
      async hover(q) { const r = await box(q); await raw.mouse('Moved', r.x, r.y); return r },
      /** 打字進有焦點的框。沒有框能打就報錯 */
      async type(text) { await typable(); await raw.type(text) },
      async key(k, mods) { await raw.key(k, mods) },
      /** 清空再打字（真的打字事件，不是直接改 value） */
      async fill(q, text) {
        await page.click(q); const on = await evaluate(`(() => { const e = ${FIND}(${JSON.stringify(q)}), t = e.control ?? e, a = document.activeElement; if (a !== t && !t.contains(a)) return false; a.select?.(); return true })()`)
        if (!on) throw new Error(`點了 ${q}，焦點不在這個框`)
        await typable(); if (!text) { await raw.key('Backspace'); return }
        await page.type(text); if (!(await evaluate(() => { const e = document.activeElement; return e.isContentEditable ? e.innerText : e.value ?? '有換框' }))) throw new Error(`${q} 打了字還是空的`)
      },
      async setFiles(q, list) { if (await evaluate((s) => document.querySelector(s)?.disabled, q)) throw new Error(`${q} 停用了，不能選檔`); await raw.setFiles(q, list) },
      /** 看得到的字。藏起來、全透明的回空字串 */
      text: (q) => evaluate(`((e) => (!e ? '' : e.closest('head') ? e.textContent : ${SEEN}(e) ? ${TEXT}(e) : '').trim())(${FIND}(${JSON.stringify(q)}))`),
      attr: (q, name) => evaluate(`${FIND}(${JSON.stringify(q)})?.getAttribute(${JSON.stringify(name)}) ?? null`),
      count: (q) => evaluate((s) => document.querySelectorAll(s).length, q),
      path: () => evaluate(() => location.pathname + location.search + location.hash),
      /** 接走請求：fn({ url, method, headers, type }) 回 { status, headers, body }、'fail'（沒網路）、'hang'（一直不回）或 null（照平常） */
      route(fn) { route = fn },
      /** 這一頁到現在要過的網址 */
      asked: () => asked,
      /** 做一件會存檔的事，回 { name, file, body }。只能剛好存一個 */
      async download(fn, { timeout = 10000 } = {}) {
        if (loose().length) throw new Error(`這之前已經多存了 ${loose().length} 個檔：${loose().map((f) => f.name).join('、')}`)
        const n = begun.length, end = Date.now() + timeout; await fn()
        while (!begun[n]?.state) { if (Date.now() > end) throw new Error(begun[n] ? '檔案一直沒存完' : '沒有開始下載'); await sleep(40) }
        const f = begun[n]; f.seen = true; if (f.state !== 'completed') throw new Error(`下載被取消：${f.name}`)
        await sleep(150); if (begun.length > n + 1) throw new Error(`按一次存了 ${begun.length - n} 個檔`)
        return { name: f.name.normalize('NFC'), file: f.file, body: readFileSync(f.file) }
      },
      /** 到現在存完的每一個檔 */
      saved() { const done = begun.filter((f) => f.state === 'completed'); for (const f of done) f.seen = true; return done },
      /** 頁面寫進剪貼簿的東西，由舊到新（換頁就重新算） */
      clipboard: () => evaluate(() => window.__e2e.clip),
      prints: () => evaluate(() => window.__e2e.prints),
      /** 正在出聲的 audio、video */
      playing: () => evaluate(() => [...window.__e2e.media].filter((a) => !a.paused && !a.ended).map((a) => ({ src: a.currentSrc, t: a.currentTime, d: a.duration }))),
      /** 這一頁送出的 GA 事件：[{ name, ...參數 }]（只記不送） */
      events: (name) => evaluate((n) => [...(window.dataLayer ?? [])].map((a) => [...a]).filter((a) => a[0] === 'event' && (!n || a[1] === n)).map((a) => ({ name: a[1], ...a[2] })), name),
      /** 假的下緣錨定廣告（手機 100、電腦 90 高），看會不會蓋住按鈕。不連 Google */
      fakeAd: () => evaluate(() => { const a = document.createElement('div'); a.id = 'fake-ad'; a.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${innerWidth < 600 ? 100 : 90}px;background:#ccc;z-index:2147483647`; document.body.append(a) }),
      /** 有外框的焦點在誰身上 */
      focus: () => evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const r = e.getBoundingClientRect(), s = getComputedStyle(e), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { tag: e.tagName.toLowerCase(), cls: String(e.className), name: (e.getAttribute('aria-label') || e.innerText || e.value || '').trim().slice(0, 60), ring: s.outlineStyle !== 'none' || s.boxShadow !== 'none', seen: !!t && (t === e || e.contains(t) || t.contains(e)) } }),
      shot: raw.shot, pdf: raw.pdf,
      /** 這一頁的錯：程式錯誤、Vue 的 hydration 對不上、沒料到的網址。測試自己弄斷的不算 */
      problems() {
        const net = /Failed to load resource|net::ERR_|Web Inspector blocked|access control checks|Fetch API cannot load|Cross-Origin Request Blocked/
        // 測 dist 時 Safari 核心整個斷網，網頁寫的預先連線（preconnect）一定連不上，不是網站的錯
        const mine = (e) => (!live && /^Failed to preconnect to /.test(e.text)) || net.test(e.text) && (TRACK.test(e.url) || TRACK.test(e.text) || [...broken].some((u) => e.url === u || e.text.includes(u)) || missing.has(e.url))
        const bad = logs.filter((e) => (e.level === 'error' || e.level === 'assert' || /hydration/i.test(e.text)) && !mine(e))
        return [...bad.map((e) => `${e.text.slice(0, 300)}${e.url ? `（${e.url}）` : ''}`), ...loose().map((f) => `多存了一個檔沒有人看：${f.name}（用 p.download 或 p.saved 收下）`), ...unknown.map((u) => `要了沒料到的網址 ${u}：打錯了，或在 site.mjs 的 external、images 寫清楚`)]
      },
      async close() { await raw.close().catch(() => {}); try { rmSync(dir, { recursive: true, force: true }) } catch { /* 留給系統清 */ } },
    }
    return page
  }
  return { open, held: free, async close({ keep = false } = {}) { await b.close().catch(() => {}); if (!keep) free?.() } }
}
