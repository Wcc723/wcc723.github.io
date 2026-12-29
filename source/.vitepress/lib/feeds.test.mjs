import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { atomXml, buildFeeds, contentJson, isNoindex, sitemapIndexXml, sitemapTransformItems, taipeiIso } from './feeds.mjs'
import { listUrls, siteIndex } from './pagedata.mjs'
import { SITE_URL } from './posts.mjs'
import { SOURCE_DIR, readBaseline } from './test-fixture.mjs'
import { TITLE_EXPECTED, expectedTitle } from '../../../scripts/audit-build.mjs'

/** 基準的 atom，改過標題的那幾篇（TITLE_EXPECTED）換成新標題 */
const atomBase = () => readBaseline('atom.xml').replace(/<entry>[\s\S]*?<\/entry>/g, (entry) => {
  const e = TITLE_EXPECTED.find((x) => entry.includes(`<id>https://www.casper.tw${x.url}</id>`))
  return e ? entry.replace(`<title>${e.from}</title>`, () => `<title>${e.title}</title>`) : entry
})
// 內容更正過的文章，凍結的 Hexo 摘要（多半是切到一半的 <iframe>）不再用，改成純文字，各少 3 行。整段寫死，差一個字就失敗
const PLAIN_SUMMARY = [
  ['/development/2023/09/26/newebay/', '這是鐵人賽相關文章，可以搭配影片一起看 藍新金流官方正式網站： https://www.newebpay.com/ 藍新金流測試站： https://cwww.newebpay.com/ 完整範例程式碼： GitHub Wcc723/nodeironmansample2023 a…'],
  ['/development/2023/09/28/aws-s3/', '這是鐵人賽相關文章，可以搭配影片一起看 AWS S3 是雲端靜態檔案的儲存服務，簡單來說就是能夠把圖片、影片等上傳後不太會更動的檔案進行上傳，接下來用戶在觀看時，就能夠直接存取這些檔案。 而這個服務僅會作為靜態檔案儲存使用，因此在價格上會相對直接將檔案存到虛擬主機來得低上許多，本…'],
  ['/development/2023/09/29/fireabase-storage/', '這是鐵人賽相關文章，可以搭配影片一起看 我很喜歡使用 Firebase Storage，相對於 AWS S3 來說，Firebase Storage 的設定、管理更加容易，而且還有提供每日免費額度，相當適合小型專案使用，而我的 Blog 圖片來說，絕大部分也都是上傳到 Fireb…'],
  ['/development/2023/10/03/unbuntu-and-pm2/', '這是鐵人賽相關文章，可以搭配影片一起看 本篇文章會介紹如何「租賃虛擬主機，並且部署 Node.js 服務」，因為會從零開始建置，因此本篇文章會包含以下文章： 1. Ubuntu 環境建置：主要是準備 Node.js 及 PM2 環境 2. 專案建置：在此會部署 Node.js 服…'],
  ['/development/2023/10/04/nodejs-github-action/', '這是鐵人賽相關文章，可以搭配影片一起看 本篇文章會介紹如何「使用 GitHub Action 部署專案至虛擬主機上」，虛擬主機會使用 PM2 來進行管理，整個流程與業界實戰會略有落差，主要是作為 “基礎知識” 理解所使用，實戰中還是多利用 Docker 容器化來進行管理： 1. …'],
  ['/development/2023/10/08/ubuntu-docker/', '這是鐵人賽相關文章，可以搭配影片一起看 本篇文章會介紹如何「如何在 Ubuntu 環境上加入 Docker 環境，並且部署 Node.js 專案」，建議對於指令操作有基本的經驗，以下是本文包含的流程： 1. 在 Ubuntu 上安裝 Docker 環境 2. 本地端上傳 Dock…'],
  ['/development/2023/10/14/traefik/', '這是鐵人賽相關文章，可以搭配影片一起看 本篇文章會介紹如何「如何在 Ubuntu 環境上加入 Traefik 工具，並且搭配 Cloudflare 進行多應用配置」，建議對於 Docker、Ubuntu 指令有基本的經驗，以下是本文包含的流程： 1. 在 Ubuntu 上安裝 T…'],
  ['/development/2023/10/07/docker-container/', '帶你為 Node.js 專案撰寫 Dockerfile 與 .dockerignore，釐清 RUN 與 CMD 差異，建立 Docker Image、對應 port 並啟動容器，最後補充容器化概念與 Docker 常見指令。'],
  ['/development/2021/09/17/resume-skills/', '履歷中的「技能」描述是個人專業技能的主述，徵才單位會透過其內容理解求職者的能力，更重要的是透過字詞中分析對於技能的掌握深度，如果沒有善加利用，可能會造成： 資深開發者：但沒有透過履歷展現出應有的深度 新手開發者：錯誤的內容呈現，導致連面試的機會都沒有 本篇僅針對履歷中的「技能」描…'],
]
const srcDir = SOURCE_DIR
const index = siteIndex(srcDir)

