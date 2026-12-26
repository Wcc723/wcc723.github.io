// 操作測試的瀏覽器（npm run check:e2e，跑的程式是 scripts/e2e.mjs）。每個站都是同一份，站的差別寫在 site.mjs。只用 Node 內建模組。
//   - Chrome：系統裝的那個，無頭、靜音、暫存設定檔，走 DevTools Protocol。一次測試只開一個，每一項是自己的無痕視窗，所以能同時跑。
//   - Safari 核心：Playwright 的 WebKit，讀這台電腦既有的快取，不下載瀏覽器。要先裝好對得上的 playwright-core（下面的 loadWebkit）。
//   - 網址就是正式網址：這個站的檔案由 dist 回應，其他網域照 site.mjs 給假的，沒寫到的一律擋掉，所以不會碰到線上，也不會送 GA。
//   - 整台電腦同時最多 4 個無頭瀏覽器（站長的電腦還有別的事在跑），滿了自己排隊，會印出前面還有幾個。跟體驗巡檢、上線複驗的 kit.mjs 用同一個名額資料夾。
import { execFile, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { createRequire } from 'node:module'
import { connect, setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path'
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
// 這一段在三支工具裡一字不差：各站的 scripts/e2e/kit.mjs、體驗巡檢的 kit.mjs、上線複驗的 kit.mjs。要改就三支一起改，check-kit.mjs 會比對。
// 位置固定在家目錄，不跟 TMPDIR 走：每個 session 的暫存資料夾不一樣，放那裡會各算各的（2026-12-26）。
// 一個檔是一張牌：「go 或 wait~程式編號~開始時間~流水號」。照建檔的先後排，每個人只建自己的，所以不會搶到同一格。程式一停（kill -9 也算）牌就作廢，由下一個看到的人清掉
const SLOTS = join(homedir(), '.cache/casper-e2e/slots'), MAX = 4
let startedAt = -1, tickets = 0, told = { ahead: -1, at: 0 }
/** 哪些程式還在：編號 → 開始時間（秒）。編號會被後來的程式重複用，所以要連開始時間一起對；ps 跑不起來就只看編號在不在，開始時間當 0 */
const running = (pids) => new Promise((ok) => {
  execFile('/bin/ps', ['-o', 'pid=,stat=,lstart=', '-p', [process.pid, ...pids].join()], { env: { LC_ALL: 'C', TZ: 'UTC' }, timeout: 10000 }, (e, text) => {
    const all = new Map(String(text).split('\n').map((l) => l.match(/^\s*(\d+)\s+([^Z\s]\S*)\s+(.+?)\s*$/)).filter(Boolean).map((m) => [Number(m[1]), Date.parse(`${m[3]} UTC`) / 1000 || 0]))
    ok(all.has(process.pid) && !e?.killed ? all : new Map([process.pid, ...pids].filter((p) => { try { process.kill(p, 0); return true } catch (e) { return e.code === 'EPERM' } }).map((p) => [p, 0])))
  })
})
/** 還算數的牌，照先後排。排隊的每秒報到一次，30 秒沒報到（程式被暫停）就先跳過，不擋後面的 */
async function queued() {
  const all = readdirSync(SLOTS).map((f) => [f, ...(f.match(/^(go|wait)~(\d+)~(\d+)~\d+$/) ?? []).slice(1)]).filter((x) => x.length > 1).map(([f, kind, pid, start]) => ({ f, go: kind === 'go', pid: Number(pid), start: Number(start) }))
  const live = await running([...new Set(all.map((x) => x.pid))])
  return all.filter((x) => {
    const f = join(SLOTS, x.f), start = live.get(x.pid), gone = start === undefined || (start && x.start && start !== x.start)
    try {
      const s = statSync(f, { bigint: true }), beat = Number(s.mtimeMs); x.born = s.birthtimeNs
      if (!gone) return x.go || Date.now() - beat < 30000
      // 程式停了，它的瀏覽器要一下子才跟著停：第一次看到先在牌上記時間，2 秒後才讓給下一個
      if (x.go && s.mtimeMs === s.birthtimeMs) { utimesSync(f, new Date(), new Date()); return true }
      if (x.go && Date.now() - beat < 2000) return true
      rmSync(f, { force: true })
    } catch { /* 剛好被別人清掉 */ }
    return false
  }).sort((a, b) => (a.born === b.born ? (a.f < b.f ? -1 : 1) : a.born < b.born ? -1 : 1))
}
/** 占一個名額，回傳放掉它的函式；limit 是最多等幾毫秒，超過就丟錯 */
export async function slot(limit = Infinity) {
  const since = Date.now(), waited = () => Math.round((Date.now() - since) / 1000); mkdirSync(SLOTS, { recursive: true })
  if (startedAt < 0) startedAt = (await running([])).get(process.pid) ?? 0
  const id = `${process.pid}~${startedAt}~${tickets += 1}`, wait = join(SLOTS, `wait~${id}`), go = join(SLOTS, `go~${id}`), place = (list, kind) => list.findIndex((x) => x.f === `${kind}~${id}`)
  writeFileSync(wait, ''); let got = false
  try {
    for (let quiet = true; ; await sleep(1000)) {
      if (Date.now() - since > limit) throw new Error(`等了 ${waited()} 秒，這台電腦的 ${MAX} 個名額都沒有空出來`)
      const now = await queued(), line = now.filter((x) => !x.go), busy = now.length - line.length, at = place(line, 'wait'), ahead = at < 0 ? line.length : at
      if (busy + ahead < MAX) {
        // 先放牌再數一次：同時放的人，建檔排在第 5 個以後的自己退回去等
        writeFileSync(go, ''); const n = place((await queued()).filter((x) => x.go), 'go')
        if (n >= 0 && n < MAX) { if (!quiet) console.error(`輪到了，等了 ${waited()} 秒`); got = true; return () => rmSync(go, { force: true }) }
        rmSync(go, { force: true })
      } else if (line.find((x) => x.pid === process.pid)?.f === `wait~${id}` && (ahead !== told.ahead || Date.now() - told.at > 30000)) {      // 同一支程式排好幾張時，最前面那張說話就好
        console.error(`在等名額，${ahead ? `前面還有 ${ahead} 個在等` : '下一個就輪到'}：整台電腦最多 ${MAX} 個無頭瀏覽器，現在 ${busy} 個在跑。已經等了 ${waited()} 秒，不是當掉`); told = { ahead, at: Date.now() }; quiet = false
      }
      try { utimesSync(wait, new Date(), new Date()) } catch { mkdirSync(SLOTS, { recursive: true }); writeFileSync(wait, '') }      // 報到；牌被人清掉就重排
    }
  } finally { rmSync(wait, { force: true }); if (!got) rmSync(go, { force: true }) }
}
// ── 名額到這裡 ──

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
/**
 * 看門：這支程式一停（kill -9 也算），就把它開的那個 Chrome 停掉，不然會一直占著電腦。做法是另開一個 sh 等著讀管線，這支停了管線就斷。
 * 光靠 remote-debugging-pipe 斷線不夠：開著頁面時 Chrome 有時不會自己結束（2026-12-26 實測，8 次有 1 到 4 次）。停之前核對設定檔路徑，編號被別人用了也不會停錯
 */
function watchdog(proc, profile) {
  if (!proc.pid) return
  const dog = spawn('/bin/sh', ['-c', 'trap "" HUP INT TERM; read -r _; case "$(/bin/ps -ww -o command= -p "$1")" in *"--user-data-dir=$2 "*) kill -9 "$1";; esac', 'watchdog', String(proc.pid), profile], { stdio: ['pipe', 'ignore', 'ignore'] })
  dog.on('error', () => {}); dog.stdin.on('error', () => {}); dog.unref(); dog.stdin.unref(); proc.once('exit', () => dog.kill('SIGKILL'))
}
export async function startChrome(live = false) {
  const bin = process.env.CHROME_PATH ?? CHROMES.find((p) => existsSync(p))
  if (!bin) throw new Error('找不到 Chrome：設定 CHROME_PATH')
  const profile = mkdtempSync(join(tmpdir(), 'cs-e2e-'))
  const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-pipe', `--host-resolver-rules=${live ? NO_TRACK : OFFLINE}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=document-user-activation-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] })      // 後兩條是 remote-debugging-pipe：測試被強制停掉時管線斷了，Chrome 多半會自己結束，沒有的話由看門的停
  for (const x of [proc.stdio[3], proc.stdio[4]]) x.on('error', () => {})
  watchdog(proc, profile)
  // Chrome 另外會在系統暫存區開一個 com.google.Chrome.XXXXXX（不看 TMPDIR），被停掉時不會自己收（2026-12-26 查到積了一萬多個）。設定檔裡的 SingletonSocket 指到它，兩邊 SingletonCookie 的號碼一樣（Chrome 每次開都抽一個新的）。一開好就記住是哪一個，刪之前再認一次，有一樣不同就留著
  const room = () => { try { const at = readlinkSync(join(profile, 'SingletonSocket')), d = dirname(at), id = readlinkSync(join(profile, 'SingletonCookie')); return isAbsolute(at) && basename(at) === 'SingletonSocket' && /^com\.google\.Chrome\.\w{6}$/.test(basename(d)) && id && readlinkSync(join(d, 'SingletonCookie')) === id ? { d, id, dev: statSync(d).dev, ino: statSync(d).ino } : null } catch { return null } }
  let own = null; const same = (a) => !!a && !!own && ['d', 'id', 'dev', 'ino'].every((k) => a[k] === own[k])
  const sweep = () => { for (const d of [same(room()) && own.d, profile]) for (let i = 0; d && i < 40 && existsSync(d); i += 1) { if (i) nap(); try { rmSync(d, { recursive: true, force: true }) } catch { /* 再試 */ } } }      // 剛被強制停的 Chrome 還會寫一下，刪到一半會說「不是空的」，隔 0.05 秒再刪，最多 2 秒
  // 程式要結束了，不能等事件：用 ps 看它真的停了（Z 是停了還沒收屍）才收。太早刪，還沒停的 Chrome 會把資料夾建回來
  const nap = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50), alive = () => /^[^Z\s]/.test(spawnSync('/bin/ps', ['-o', 'stat=', '-p', String(proc.pid)], { encoding: 'utf8' }).stdout?.trim() ?? '')
  const kill = () => { proc.kill('SIGKILL'); for (let i = 0; i < 40 && proc.pid && alive(); i += 1) nap(); sweep() }
  process.once('exit', kill)
  const url = await new Promise((ok, no) => { let b = ''; proc.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) ok(m[1]) }); proc.once('exit', () => no(new Error(`Chrome 開不起來：${b.slice(-300)}`))); setTimeout(() => no(new Error('Chrome 30 秒還沒開好')), 30000).unref() }).catch((e) => { kill(); throw e })
  own = room()
  return { url, made: [profile, own?.d], async stop() {
    const dead = () => proc.exitCode !== null || proc.signalCode !== null, gone = dead() ? null : new Promise((r) => { proc.once('exit', r) })
    for (const s of ['SIGTERM', 'SIGKILL']) if (!dead()) { proc.kill(s); await Promise.race([gone, sleep(4000)]) }
    if (dead()) { sweep(); process.off('exit', kill) }      // 停了才收；真的停不掉，等這支程式結束時再試一次
  } }
}
// 每一頁自己的下載資料夾：關頁就收。整輪被停掉時走不到關頁，離開時再收一次
const boxes = new Set(), empty = (dir) => { try { rmSync(dir, { recursive: true, force: true }); boxes.delete(dir) } catch { /* 留給系統清 */ } }
process.once('exit', () => { for (const dir of [...boxes]) empty(dir) })
async function openChrome(shared, live) {
  const { url, stop } = shared ? { url: shared, stop: async () => {} } : await startChrome(live)
  const ws = new WebSocket(url), wait = new Map(), subs = new Set(); let id = 0
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('連不上 Chrome')) }).catch(async (e) => { await stop(); throw e })      // 先停妥再丟錯，名額才不會太早讓出去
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
// Node 連一個主機時，前面的位址各只等 0.25 秒就換下一個；Cloudflare 的最後一個是 IPv6，這台沒有 IPv6 就整個失敗，報 ETIMEDOUT。接上 Cloudflare 平常就要 0.13 到 0.39 秒（2026-12-25 量的），慢一點就遇到，Safari 核心寫成 CFNetwork error 310。測試裡自己寫的 fetch 也一起放寬
setDefaultAutoSelectFamilyAttemptTimeout(2000)
/** 只轉送 https 連線的小代理，流量與廣告的網域不通。往外接不上隔一下再接，最多三次；這時一個字都還沒送出去，不會蓋掉網站自己的錯。都不行就記下來，讓失敗訊息說得出是代理連不到。接上之後才斷的不重試，照樣算錯 */
export async function trackGate() {
  const open = new Set(), timers = new Set(), fails = []; let again = 0, shut = false
  // 測本機的小站（自我檢查用）走一般的 http，只准 127.0.0.1
  const srv = createServer((q, r) => {
    const u = URL.canParse(q.url) ? new URL(q.url) : null; if (u?.hostname !== '127.0.0.1') { r.statusCode = 403; r.end(); return }
    const x = request(u, { method: q.method, headers: q.headers }, (y) => { r.writeHead(y.statusCode, y.headers); y.pipe(r); y.on('error', () => r.destroy()) }); open.add(x)
    x.on('error', () => r.destroy()).on('close', () => open.delete(x)); r.on('close', () => x.destroy()); q.pipe(x)
  })
  srv.on('connect', (q, a) => {
    const [host, port] = q.url.split(':'); open.add(a); a.on('error', () => a.destroy()).on('close', () => open.delete(a))
    if (TRACK.test(host)) { a.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return }
    const dial = (n) => {
      if (shut || a.destroyed || a.readableEnded) { a.destroy(); return }
      let up = false, why = ''; const c = connect(Number(port), host), slow = setTimeout(() => { why = '6 秒接不上'; c.destroy() }, 6000), gone = () => c.destroy(); open.add(c); a.once('close', gone)
      c.once('connect', () => { up = true; clearTimeout(slow); a.write('HTTP/1.1 200 OK\r\n\r\n'); a.pipe(c); c.pipe(a) })
      c.on('error', (e) => { why ||= e.errors ? [...new Set(e.errors.map((x) => x.code))].join('、') : e.code ?? e.message }).on('close', () => {
        clearTimeout(slow); open.delete(c); a.off('close', gone)
        if (up) { if (!c.readableEnded) a.destroy(); return }      // 正常結束由 pipe 送完剩下的
        if (shut || a.destroyed) return      // 瀏覽器自己不要了
        if (n < 3) { again += 1; const t = setTimeout(() => { timers.delete(t); dial(n + 1) }, n * 400); timers.add(t); return }
        fails.push({ at: Date.now(), what: `${host}（${why || '被關掉'}）` }); a.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')
      })
    }
    dial(1)
  })
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok))
  return { url: `http://127.0.0.1:${srv.address().port}`, fails, retried: () => again, close() { shut = true; for (const t of timers) clearTimeout(t); for (const x of open) x.destroy(); srv.closeAllConnections(); srv.close() } }
}

