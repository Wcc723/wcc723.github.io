// 舊文第五批（blog-15-fixes）改的句子，改回去就會失敗。網址、標題 id 都沒有動
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(new URL(`../../_posts/${file}.md`, import.meta.url), 'utf8')

// [檔名, 一定要在的, 不能再出現的]
const FIXES = [
  ['2020-10-16-async-await', '再賦值給 `data2`', '“等待” resovle'],
  ['2020-10-16-async-await', '將 JSON 格式的資源轉為物件', '將資料輸出成 JSON 格式'],
  ['2017-03-22-css-grid-layout', '### display {#dispaly}', 'CSS gird'],
  ['2017-03-22-css-grid-layout', 'repeat(auto-fit, minmax(240px, 1fr))', '物件所在的 grid 名稱'],
  ['2021-04-11-vscode-eslint-prettier', '會將 ESLint 換回第 8 版', '移除首行多餘的程式碼'],
  ['2021-04-11-vscode-eslint-prettier', '`alt + shift + f`', '你也可以選則'],
  ['2021-09-14-js-console', '`console.log({ ...Ming })`', 'group、time、assert'],
  ['2015-04-09-zeplin-intro', '`control + cmd + E`', 'Guildeline'],
  ['2013-08-24-css-transtion-speed', '<code>transition: margin-left 5s ease;</code>', '是來鬧得'],
  ['2020-02-02-jest-intro', '// failed：相加剛好是 2000，沒有小於 2000', null],
  ['2020-02-02-jest-intro', '[Vitest](https://vitest.dev/)', null],
  ['2020-09-27-why-this', '`setup()`（Composition API）中已經不會使用 `this`', '這個元件是 卡片上的資料'],
]
const VIDEO = ['2023-09-26-newebay', '2023-09-28-aws-s3', '2023-09-29-fireabase-storage', '2023-10-03-unbuntu-and-pm2', '2023-10-04-nodejs-github-action', '2023-10-08-ubuntu-docker', '2023-10-14-traefik']

test('第五批改正的句子都在，原本寫錯的不在', () => {
  for (const [file, has, gone] of FIXES) {
    const src = read(file)
    assert.ok(src.includes(has), `${file} 少了：${has}`)
    if (gone) assert.ok(!src.includes(gone), `${file} 還有：${gone}`)
  }
})

test('7 篇鐵人賽文章有自己的搜尋說明，不再用過期的影片預告開頭', () => {
  for (const file of VIDEO) {
    const d = /^description: "(.+)"$/m.exec(read(file))?.[1]
    assert.ok(d && d.length >= 80 && !d.includes('影片'), `${file}：${d}`)
  }
})
