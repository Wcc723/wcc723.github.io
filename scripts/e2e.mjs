// 操作測試（npm run check:e2e）：用真的瀏覽器把主要操作從頭走到尾。先 npm run build；Workers Builds 沒有瀏覽器，所以上線前在本機跑。
//   npm run check:e2e                    全部：Chrome 手機 390、電腦 1280，標了 safari 的再用 Safari 核心跑
//   npm run check:e2e -- 下載             只跑檔名或名稱有「下載」的
//   npm run check:e2e -- --chrome        只跑 Chrome（--safari 只跑 Safari 核心）
//   npm run check:e2e -- --repeat 10     每一項連跑 10 次，看穩不穩
//   npm run check:e2e -- --live          直接測正式站（上線後的檢查），用到假檔的（live: false）略過；live: ['phone'] 是只有這幾種裝置對正式站跑
//   npm run check:e2e -- --pending       跑 scripts/e2e/pending/：還沒修好的問題，現在會失敗是正常的，修好就搬到上一層
//   E2E_DIST=/別的/dist                   測另一份建好的檔，例如修正前的版本
// 測試檔是 scripts/e2e/*.e2e.mjs，匯出一串 { name, path, on, run(p, assert) }：
//   on 預設 ['phone', 'desktop']，最重要的加 'safari'（iPhone 尺寸）；p 有哪些動作看 kit.mjs。
//   每一項跑完另外自動檢查：沒有程式錯誤與 hydration 問題、沒有橫向捲動（messy: true 就不查這兩樣）。
import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DEVICES, DIST as dist, loadWebkit, openBrowser, slot } from './e2e/kit.mjs'
import site from './e2e/site.mjs'

const args = process.argv.slice(2), has = (x) => args.includes(`--${x}`), at = args.indexOf('--repeat')
const repeat = at >= 0 ? Number(args[at + 1]) : 1, words = args.filter((x, i) => !x.startsWith('--') && (at < 0 || i !== at + 1)), live = has('live')
if (!Number.isInteger(repeat) || repeat < 1) { console.error('--repeat 後面要接次數'); process.exit(1) }
const here = fileURLToPath(new URL(has('pending') ? './e2e/pending' : './e2e', import.meta.url))
if (!existsSync(here)) { console.log('沒有等著修的測試（scripts/e2e/pending/ 不存在）'); process.exit(0) }
if (!live && !existsSync(dist)) { console.error(`找不到 ${dist}，先 npm run build`); process.exit(1) }
const jobs = { chrome: [], safari: [] }, whole = [], skipped = [], oldFile = join(here, 'browser.mjs'), oldLive = existsSync(oldFile) && readFileSync(oldFile, 'utf8').includes('E2E_BASE')
if (live) process.env.E2E_BASE ||= site.origin; else delete process.env.E2E_BASE      // 沒寫 --live 就一定測本機
for (const f of readdirSync(here).filter((x) => x.endsWith('.e2e.mjs')).sort()) {
  const { default: list, live: wholeLive = true } = await import(pathToFileURL(join(here, f)).href)
  // 匯出函式的是比較早寫的整支測試，用 browser.mjs 跑。測正式站時 browser.mjs 要認得 E2E_BASE，不然測到的還是本機；不能對線上跑的匯出 live = false
  if (typeof list === 'function') { if (!words.length || words.some((w) => f.includes(w))) (live && !(wholeLive && oldLive) ? skipped.push(f) : whole.push([f, list])); continue }
  for (const c of list) {
    const label = `${f.replace('.e2e.mjs', '')} › ${c.name}`
    if (words.length && !words.some((w) => label.includes(w))) continue
    if (c.on && !c.on.length) throw new Error(`${label} 的 on 是空的，一次都不會跑`)
    if (live && c.live === false) { skipped.push(label); continue }
    // live 也可以寫裝置：這幾種才對正式站跑（要擋檔的，Safari 核心會拿快取，擋不住）
    if (Array.isArray(c.live) ? !c.live.length || c.live.some((d) => !(c.on ?? ['phone', 'desktop']).includes(d)) : ![undefined, true, false].includes(c.live)) throw new Error(`${label} 的 live 要寫 false，或 on 裡有的裝置`)
    const on = c.on ?? ['phone', 'desktop'], use = live && Array.isArray(c.live) ? on.filter((d) => c.live.includes(d)) : on
    if (use.length < on.length) skipped.push(`${label}（${on.filter((d) => !use.includes(d)).join('、')}）`)
    for (const device of use) for (let i = 0; i < repeat; i += 1) jobs[DEVICES[device].engine].push({ ...c, label, device })
  }
}
if (has('chrome')) jobs.safari = []
if (has('safari')) { jobs.chrome = []; whole.length = 0 }
const why = jobs.safari.length ? loadWebkit().why : ''
if (why && has('safari')) { console.error(`Safari 核心跑不了：${why}`); process.exit(1) }
if (!jobs.chrome.length && !jobs.safari.length && !whole.length) { console.error('沒有符合的測試'); process.exit(1) }

