#!/usr/bin/env node
// 文章圖片的縮小版（站長 2026-12-24「圖片或各項資源一定要壓縮」）。
// 原圖不動、網址不換：文章的 <img src>、og:image、JSON-LD 照舊用原圖，瀏覽器改載 srcset 裡的 WebP。
//   1) 掃全部文章：列表卡片的封面（cards.mjs 的 cardCover）與內文圖。只處理自己的圖（OWN_HOSTS）
//   2) 封面裁成 336×210（卡片 168×105 的兩倍）；內文圖縮到寬 1440 以內，省不到三成或 20 KB 就不做
//   3) 上傳到 R2 的 variants/<內容雜湊>-<用途>.webp（檔名帶雜湊，不會蓋到別的檔），逐一用公開網址確認拿得到
//   4) 寫進 source/.vitepress/lib/image-variants.json（原圖的寬高、縮小版的 key）。已經在裡面的不重做
//
// 用法：npm run images:variants [-- --dry-run] [-- --out <資料夾>]
//   --dry-run 只產檔、印省多少，不上傳也不寫 json。--out 把縮小版留在那個資料夾（放大檢查用）
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { cardCover } from '../source/.vitepress/lib/cards.mjs'
import { MANIFEST_FILE, OWN_HOSTS, PUBLIC_BASE, isOwnImage, postImages } from '../source/.vitepress/lib/image-variants.mjs'
import { loadPosts } from '../source/.vitepress/lib/posts.mjs'
import { ROOT, getBucket, getConfig, hasS3Creds, makeClient, putObject, runPool, wranglerPut } from './lib/r2.mjs'
import { reserveR2 } from './lib/r2-budget.mjs'

export const CARD = { w: 336, h: 210 }
export const BODY_MAX = 1440
const MIN_SAVE = 20 * 1024

/** 內文圖要不要換：至少省 20 KB，而且至少省三成 */
export const worthIt = (before, after) => before - after >= MIN_SAVE && after <= before * 0.7