// README 的預期差異：只差大小寫的標籤合併成小寫；css 分類的網址改成大寫
const MERGED = new Set(['Sass', 'Bootstrap', 'Vue'])
// Hexo 資料庫的標籤順序有 2 篇重現不了（2026-07-09 改過 front matter 後重建的順序），其餘 362 篇相同
test('taipeiIso：檔名日期是台北 00:00', () => {
  assert.equal(taipeiIso('2026-10-05'), '2026-10-04T16:00:00.000Z')
})

test('atom.xml：跟基準逐行比對，只差 generator、<updated> 和合併成小寫的 Vue 標籤', () => {
  const ours = atomXml(srcDir).split('\n')
  let xml = atomBase()
  for (const [url, text] of PLAIN_SUMMARY) {
    const old = new RegExp(`(<id>https://www\\.casper\\.tw${url}</id>(?:(?!</entry>)[\\s\\S])*?)    <summary>\\n[\\s\\S]*?</summary>`)
    assert.match(xml, old, url)
    xml = xml.replace(old, (_, head) => `${head}    <summary>${text}</summary>`)
  }
  const base = xml.split('\n')
  assert.equal(ours.length, base.length)
  const diffs = []
  for (let i = 0; i < base.length; i++) {
    if (ours[i] === base[i]) continue
    if (/<generator /.test(base[i]) && ours[i] === '  <generator uri="https://vitepress.dev/">VitePress</generator>') continue
    if (/<updated>/.test(base[i]) && /^\s*<updated>\d{4}-\d{2}-\d{2}T16:00:00\.000Z<\/updated>$/.test(ours[i])) continue
    if (ours[i] === base[i].replace(/"(Sass|Bootstrap|Vue)"/, (_, t) => `"${t.toLowerCase()}"`).replace(/\/tags\/(Sass|Bootstrap|Vue)\//, (_, t) => `/tags/${t.toLowerCase()}/`)) continue
    diffs.push(`${i + 1}：\n- ${base[i]}\n+ ${ours[i]}`)
  }
  assert.deepEqual(diffs, [])
})

test('atom.xml：20 筆的 <id>、<link>、<published> 跟基準逐字相同；<updated> 是 updated 或發布日', () => {
  const pick = (xml, tag) => [...xml.matchAll(new RegExp(`    <${tag}[^>]*?>?([^<]*)(?:</${tag}>)?`, 'g'))].map((m) => m[0])
  const ours = atomXml(srcDir)
  const base = atomBase()
  assert.equal((ours.match(/<entry>/g) ?? []).length, 20)
  for (const tag of ['id', 'link', 'published', 'title']) assert.deepEqual(pick(ours, tag), pick(base, tag), tag)
  const nvm = ours.match(/<id>https:\/\/www\.casper\.tw\/development\/2022\/01\/10\/install-nvm\/<\/id>[\s\S]*?<updated>([^<]+)<\/updated>/)[1]
  assert.equal(nvm, '2026-12-30T16:00:00.000Z') // updated: 2026-12-31
  const top = ours.match(/<updated>([^<]+)<\/updated>/)[1]
  assert.equal(top, taipeiIso(index.posts.slice(0, 20).map((p) => p.updated || p.date).sort().at(-1)))
})

test('content.json：364 筆、欄位與順序相同（含標籤順序），差異只有 css 分類網址與合併成小寫的標籤名稱', () => {
  const ours = JSON.parse(contentJson(srcDir))
  const base = JSON.parse(readBaseline('content.json'))
  assert.equal(ours.length, 364)
  const counts = { cssPermalink: 0, mergedTags: 0 }
  const diffs = []
  for (let i = 0; i < base.length; i++) {
    const a = ours[i]
    const b = base[i]
    assert.deepEqual(Object.keys(a), Object.keys(b))
    for (const k of ['title', 'date', 'path']) if (a[k] !== (k === 'title' ? expectedTitle(`/${b.path}`, b.title) : b[k])) diffs.push(`${b.path} ${k}`)
    const bc = b.categories.map((c) => (c.name === 'css' ? { ...c, permalink: `${SITE_URL}/categories/CSS/` } : c))
    if (JSON.stringify(a.categories) !== JSON.stringify(b.categories)) counts.cssPermalink++
    if (JSON.stringify(a.categories) !== JSON.stringify(bc)) diffs.push(`${b.path} categories`)
    const lower = (t) => (MERGED.has(t.name) ? { name: t.name.toLowerCase(), slug: t.slug.toLowerCase(), permalink: t.permalink.replace(/\/tags\/\w+\/$/, (s) => s.toLowerCase()) } : t)
    const bt = b.tags.map(lower)
    const key = (t) => JSON.stringify(t)
    if (JSON.stringify(a.tags.map(key).sort()) !== JSON.stringify(bt.map(key).sort())) diffs.push(`${b.path} tags`)
    else if (JSON.stringify(a.tags) !== JSON.stringify(bt)) diffs.push(`${b.path} tag order`)
    else if (b.tags.some((t) => MERGED.has(t.name))) counts.mergedTags++
  }
  assert.deepEqual(diffs, [])
  assert.deepEqual(counts, { cssPermalink: 98, mergedTags: 17 })
})

// VitePress 的 sitemap item：siteConfig.pages 經 rewrites 後去掉 index.md 與 .md（cleanUrls），首頁是空字串
function vitepressItems() {
  const pages = [...listUrls(srcDir), ...index.posts.map((p) => p.url), '/about/', '/about/hexschool-traning', '/privacy/', '/contact/', '/terms/', '/404']
  return pages.map((u) => ({ url: u.slice(1), lastmod: undefined }))
}

test('sitemap：網址集合 = 基準減 3 個大寫標籤、css 換成 CSS，再加 /categories/、/privacy/、/contact/、/terms/', () => {
  const items = sitemapTransformItems(srcDir)(vitepressItems())
  const ours = items.map((it) => new URL(it.url, SITE_URL).toString())
  assert.equal(new Set(ours).size, ours.length, '沒有重複')
  const base = [...readBaseline('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  const upper = ['/tags/Sass/', '/tags/Bootstrap/', '/tags/Vue/'].map((u) => SITE_URL + u)
  const expected = new Set(base.filter((u) => !upper.includes(u)).map((u) => (u === `${SITE_URL}/categories/css/` ? `${SITE_URL}/categories/CSS/` : u)))
  for (const u of ['/categories/', '/privacy/', '/contact/', '/terms/']) expected.add(SITE_URL + u)
  assert.equal(expected.size, 469)
  assert.deepEqual([...ours].sort(), [...expected].sort())
  // 網址格式跟 canonical（toAbsolute）一致：中文 percent-encode
  assert.ok(ours.includes(`${SITE_URL}/tags/%E8%B3%87%E5%AE%89/`))
  assert.ok(ours.includes(`${SITE_URL}/about/hexschool-traning`))
})

test('sitemap：lastmod 文章用 updated 或檔名日期，列表頁不寫；首頁排第一、文章新到舊', () => {
  const items = sitemapTransformItems(srcDir)(vitepressItems())
  const by = new Map(items.map((it) => [it.url, it]))
  assert.equal(items[0].url, '')
  assert.equal(items[1].url, index.posts[0].url.slice(1))
  assert.equal(by.get('development/2022/01/10/install-nvm/').lastmod, '2026-12-31')
  assert.equal(by.get('development/2026/10/05/security-habits/').lastmod, '2026-10-05')
  for (const u of ['', 'categories/', 'categories/CSS/', 'tags/', 'tags/css/']) assert.ok(!('lastmod' in by.get(u)), u)
  for (const p of index.posts) assert.equal(by.get(p.url.slice(1)).lastmod, p.updated || p.date)
})

test('sitemap：noindex 的頁不列', () => {
  assert.equal(isNoindex({ noindex: true }), true)
  assert.equal(isNoindex({ robots: 'noindex, follow' }), true)
  assert.equal(isNoindex({ head: [['meta', { name: 'robots', content: 'noindex' }]] }), true)
  assert.equal(isNoindex({ head: [['meta', { name: 'description', content: 'noindex' }]] }), false)
  assert.equal(isNoindex(null), false)
})

test('buildFeeds：寫進 outDir 的 atom.xml 與 content.json', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'casper-feeds-'))
  try {
    await buildFeeds({ outDir }, srcDir)
    assert.equal(fs.readFileSync(path.join(outDir, 'atom.xml'), 'utf8'), atomXml(srcDir))
    assert.equal(JSON.parse(fs.readFileSync(path.join(outDir, 'content.json'), 'utf8')).length, 364)
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
})

test('sitemap：外語首頁沒有 lastmod，VitePress 加的 xhtml:link（links）一律拿掉，/404 不列（主站首頁規格 D.8）', () => {
  const links = [{ lang: 'en', url: 'en/' }, { lang: 'ja', url: 'ja/' }]
  const items = sitemapTransformItems(srcDir)([
    { url: '', links },
    { url: 'en/', lastmod: '2026-11-04', links },
    { url: 'ja/', lastmod: '2026-11-04', links },
    { url: 'development/2022/01/10/install-nvm/', links },
    { url: '404', links },
    { url: '404.html' },
  ])
  assert.deepEqual(items.map((it) => it.url), ['', 'development/2022/01/10/install-nvm/', 'en/', 'ja/'])
  for (const it of items) assert.ok(!('links' in it), it.url)
  assert.deepEqual(items.filter((it) => /^(en|ja)\/$/.test(it.url)), [{ url: 'en/' }, { url: 'ja/' }])
  assert.equal(items[1].lastmod, '2026-12-31')
})

test('atom.xml 與 content.json 只有文章，不收外語首頁', () => {
  const atom = atomXml(srcDir)
  const content = JSON.stringify(contentJson(srcDir))
  for (const code of ['en', 'zh-cn', 'ja', 'ko', 'de', 'es']) {
    const u = `${SITE_URL}/${code}/`
    assert.ok(!atom.includes(`"${u}"`) && !atom.includes(`>${u}<`), code)
    assert.ok(!content.includes(`"${u}"`) && !content.includes(`"/${code}/"`), code)
  }
})

test('sitemapIndexXml（P3）：部落格的 /sitemap.xml 在第一個，接著 tools.json 每支工具的 /<slug>/sitemap.xml，最後是不在 tools.json 的 site-policies；0 支時是部落格加 site-policies；slug 不對就丟錯', () => {
  const xml = sitemapIndexXml({ tools: [{ slug: 'sound-effects' }, { slug: 'lucky-draw' }] })
  assert.equal(xml, [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <sitemap><loc>https://www.casper.tw/sitemap.xml</loc></sitemap>',
    '  <sitemap><loc>https://www.casper.tw/sound-effects/sitemap.xml</loc></sitemap>',
    '  <sitemap><loc>https://www.casper.tw/lucky-draw/sitemap.xml</loc></sitemap>',
    // 不在 tools.json、有自己 sitemap 的 Worker（UNLISTED_SITEMAPS，2026-11-16 補）
    '  <sitemap><loc>https://www.casper.tw/site-policies/sitemap.xml</loc></sitemap>',
    '</sitemapindex>',
    '',
  ].join('\n'))
  assert.equal([...sitemapIndexXml({ tools: [] }).matchAll(/<loc>/g)].length, 2)
  assert.equal([...sitemapIndexXml({}).matchAll(/<loc>/g)].length, 2)
  assert.throws(() => sitemapIndexXml({ tools: [{ slug: '../x' }] }), /slug 不對/)
})

test('sitemapIndexXml：有 host 的子網域工具（決策 0015）不列，它的 sitemap 在自己的主機上；其他工具照 tools.json 的順序', () => {
  const xml = sitemapIndexXml({ tools: [{ slug: 'sound-effects' }, { slug: 'illustrations', host: 'illustrations.casper.tw' }, { slug: 'free-music' }] })
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  assert.deepEqual(locs, [
    'https://www.casper.tw/sitemap.xml',
    'https://www.casper.tw/sound-effects/sitemap.xml',
    'https://www.casper.tw/free-music/sitemap.xml',
    'https://www.casper.tw/site-policies/sitemap.xml',
  ])
  assert.ok(!xml.includes('illustrations'))
  // 只有子網域工具時跟 0 支一樣：部落格加 site-policies
  assert.equal([...sitemapIndexXml({ tools: [{ slug: 'illustrations', host: 'illustrations.casper.tw' }] }).matchAll(/<loc>/g)].length, 2)
  // slug 照樣驗
  assert.throws(() => sitemapIndexXml({ tools: [{ slug: '../x', host: 'x.casper.tw' }] }), /slug 不對/)
})
