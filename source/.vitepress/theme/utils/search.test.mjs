import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildPostIndex, buildSiteToolIndex, buildToolIndex, searchIndex, highlightParts } from './search.mjs'

const baselineJson = fileURLToPath(new URL('../../../../baseline/hexo-2026-11-03/content.json', import.meta.url))

test('buildPostIndex：讀 Hexo 的 content.json 格式', () => {
  const idx = buildPostIndex([
    {
      title: '資安習慣養成',
      date: '2026-10-04T16:00:00.000Z',
      path: 'development/2026/10/05/security-habits/',
      categories: [{ name: 'development', slug: 'development' }],
      tags: [{ name: 'develop' }, { name: '資安' }]
    }
  ])
  assert.equal(idx.length, 1)
  assert.equal(idx[0].url, '/development/2026/10/05/security-habits/')
  assert.equal(idx[0].date, '2026-10-05', '日期從網址取，不用 UTC 的 date')
  assert.equal(idx[0].category, 'development')
  assert.ok(idx[0].hay.includes('資安'))
})

test('buildPostIndex：也接受 { posts: [] } 和奇怪的輸入', () => {
  assert.equal(buildPostIndex({ posts: [{ title: 'a', path: '/x/' }] })[0].url, '/x/')
  assert.deepEqual(buildPostIndex(null), [])
  assert.deepEqual(buildPostIndex({}), [])
})

test('基準的 content.json 364 篇都能建索引，網址都以 / 開頭', { skip: !fs.existsSync(baselineJson) }, () => {
  const idx = buildPostIndex(JSON.parse(fs.readFileSync(baselineJson, 'utf8')))
  assert.equal(idx.length, 364)
  assert.ok(idx.every((e) => e.url.startsWith('/') && e.url.endsWith('/')))
  assert.ok(idx.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date)))
  const hits = searchIndex(idx, 'nvm')
  assert.ok(hits.some((e) => e.url === '/development/2022/01/10/install-nvm/'))
  assert.ok(idx.some((e) => e.url === '/javascript/2019/03/18/JS-THIS/'), '大寫網址照舊')
})

test('searchIndex：每個詞都要出現，比對標題、分類、標籤，不分大小寫', () => {
  const idx = buildPostIndex([
    { title: 'CSS Flex 圖解', path: 'css/2017/07/21/css-flex/', categories: ['css'], tags: ['flex'] },
    { title: 'Vue 入門', path: 'vue/2020/01/01/vue/', categories: ['vue'], tags: ['javascript'] }
  ])
  assert.deepEqual(searchIndex(idx, 'flex').map((e) => e.title), ['CSS Flex 圖解'])
  assert.deepEqual(searchIndex(idx, 'JAVASCRIPT').map((e) => e.title), ['Vue 入門'])
  assert.deepEqual(searchIndex(idx, 'css 圖解').map((e) => e.title), ['CSS Flex 圖解'])
  assert.deepEqual(searchIndex(idx, 'css vue'), [])
  assert.deepEqual(searchIndex(idx, '   '), [])
})

test('searchIndex：中英文、數字黏在一起也找得到，全形英數當半形', () => {
  const idx = buildPostIndex([
    { title: 'VSCode 推薦使用中文套件', path: 'development/2020/01/01/vscode/', categories: ['development'], tags: [] },
    { title: 'CSS Flex 排版', path: 'css/2017/07/21/css-flex/', categories: ['css'], tags: [] },
    { title: 'Ｖｕｅ３ 入門', path: 'vue/2020/01/01/vue/', categories: ['vue'], tags: [] }
  ])
  const titles = (q) => searchIndex(idx, q).map((e) => e.title)
  for (const q of ['vscode中文', '中文vscode', 'ｖｓｃｏｄｅ', 'ＶＳＣｏｄｅ中文', '推薦vscode套件']) assert.deepEqual(titles(q), ['VSCode 推薦使用中文套件'], q)
  assert.deepEqual(titles('flex排版'), ['CSS Flex 排版'])
  for (const q of ['vue3', 'ｖｕｅ３', 'vue3入門', 'ＶＵＥ３入門']) assert.deepEqual(titles(q), ['Ｖｕｅ３ 入門'], q)
  const node = buildPostIndex([{ title: 'Node.js 是什麼？', path: 'development/2020/01/02/node/', categories: [], tags: [] }])
  for (const q of ['Ｎｏｄｅ．ｊｓ', 'node.js是什麼', '是什麼?', '是什麼？']) assert.equal(searchIndex(node, q).length, 1, q)
  assert.deepEqual(titles('vscode排版'), [], '切開的每一段還是都要出現')
  assert.deepEqual(titles('vs3code'), [], '英文和數字之間不切')
})