/** 換頁時被丟下的下載（只用在 Safari 核心）。Safari 一開始換頁，就取消舊頁還沒載完的檔，也不准舊頁再要新的檔，兩種都替舊頁寫錯誤；讀者看不到，新的那頁不受影響。
 *  測本機 dist 也會遇到：電腦忙、下一頁回得慢時，舊頁剛好在這段時間去要檔（2026-12-26 音效庫 79 次裡 1 次，讓下一頁慢 700 毫秒就每次都有）。
 *  那些字跟真的壞掉一模一樣（跨網域被擋也寫 access control checks），所以不看字放行，要全部符合：
 *    1. 排在「開始換頁」之後、「換過去」之前，而且真的換過去了（下載、換到一半停住都不算）。檔被取消的通知常比「開始換頁」早幾毫秒到，所以第 3、4 種從第一個被取消的同類檔算起
 *    2. 寫了是哪個檔的：舊頁沒有真的要壞過這個檔。被 CSP 擋的另有一條 Refused to connect，不會漏
 *    3. 沒寫是哪個檔的 Load failed：這次換頁取消或拒絕了幾個，最多放過幾條；網站自己寫進主控台的、有程式位置的都不放
 *    4. 模組載不到：這次換頁真的取消了程式檔，舊頁也沒有壞掉的程式檔。取消一個，網站自己寫的（VitePress 會寫）和瀏覽器寫的各放過一條；後面多帶了別的字就不放
 *  網站自己用 AbortController 或逾時取消的，寫的是 AbortError，不是 Load failed，照樣算錯（2026-12-26 實測這兩種）。
 *  真的壞＝收到 400 以上，或收場不是 cancelled（斷線、跨網域被擋）。缺檔的模組也會以 cancelled 收場，所以一定要看狀態碼。測試工具自己擋掉的（流量、廣告）用 drop 拿掉，不算壞 */