/** 一張原圖的縮小版。截圖（PNG）有損與無損都試，無損沒有比較大就用無損，字最清楚 */
export async function makeVariants(buf, { card = false, body = false } = {}) {
  const meta = await sharp(buf).metadata()
  const turned = (meta.orientation ?? 1) >= 5
  const out = { w: turned ? meta.height : meta.width, h: turned ? meta.width : meta.height }
  if ((meta.pages ?? 1) > 1 || meta.format === 'svg') return out // 動圖與向量圖照舊用原圖
  if (card) {
    const small = await sharp(buf).rotate().resize({ width: CARD.w, height: CARD.h, fit: 'cover' }).webp({ quality: 82, smartSubsample: true, effort: 6 }).toBuffer()
    if (small.length < buf.length) out.card = small
  }
  if (body) {
    const base = () => sharp(buf).rotate().resize({ width: BODY_MAX, withoutEnlargement: true })
    let best = await base().webp({ quality: 85, smartSubsample: true, effort: 6 }).toBuffer()
    if (meta.format === 'png') {
      const exact = await base().webp({ lossless: true, effort: 6 }).toBuffer()
      if (exact.length <= best.length) best = exact
    }
    if (worthIt(buf.length, best.length)) out.body = best
  }
  return out
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const at = args.indexOf('--out')
  const outDir = at === -1 ? mkdtempSync(path.join(os.tmpdir(), 'image-variants-')) : path.resolve(args[at + 1])
  mkdirSync(outDir, { recursive: true })
  const manifest = JSON.parse(readFileSync(MANIFEST_FILE, 'utf8'))
  const todo = new Map()
  const want = (url, kind) => {
    if (!isOwnImage(url) || (manifest.images[url] && (kind !== 'card' || manifest.images[url].asCard))) return
    todo.set(url, { ...todo.get(url), url, [kind]: true })
  }
  for (const post of loadPosts(path.join(ROOT, 'source'))) {
    const cover = cardCover(post)
    if (cover) want(cover, 'card')
    for (const url of postImages(post)) want(url, 'body')
  }
  console.log(`要處理 ${todo.size} 張（只處理 ${OWN_HOSTS.join('、')}）`)
  const failed = []
  const files = new Map()
  const done = {}
  const sum = { card: [0, 0, 0], body: [0, 0, 0] }
  await runPool([...todo.values()], 8, async (it) => {
    try {
      const res = await fetch(it.url, { signal: AbortSignal.timeout(60000) })
      if (res.status === 403 || res.status === 404) done[it.url] = { gone: res.status }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const buf = Buffer.from(await res.arrayBuffer())
      const prev = manifest.images[it.url]
      const v = await makeVariants(buf, it)
      const row = { ...prev, w: v.w, h: v.h }
      if (it.card) row.asCard = true
      for (const kind of ['card', 'body']) {
        if (!v[kind]) continue
        const key = `variants/${createHash('sha256').update(v[kind]).digest('hex').slice(0, 16)}-${kind}.webp`
        writeFileSync(path.join(outDir, path.basename(key)), v[kind])
        files.set(key, path.join(outDir, path.basename(key)))
        row[kind] = key
        sum[kind][0]++; sum[kind][1] += buf.length; sum[kind][2] += v[kind].length
      }
      done[it.url] = row
    } catch (e) { failed.push(`${it.url}：${e.message}`) }
  })
  const mb = (n) => (n / 1048576).toFixed(1)
  for (const [k, [n, a, b]] of Object.entries(sum)) console.log(`${k === 'card' ? '卡片封面' : '內文圖'}：${n} 張，${mb(a)} MB → ${mb(b)} MB`)
  for (const f of failed) console.log(`讀不到，照舊用原圖：${f}`)
  console.log(`縮小版放在 ${outDir}`)
  if (dryRun) return

  const s3 = hasS3Creds() ? { cfg: getConfig() } : null
  if (s3) s3.conn = await makeClient(s3.cfg)
  const publicOk = async (key, file) => {
    const r = await fetch(`${PUBLIC_BASE}/${key}`, { cache: 'no-store' }).catch(() => null)
    return Boolean(r?.ok) && Buffer.from(await r.arrayBuffer()).equals(readFileSync(file))
  }
  // 每天上限（站長 2026-12-24，每天 800 MB）：放不下會丟錯，一張都不傳
  const budget = await reserveR2({ bucket: s3 ? s3.cfg.bucket : getBucket(), bytes: [...files.values()].reduce((t, f) => t + statSync(f).size, 0), files: files.size, label: `部落格縮圖 ${files.size} 張` })
  const bad = new Set()
  let n = 0
  await runPool([...files], 8, async ([key, file]) => {
    try {
      budget.started(statSync(file).size)
      if (s3) await putObject(s3.conn, s3.cfg, key, readFileSync(file))
      else await wranglerPut(getBucket(), key, file)
      if (!(await publicOk(key, file))) throw new Error('公開網址拿到的內容不一樣')
    } catch (e) { bad.add(key); console.log(`上傳失敗 ${key}：${e.message}`) }
    if (++n % 100 === 0) console.log(`上傳 ${n} / ${files.size}`)
  })
  budget.finish()
  for (const [url, row] of Object.entries(done)) if (!bad.has(row.card) && !bad.has(row.body)) manifest.images[url] = row
  manifest.images = Object.fromEntries(Object.entries(manifest.images).sort(([a], [b]) => (a < b ? -1 : 1)))
  const lines = Object.entries(manifest.images).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
  writeFileSync(MANIFEST_FILE, `{\n  "note": ${JSON.stringify(manifest.note)},\n  "images": {\n${lines.join(',\n')}\n  }\n}\n`)
  console.log(`上傳 ${files.size - bad.size} 個，失敗 ${bad.size} 個，寫好 ${path.relative(ROOT, MANIFEST_FILE)}`)
  if (bad.size) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === new URL(`file://${encodeURI(path.resolve(process.argv[1]))}`).href) await main()