test('searchIndex：照打的字就找得到的排前面，切開才找到的接在後面，兩段都是工具在前', () => {
  const posts = buildPostIndex(['CSS 的 3 種動畫', 'CSS3 動畫', 'CSS3動畫入門', '動畫與 CSS3'].map((title, i) => ({ title, path: `css/2020/01/0${i + 1}/p/` })))
  const tools = buildToolIndex([{ slug: 'a', name: '動畫', description: 'CSS3' }, { slug: 'b', name: 'CSS3動畫產生器' }])
  assert.deepEqual(searchIndex([...posts, ...tools], 'css3動畫').map((e) => e.title), ['CSS3動畫產生器', 'CSS3動畫入門', '動畫', 'CSS3 動畫', '動畫與 CSS3'])
  // 全形才對上的也接在後面，不會插到本來就找得到的前面
  const marks = buildPostIndex(['有趣？', '真的假的!?'].map((title, i) => ({ title, path: `life/2020/01/0${i + 1}/p/` })))
  assert.deepEqual(searchIndex(marks, '?').map((e) => e.title), ['真的假的!?', '有趣？'])
  assert.deepEqual(searchIndex([...posts, ...tools], 'css3動畫', 2).map((e) => e.title), ['CSS3動畫產生器', 'CSS3動畫入門'])
})

test('highlightParts：黏在一起打、用全形打，標題裡對得上的字照樣標，原本的字不變', () => {
  assert.deepEqual(highlightParts('CSS Flex 排版', 'flex排版'), [
    { text: 'CSS ', hit: false },
    { text: 'Flex', hit: true },
    { text: ' ', hit: false },
    { text: '排版', hit: true }
  ])
  assert.deepEqual(highlightParts('Ｖｕｅ３ 入門', 'vue3'), [{ text: 'Ｖｕｅ３', hit: true }, { text: ' 入門', hit: false }])
  assert.deepEqual(highlightParts('Vue 入門', 'ｖｕｅ'), [{ text: 'Vue', hit: true }, { text: ' 入門', hit: false }])
})

test('searchIndex：工具排在文章前面，最多 limit 筆', () => {
  const posts = buildPostIndex(Array.from({ length: 80 }, (_, i) => ({ title: `抽獎 ${i}`, path: `life/2020/01/01/p${i}/` })))
  const tools = buildToolIndex([{ slug: 'lucky-draw', name: '抽獎大師', description: '抽獎、轉盤、分組' }])
  const hits = searchIndex([...posts, ...tools], '抽獎')
  assert.equal(hits.length, 50)
  assert.equal(hits[0].kind, 'tool')
  assert.equal(hits[0].url, '/lucky-draw/')
})

test('highlightParts：切出命中的片段，不分大小寫', () => {
  assert.deepEqual(highlightParts('CSS Flex 圖解', 'flex'), [
    { text: 'CSS ', hit: false },
    { text: 'Flex', hit: true },
    { text: ' 圖解', hit: false }
  ])
  assert.deepEqual(highlightParts('abc', ''), [{ text: 'abc', hit: false }])
  assert.deepEqual(highlightParts('aXa', 'a'), [
    { text: 'a', hit: true },
    { text: 'X', hit: false },
    { text: 'a', hit: true }
  ])
})

test('buildSiteToolIndex：fm.site.tools（siteToolLinks()）轉成搜尋項目，連結是完整網址，比對名稱、說明與 keywords', () => {
  const tools = buildSiteToolIndex([
    { slug: 'sound-effects', href: 'https://www.casper.tw/sound-effects/zh-tw/', label: '音效庫', summary: '免費音效', keywords: ['MP3 音效'] }
  ])
  assert.deepEqual(tools, [{ kind: 'tool', title: '音效庫', url: 'https://www.casper.tw/sound-effects/zh-tw/', description: '免費音效', hay: '音效庫 免費音效 mp3 音效' }])
  assert.equal(searchIndex(tools, 'mp3').length, 1)
  assert.deepEqual(buildSiteToolIndex(null), [])
})