export function leaving(now = Date.now) {
  const REFUSED = /^Fetch API cannot load (\S+) due to access control checks/, LOAD = /^(Unhandled Promise Rejection: )?TypeError: Load failed$/, MODULE = /^(Unhandled Promise Rejection: )?TypeError: Importing a module script failed\.?((?:\n\s+at [^\n]+ \([^\n]*:\d+:\d+\))*)\s*$/
  const turns = [], wants = new Map(), ours = new WeakSet(), early = new WeakMap(), bare = (u) => u.split('#')[0]; let n = 0, doc = 0
  const broke = (w) => w.status >= 400 || (!!w.end && w.end !== 'cancelled')
  return {
    /** 每一條紀錄排第幾個：同一毫秒的也分得出先後 */
    tick: () => (n += 1),
    ask(q, { url, type, main, again }) { if (ours.has(q)) return; wants.set(q, { url, type, doc, status: early.get(q) ?? 0, end: '', at: 0, n: 0 }); if (!main) return; const t = turns.at(-1); if (again && t && !t.to) t.url = url; else turns.push({ url, doc, at: now(), from: (n += 1), to: 0 }) },
    drop(q) { ours.add(q); wants.delete(q) },
    got(q, status) { const w = wants.get(q); if (w) w.status = status; else early.set(q, status) },
    end(q, why) { const w = wants.get(q); if (w) { w.end = why; w.at = now(); w.n = (n += 1) } },
    there(url) { const t = turns.at(-1); if (t && !t.to && bare(t.url) === bare(url)) { t.to = (n += 1); t.done = now(); doc += 1 } },
    /** 挑掉換頁時被丟下的，剩下的是真的錯。e 有 text、n（tick 給的）、page（瀏覽器自己報的，不是網站寫進主控台的） */
    sift(list) {
      const words = (e) => e.text || e.say || ''
      const old = (t) => [...wants.values()].filter((w) => w.doc === t.doc)
      // 這次換頁取消的：可能比「開始換頁」早一點點到，也可能換過去之後才到，但不會晚過 1 秒、也不會晚過下一次換頁
      const cut = (t, type) => old(t).filter((w) => type.test(w.type) && w.end === 'cancelled' && !broke(w) && w.at >= t.at - 50 && w.at <= t.done + 1000 && w.n < (turns[turns.indexOf(t) + 1]?.from ?? Infinity))
      const FETCH = /^(fetch|xhr)$/, SCRIPT = /^script$/, turn = (e, type) => turns.find((t) => t.to && e.n < t.to && e.n > (type ? Math.min(t.from, ...cut(t, type).map((w) => w.n)) : t.from))
      const refused = (e, t) => { const url = e.page && REFUSED.exec(words(e))?.[1]; return !!url && !old(t).some((w) => bare(w.url) === bare(url) && broke(w)) ? bare(url) : '' }
      const spare = new Map(turns.filter((t) => t.to).map((t) => {
        const files = cut(t, FETCH).map((w) => bare(w.url)), bad = (type) => old(t).some((w) => type.test(w.type) && broke(w))
        return [t, { files, bad: bad(FETCH), load: bad(FETCH) ? 0 : files.length, module: bad(SCRIPT) ? 0 : cut(t, SCRIPT).length, said: bad(SCRIPT) ? 0 : cut(t, SCRIPT).length }]
      }))
      return list.filter((e) => {
        if (e.level === 'assert') return true      // 網站自己的檢查沒過，跟換頁無關
        const mod = MODULE.exec(words(e)), kind = mod && (e.page || !mod[2]) ? (e.page ? 'module' : 'said') : e.page && LOAD.test(words(e)) ? 'load' : '', t = turn(e, /module|said/.test(kind) ? SCRIPT : kind && FETCH); if (!t) return true
        const s = spare.get(t)
        // 被拒絕的檔後面會再跟一條 Load failed，所以到這一條才多放一個名額。同一個檔又取消又拒絕只算一次
        if (!kind) { const u = refused(e, t); if (u && !s.bad && !s.files.includes(u)) s.load += 1; return !u }
        if (s[kind] < 1) return true
        s[kind] -= 1; return false
      })
    },
  }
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
  async function newPage(d, { respond, log, saw, asks, begun, dir, reducedMotion, live }) {
    // 兩步合用同一個 20 秒
    const { c, p } = await within20((async () => { const c = await b.newContext({ proxy, viewport: { width: d.width, height: d.height }, deviceScaleFactor: d.scale, hasTouch: d.mobile, isMobile: d.mobile, reducedMotion: reducedMotion ? 'reduce' : 'no-preference', serviceWorkers: 'block',
      ...(d.mobile ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1' } : {}) }); return { c, p: await c.newPage() } })())
    const given = new Set(), turn = leaving()      // given 是攔下來回過的網址
    const main = (q) => { try { return q.isNavigationRequest() && q.frame() === p.mainFrame() } catch { return false } }
    p.on('request', (q) => turn.ask(q, { url: q.url(), type: q.resourceType(), main: main(q), again: !!q.redirectedFrom() })); p.on('requestfailed', (q) => turn.end(q, q.failure()?.errorText || '不明'))
    // 這版 WebKit 沒有 responseStatus，正式站的狀態碼只有這裡看得到。本機的在 respond 就記了
    p.on('response', (r) => { const q = r.request(); turn.got(q, r.status()); if (live && main(q)) saw(r.url(), r.status()) }); p.on('framenavigated', (f) => { if (f === p.mainFrame()) turn.there(f.url()) })
    p.on('console', (m) => log({ level: m.type(), text: m.text(), url: m.location().url, n: turn.tick() })); p.on('pageerror', (e) => { const say = e.stack || `${e.name}: ${e.message}`; log({ level: 'error', text: live ? say : e.stack ?? say, say, url: '', n: turn.tick(), page: true }) })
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
      if (r === 'block') turn.drop(q); else if (r === 'fail' || r.status >= 400) turn.got(q, r.status ?? 599)      // 599：測試故意斷線
      if (r === 'continue') await route.continue().catch(() => {})
      else if (r === 'fail' || r === 'block') await route.abort(r === 'fail' ? 'internetdisconnected' : 'blockedbyclient').catch(() => {})
      else given.add(q.url()), await route.fulfill({ status: r.status, headers: Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k, String(v)])), body: Buffer.from(r.body ?? '') }).catch((e) => { if (!p.isClosed() && !/Protocol error|closed|already handled/i.test(e.message)) log({ level: 'error', text: `kit：這個請求回不了 ${q.url()}：${e.message.split('\n')[0]}`, url: '' }) })
    })
    await c.addInitScript(BOOT(true))
    return {
      sift: (list) => turn.sift(list), unreached: (since) => (gate?.fails ?? []).filter((f) => f.at >= since).map((f) => f.what),
      evaluate: (x) => p.evaluate(x), navigate: (url) => p.goto(url, { waitUntil: 'load', timeout: 20000 }), reload: () => p.reload({ waitUntil: 'load', timeout: 20000 }),
      mouse: (type, x, y) => (type === 'Moved' ? p.mouse.move(x, y) : type === 'Pressed' ? p.mouse.down() : p.mouse.up()),
      tap: (x, y) => p.touchscreen.tap(x, y),
      key: (k, { shift, ctrl, meta, alt } = {}) => p.keyboard.press([shift && 'Shift', ctrl && 'Control', meta && 'Meta', alt && 'Alt', k === ' ' ? 'Space' : k].filter(Boolean).join('+')),
      type: (text) => p.keyboard.insertText(text), setFiles: (q, list) => p.setInputFiles(q, list),
      shot: () => p.screenshot({ type: 'jpeg', quality: 70 }), close: () => c.close(),
    }
  }
  return { newPage, async close() { await Promise.race([b.close().catch(() => {}), sleep(8000)]); await srv?.kill().catch(() => {}); if (gate?.retried()) console.log(`↻ 測試用的代理往外接不上，重接過 ${gate.retried()} 次`); gate?.close() } }
}

/** 開一個瀏覽器（先排名額）。site 是 site.mjs 匯出的設定，live 是直接測正式站，fresh 是一定要新開、不接共用的，held 是手上已經有的名額（換瀏覽器時接著用，不放掉再搶） */
export async function openBrowser(engine, { dist, site, live = false, fresh = false, held }) {
  const shared = fresh || (live && engine === 'chrome') ? '' : SHARED[engine], free = held ?? (shared ? undefined : await slot(fresh ? 180000 : Infinity)), b = await (engine === 'chrome' ? openChrome(shared, live) : openSafari(shared, live)).catch((e) => { free?.(); throw e })
  // 別的站的假頁不用等 Vue；這個站的頁一定要接手了才算好
  const READY = `(document.documentElement.hasAttribute('data-e2e-other') || (${site.ready ?? "!!document.getElementById('app')?.__vue_app__"}))`

  async function open(device, { reducedMotion = false } = {}) {
    const d = DEVICES[device], dir = mkdtempSync(join(tmpdir(), 'cs-e2e-dl-')), logs = [], begun = [], status = new Map(), broken = new Set(), unknown = [], asked = []; boxes.add(dir)
    const answers = [], dialogs = [], wide = [], partly = [], missing = new Set(); let route = null, shut = false; const loose = () => begun.filter((f) => !f.seen)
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
    const raw = await b.newPage(d, { respond, log: (e) => logs.push(e), saw: (url, code) => status.set(url.split('#')[0], code), asks, begun, dir, reducedMotion, live }).catch((e) => { rmSync(dir, { recursive: true, force: true }); throw e })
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
    /** 現在這份文件的 [網址, 狀態碼, 它原本是要哪個網址來的]。正式站看原本那個網址：頁面自己改過網址（replaceState）也不會認錯。查不到就回 0，不當成 200，404 就是這樣漏掉的 */
    const SEEN_AT = `(() => { const e = performance.getEntriesByType('navigation')[0]; return [location.href.split('#')[0], e?.responseStatus, String(e?.name ?? '').split('#')[0]] })()`
    const code = ([url, seen, from]) => (live ? seen || status.get(from) || 0 : status.get(url) || seen || 200)
    /** 現在這一頁的狀態碼對不對 */
    async function check(want, name) {
      const now = await evaluate(SEEN_AT), url = now[0], got = code(now)
      if (want === 404) missing.add(url)
      if (got !== want) throw new Error(`${name ?? url} ${got ? `回 ${got}` : '查不到狀態碼'}，應該是 ${want}`)
    }
    const born = Date.now()
    /** 從 since 到現在，代理連不到誰（Safari 核心對正式站才有）。只是線索，原本的錯照寫 */
    const unreached = (since) => { const x = raw.unreached?.(since) ?? []; return x.length ? `這段時間測試用的代理連不到 ${[...new Set(x)].join('、')}，各試了 3 次：先看網路，再重跑` : '' }
    const hint = (since) => (e) => { const u = unreached(since); if (u) e.message += `\n${u}`; throw e }
    const full = (path) => (path.startsWith('http') ? path : site.origin + path)
    const page = {
      device, phone: d.mobile, engine: d.engine, live, raw, logs, eval: evaluate, wait, box, at, sleep,
      /** 到網址去，等載完、等 Vue 接手。要看 404 頁就寫 { status: 404 } */
      async go(path, { status: want = 200 } = {}) {
        await measure(); await raw.navigate(full(path)).catch(hint(Date.now())); await check(want, path)
        if (want === 200) { await until(READY, { why: '頁面還沒能操作' }); await check(want, path) }      // 404 頁是靜態的，沒有 Vue
      },
      /** 重新整理。Safari 剛捲完就重新整理會回到最上面 */
      async reload() { await measure(); await raw.reload(); if (live) await check(200); await until(READY, { why: '頁面還沒能操作' }) },
      /** 做一件會換頁的事，等新的那頁能操作。回新的路徑（含 ? 與 #）。連到 404 會失敗，本來就要看 404 才寫 { status: 404 } */
      async nav(fn, { status: want = 200 } = {}) {
        await measure(); await evaluate(() => { window.__old = true }); await fn()
        for (const end = Date.now() + 15000; ; await sleep(40)) {
          // 換頁的那一刻會執行失敗，再試就好。中間轉址的那一頁不是 200 也不是要的，繼續等
          const [left, done, url, seen, from] = await evaluate(`[!window.__old, document.readyState === 'complete' && ${want === 200 ? READY : 'true'}, ...${SEEN_AT}]`).catch(() => [])
          const got = left ? code([url, seen, from]) : 0
          if (got >= 400 && got !== want) throw new Error(`${url} 回 ${got}，應該是 ${want}`)
          if (got === want && done) { if (want === 404) missing.add(url); break }
          if (Date.now() > end) hint(end - 15000)(new Error(`等了 15 秒，${!left ? '沒有換頁' : got === want ? '新的那頁還沒能操作' : `停在 ${url}（${got || '查不到狀態碼'}）`}`))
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
      /** 接走請求：fn({ url, method, headers, type }) 回 { status, headers, body }、'fail'（沒網路）、'hang'（一直不回）或 null（照平常）。
       *  正式站的檔會留在瀏覽器快取裡，拿快取就不會經過這裡：Chrome 從這時起不用快取；Safari 核心關不掉，開過的頁擋不住，那種測試寫 live: ['phone', 'desktop'] */
      route(fn) { route = fn; if (live && engine === 'chrome') { for (const [m, x] of [['Network.enable'], ['Network.setCacheDisabled', { cacheDisabled: true }]]) raw.send(m, x).catch((e) => { if (!shut) logs.push({ level: 'error', text: `kit：關不掉快取，p.route 可能擋不到：${e.message}`, url: '' }) }) } },
      /** 只有本機才成立的一段：if (p.localOnly('擋程式檔')) { … }。測正式站時回 false，最後會列出略過了什麼 */
      localOnly(what) { if (!what) throw new Error('p.localOnly 要寫是哪一段'); if (live) partly.push(what); return !live },
      partly,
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
        const own = logs.filter((e) => (e.level === 'error' || e.level === 'assert' || /hydration/i.test(e.text)) && !mine(e)), bad = raw.sift?.(own) ?? own
        return [...bad.map((e) => `${(e.text || e.say || '').slice(0, 300)}${e.url ? `（${e.url}）` : ''}`), ...(bad.some((e) => /CFNetwork error 3\d\d/.test(e.text)) && unreached(born) ? [unreached(born)] : []), ...loose().map((f) => `多存了一個檔沒有人看：${f.name}（用 p.download 或 p.saved 收下）`), ...unknown.map((u) => `要了沒料到的網址 ${u}：打錯了，或在 site.mjs 的 external、images 寫清楚`)]
      },
      async close() { shut = true; await raw.close().catch(() => {}); empty(dir) },
    }
    return page
  }
  return { open, held: free, async close({ keep = false } = {}) { await b.close().catch(() => {}); if (!keep) free?.() } }
}
