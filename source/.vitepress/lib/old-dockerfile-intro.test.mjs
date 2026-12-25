// 站長 2026-12-25 同意的舊文修改（blog-old-articles），改回去就會失敗。網址、標題 id 都沒有動
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(new URL(`../../_posts/${file}`, import.meta.url), 'utf8')
const h2 = (src) => [...src.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^## (.+)$/gm)].map((m) => m[1].trim())

test('Dockerfile 那篇：開頭列的三個流程就是這一篇的三個大標，介紹與搜尋說明沒有隔天那篇的東西', () => {
  const src = read('2023-10-07-docker-container.md'), intro = src.slice(src.indexOf('本篇文章會介紹'), src.indexOf('另外，本篇的相關程式碼'))
  assert.deepEqual([...intro.matchAll(/^\d\. (.+)$/gm)].map((m) => m[1].trim()), h2(src))
  const description = /^description: "(.+)"$/m.exec(src)[1], width = [...description].reduce((n, c) => n + (c.codePointAt(0) > 0xff ? 1 : 0.5), 0)
  assert.ok(width >= 60 && width <= 90, `搜尋說明 ${width} 個全形字`)
  for (const text of [intro, description]) assert.doesNotMatch(text, /Ubuntu|SCP|Daemon|部署|會介紹如何「如何/)
  // 說明裡寫到的，內文真的有教
  const body = src.slice(src.indexOf('## '))
  for (const w of ['Dockerfile', '.dockerignore', '`RUN`', '`CMD`', 'docker build', 'docker run -p', '容器化概念', 'Docker 常見指令']) assert.ok(body.includes(w), w)
})