// fails 是失敗的項目，faults 是整輪的錯（不屬於哪一項）
const t0 = Date.now(), faults = [], fails = [], passed = new Map(), partly = new Set(), slow = []
/** 跑一項。開頁面到做完合計 60 秒；換瀏覽器的時間不算在內 */
async function one(job, take) {
  const t = Date.now(), busy = new Map(); let p = null, done = null, end = 0, timer, ok = false
  try {
    ({ page: p, done, end } = await take(job))
    const tooLong = () => new Error(`一項跑了 60 秒還沒完，停在：${[...busy.values()].map(([k]) => k).join('、') || '測試自己的步驟'}`)
    // 先掛計時器再跑；測試自己算很久時計時器插不進來，所以做完再看一次時間
    await Promise.race([new Promise((_, no) => { timer = setTimeout(() => no(tooLong()), end - Date.now()) }), (async () => {
      const mine = watched(p, busy)
      if (job.before) await job.before(mine)
      if (job.path) await mine.go(job.path)
      await job.run(mine, assert)
      if (busy.size) throw new Error(`測試跑完了，還有動作沒做完（少了 await）：${[...busy.values()].map(([k]) => k).join('、')}`)
      if (!job.messy) {
        await sleep(150)      // 最後一下按完晚一點才出的錯也算
        assert.deepEqual(await mine.wide(), [], '頁面橫向捲動')
        assert.deepEqual(p.problems(), [], '頁面有錯')      // 最後才看，量的時候出的錯也算
      }
      if (Date.now() > end) throw tooLong()
    })()])
    ok = true; for (const x of p.partly) partly.add(`${job.label}：${x}`)
  } catch (e) {
    if (e.unrun) { unrun.push(name(job)); return }      // 瀏覽器重開不了，輪不到它
    if (!p) unopened += 1
    for (const [, q] of busy.values()) q.catch(() => {})      // 這一項已經算失敗，剩下的動作晚點再出錯不要多算一次
    let shot = ''
    try { const dir = join(tmpdir(), 'casper-e2e-fail'); mkdirSync(dir, { recursive: true }); shot = join(dir, `${job.label.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60)}-${job.device}-${fails.length}.jpg`); writeFileSync(shot, await Promise.race([p.shot(), new Promise((_, no) => { setTimeout(no, 5000) })])) } catch { shot = '' }
    const lines = (e.stack ?? String(e)).split('\n'), mine = lines.filter((l) => /\.e2e\.mjs/.test(l)).slice(0, 2)
    fails.push(job); console.error(`✗ ${name(job)}\n    ${lines.filter((l) => !/^\s+at /.test(l)).join('\n    ').slice(0, 900)}\n${mine.join('\n')}${p?.logs.length ? `\n    頁面紀錄：${p.logs.slice(-3).map((l) => l.text.slice(0, 160)).join(' | ')}` : ''}${shot ? `\n    截圖：${shot}` : ''}`)
  } finally {
    clearTimeout(timer)
    // Safari 核心關頁面也有上限：關不掉就算這一項失敗，而且一定要把使用數還回去，不然換瀏覽器會一直等
    const shut = await Promise.race([Promise.resolve(p?.close()).then(() => '', (e) => `關頁面出錯：${e.message}`), ...(DEVICES[job.device].engine === 'safari' ? [sleep(10000).then(() => '關頁面 10 秒沒有回應')] : [])])
    done?.(); if (p) slow.push([Date.now() - t, name(job)])
    if (shut && ok) { fails.push(job); console.error(`✗ ${name(job)}\n    ${shut}`) }
    else if (ok) { const k = passed.get(job.label) ?? new Map(); k.set(job.device, (k.get(job.device) ?? 0) + 1); passed.set(job.label, k) }
  }
}
const name = (job) => `${job.label}（${job.device}）`, sleep = (ms) => new Promise((r) => { setTimeout(r, ms) })
/** 換過幾次瀏覽器、幾次連頁面都沒開成。只有「開空白分頁」20 秒沒回應才換（kit 標 stuck，網站都還沒載入），每一項最多一次，那一項從頭跑；載入之後的失敗一律不重試（總管 2026-12-24 核可） */
let swaps = 0, unopened = 0
const unrun = []
const HISTORY = join(tmpdir(), 'casper-e2e-reopen.txt')
const fault = (m) => { faults.push(m); console.error(`✗ ${m}`) }
/** Safari 核心大約幾百次會自己卡一次；常常卡才是有頁面把它拖住。跑整套（不是 --repeat、沒有挑字）時記下這輪有沒有換過，最近 5 輪有 3 輪換過就算錯 */
function noteRound() {
  if (at >= 0 || words.length || !jobs.safari.length) return
  try {
    // 先寫再讀：同時跑的幾輪也互相算得到
    const key = `${site.origin}${site.base ?? ''}`; appendFileSync(HISTORY, `${new Date().toISOString()}\t${key}\t${swaps}\n`)
    const n = readFileSync(HISTORY, 'utf8').split('\n').map((x) => x.split('\t')).filter(([, k]) => k === key).slice(-5).filter(([, , k]) => Number(k) > 0).length
    if (swaps && n > 2) fault(`最近 5 輪整套有 ${n} 輪瀏覽器卡住：可能有頁面把它拖住，當成網站的問題查，看上面 ↻ 那幾行前後跑的是哪幾項（紀錄在 ${HISTORY}，查清楚再清掉這一站的行）`)
  } catch (e) { fault(`瀏覽器卡住的紀錄寫不進 ${HISTORY}：${e.message}`) }
}
async function engine(kind, list, width) {
  if (!list.length) return
  const opts = { dist, site, live }, queue = [...list], users = new Map(); let b = await openBrowser(kind, opts), changing = null, last = ''
  /** 等別的頁做完、關掉舊的，再開新的，名額不會多占一個。同時卡住的只換一次 */
  const change = (bad) => (b !== bad ? changing : (b = null, changing = (async () => {
    while (users.get(bad)) await sleep(50); await bad.close({ keep: true })
    try { b = await openBrowser(kind, { ...opts, fresh: true, held: bad.held }) } catch (e) { fault(`瀏覽器重開失敗，後面的沒有跑：${e.message}`); throw Object.assign(e, { unrun: true }) }
    swaps += 1; if (swaps === 3) fault('這一輪換了超過 2 次瀏覽器：電腦或瀏覽器有問題，這次的結果不算')
  })()))
  async function take(job) {
    for (let again = false; ; again = true) {
      do await changing; while (!b)
      const use = b, prev = last, began = Date.now(), done = () => users.set(use, users.get(use) - 1); users.set(use, (users.get(use) ?? 0) + 1)
      let timer, late = false
      try {
        const opening = use.open(job.device, { reducedMotion: job.reducedMotion }); opening.then((x) => late && x.close(), () => {})
        return { page: await Promise.race([opening, new Promise((_, no) => { timer = setTimeout(() => { late = true; no(new Error('開頁面 60 秒沒有回應')) }, 60000) })]), done, end: began + 60000 }
      } catch (e) {
        done(); if (!e.stuck || again) throw e
        if (b === use) console.log(`↻ 瀏覽器開空白分頁 20 秒沒有回應，換一個新的：輪到 ${name(job)}，前一個跑完的是 ${prev || '（還沒有）'}`); await change(use)
      } finally { clearTimeout(timer) }
    }
  }
  await Promise.all(Array.from({ length: width }, async () => { for (let j = queue.shift(); j; j = queue.shift()) { await one(j, take); last = name(j) } }))
  await b?.close()
}
async function wholeFiles() {
  if (!whole.length) return
  const { openBrowser: old } = await import('./e2e/browser.mjs'), queue = Array.from({ length: repeat }, () => whole).flat()
  await Promise.all([1, 2, 3].map(async () => {
    for (let x = queue.shift(); x; x = queue.shift()) {
      const [f, run] = x, lines = [], free = await slot(), t = Date.now(); let b = null
      try { b = await old({ dist }); let timer; await Promise.race([run({ browser: b, assert, log: (m) => lines.push(`  ${m}`) }), new Promise((_, no) => { timer = setTimeout(() => no(new Error('跑了 10 分鐘還沒完')), 600000) })]).finally(() => clearTimeout(timer)); console.log([`✓ ${f}（${((Date.now() - t) / 1000).toFixed(1)} 秒）`, ...(repeat > 1 ? [] : lines)].join('\n')) }
      catch (e) { fails.push(f); console.error([`✗ ${f}：${e.stack ?? e.message}`, ...lines].join('\n')) } finally { await b?.close(); free(); slow.push([Date.now() - t, f]) }
    }
  }))
}
// 測試裡沒有人等的動作後來才出錯：算一項失敗，其他的照樣跑完
/** 記下每個還沒做完的動作：頁面一關，沒 await 的動作就不會再回報，錯了也看不到 */
function watched(p, busy) {
  return new Proxy(p, { get(o, k) {
    const f = o[k]; if (k === 'raw' && f) return watched(f, busy)
    if (typeof f !== 'function') return f
    return (...a) => { const r = f.apply(o, a); if (typeof r?.then !== 'function') return r; const id = {}, q = r.finally(() => busy.delete(id)); busy.set(id, [String(k), q]); return q }
  } })
}
process.on('unhandledRejection', (e) => fault(`測試裡有沒 await 的動作出錯：${e?.stack ?? e}`))
// 用 on 不用 once：npm run 會把同一個 Ctrl+C 再轉送一次，只接一次的話，第二次會把程式砍在收資料夾的中間
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { process.exit(130) })

