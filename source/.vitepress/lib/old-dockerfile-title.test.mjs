// 站長 2026-12-25 同意的舊文修改（blog-old-articles），改回去就會失敗。網址、標題 id 都沒有動
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(new URL(`../../_posts/${file}`, import.meta.url), 'utf8')

test('Dockerfile 那篇的標題跟隔天那篇不一樣，寫到的內文都有教', () => {
  const src = read('2023-10-07-docker-container.md'), title = (x) => /^title: "?(.+?)"?$/m.exec(x)[1]
  assert.equal(title(src), '用 Docker 打包 Node.js 專案：撰寫 Dockerfile 與啟動容器'); assert.notEqual(title(src), title(read('2023-10-08-ubuntu-docker.md')))
  const body = src.slice(src.indexOf('## ')); for (const w of ['Dockerfile', 'docker build', 'docker run', 'Node.js']) assert.ok(body.includes(w), w)
})
