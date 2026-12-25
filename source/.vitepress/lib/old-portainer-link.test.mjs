// 站長 2026-12-25 同意的舊文修改（blog-old-articles），改回去就會失敗。網址、標題 id 都沒有動
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(new URL(`../../_posts/${file}`, import.meta.url), 'utf8')
const h2 = (src) => [...src.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^## (.+)$/gm)].map((m) => m[1].trim())

test('Portainer：給還沒裝 Docker 的人看的連結，到真的有安裝步驟的那一篇', () => {
  const [, text, url] = /還沒安裝可以先參考 \[([^\]]+)\]\(([^)]+)\)/.exec(read('2023-10-11-portainer.md'))
  assert.equal(url, 'https://www.casper.tw/development/2023/10/08/ubuntu-docker/')
  const target = read('2023-10-08-ubuntu-docker.md')
  assert.ok(h2(target).includes('在 Ubuntu 上安裝 Docker 環境'))
  assert.equal(text, `本篇文章：${/^title: (.+)$/m.exec(target)[1]}`)
})
