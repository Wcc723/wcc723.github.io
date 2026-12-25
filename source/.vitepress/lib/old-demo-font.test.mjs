// 站長 2026-12-25 同意的舊文修改（blog-old-articles），改回去就會失敗。網址、標題 id、內文都沒有動
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import matter from 'gray-matter'

const POSTS = new URL('../../_posts/', import.meta.url)
const posts = fs.readdirSync(POSTS).filter((f) => f.endsWith('.md')).map((file) => ({ file, ...matter(fs.readFileSync(new URL(file, POSTS), 'utf8')) }))
const css = (p) => [p.data.cssdemo ?? []].flat()

test('示範 Google 字型的舊文，用的是 https 的樣式檔：http 的會被瀏覽器擋掉，示範字套不上字型', () => {
  // 舊的兩支第 1 行用 http 載字型。內文真的有用到那個字型的，不能再用它
  const samples = posts.filter((p) => /<div class="webfont\d?">/.test(p.content))
  assert.deepEqual(samples.map((p) => p.file), ['2013-08-23-web-font.md', '2013-09-17-css-change.md'])
  assert.deepEqual(samples.map(css), [['2013-summer-https'], ['2013-autumn-https']])
})
test('其他舊文照舊用原本的樣式檔：換過去會多一個擋住畫面的外站請求，而且畫面上沒有差別', () => {
  const count = (name) => posts.filter((p) => css(p).includes(name)).length
  assert.deepEqual(['2013-summer', '2013-autumn', '2013-summer-https', '2013-autumn-https'].map(count), [12, 28, 1, 1])
})