console.log(live ? `測正式站 ${site.origin}` : `測 ${dist}（${Math.round((Date.now() - statSync(dist).mtimeMs) / 60000)} 分鐘前建的）`)
await Promise.all([wholeFiles(), engine('chrome', jobs.chrome, 5)])
if (!why) { await engine('safari', jobs.safari, 3); noteRound() }
await new Promise((r) => { setTimeout(r, 200) })      // 等沒 await 的動作把錯丟出來，才算總數
for (const [label, k] of passed) console.log(`✓ ${label}（${[...k].map(([d, n]) => (repeat > 1 ? `${d} ${n}/${repeat}` : d)).join('、')}）`)
if (unrun.length) console.error(`✗ 沒跑到 ${unrun.length} 次：${unrun.join('、')}`)
if (skipped.length) console.log(`略過 ${skipped.length} 項（要用假檔，不能對正式站跑）：${skipped.join('、')}`)
if (partly.size) console.log(`${partly.size} 段只在本機跑，這次沒有測到：${[...partly].join('、')}`)
if (why) console.error(`✗ Safari 核心的 ${jobs.safari.length} 項沒跑：${why}\n  這台真的沒有的話，用 --chrome 明講只跑 Chrome`)
if (has('slow')) for (const [ms, l] of slow.sort((a, b) => b[0] - a[0]).slice(0, 10)) console.log(`  ${(ms / 1000).toFixed(1)}s ${l}`)
const bad = [fails.length && `${fails.length} 項失敗`, faults.length && `整輪的錯 ${faults.length} 個`, unrun.length && `沒跑到 ${unrun.length} 次`, why && '有沒跑到的'].filter(Boolean)
console.log(`${bad.length ? `✗ ${bad.join('、')}` : '✓ 全過'}：跑了 ${slow.length} 次${unopened ? `、${unopened} 次連頁面都沒開成` : ''}，${Math.round((Date.now() - t0) / 1000)} 秒${jobs.safari.length ? `，瀏覽器重開 ${swaps} 次` : ''}`)
// 明確結束：瀏覽器的子程序偶爾還握著輸出的管線
process.exit(bad.length ? 1 : 0)
