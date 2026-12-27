// 站長 2026-12-27 同意的舊文修改（blog-14-fixes），改回去就會失敗。網址、標題 id 都沒有動
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(new URL(`../../_posts/${file}.md`, import.meta.url), 'utf8')

// [檔名, 一定要在的, 不能再出現的]
const FIXES = [
  ['2019-12-01-vscode-chinese', '跳出視窗時按下 "Restart"', '即可安裝\n'],
  ['2017-07-21-css-flex', '通常是外容器少了 `flex-wrap: wrap`', '在高度被限制的情況下不會正常伸展'],
  ['2020-03-08-flex-size', '當前元件的收縮性，預設值為 `1`，如果設置為 0 則不會收縮', '這兩個數性'],
  ['2020-03-08-flex-size', '這兩個屬性可以填入 0 以上的數字', '元件的收縮性: 元件的伸展性'],
  ['2020-02-16-all-new-promise', '有一支成功就好，則要改用 `Promise.any`', '確保可行性使用'],
  ['2020-10-16-async-await', '那麼將可以得到一個 **Promise 物件**', 'Promise 結構相似的函式'],
  ['2017-12-20-javascript-es6-let-const', "ming = '弱雞';\n// 錯誤：Assignment to constant variable.", '不能再作修改'],
  ['2017-12-20-javascript-es6-let-const', '我會先用 `const`，確定之後需要重新賦值的才改用 `let`', '推薦多用 `let`'],
  ['2019-11-23-ten-mins-learn-markdown', '2. 數字清單不需要連續數字\n\t1. 數字清單子項目', '\t3. 數字清單子項目'],
  ['2017-03-22-css-grid-layout', '`[first] 200px [line2] 50px`', '先跳過之後再補充'],
  ['2017-03-22-css-grid-layout', '`justify-items` 則是物件在自己那一格裡預設的對齊方式', '與 flex 的使用方法一樣'],
  ['2017-03-22-css-grid-layout', '`justify-self` 則是單獨調整其中一個物件', '內容器的定位模式，與 flex 使用方式一樣'],
  ['2013-08-24-css-transtion-speed', 'y1、y2 可以小於0或大於1', '每個值為0到1之間'],
  ['2020-12-13-vscode-extension', 'Import Cost 可以計算 `import` 或 `require`', '計算 `@import`'],
  ['2014-01-04-what-is-jekyll', '發布後的網站上限是 1 GB', '容量無限'],
  ['2020-10-01-about-ajax-2', '課程用的 API 目前會回應 500', null],
  ['2020-10-01-about-ajax-2', '`https://jsonplaceholder.typicode.com/posts`', null],
]

test('14 處改正的句子都在，原本寫錯的不在', () => {
  for (const [file, has, gone] of FIXES) {
    const src = read(file)
    assert.ok(src.includes(has), `${file} 少了：${has}`)
    if (gone) assert.ok(!src.includes(gone), `${file} 還有：${gone}`)
  }
})

test('nvm：先說 Mac 和 Windows 不一樣，才列指令', () => {
  const src = read('2022-01-10-install-nvm')
  const at = ['下面先列的是 Mac 版的指令', '常見指令（Mac 版）：', '- nvm ls-remote', '| 要做的事 | Mac | Windows 2.x |'].map((s) => src.indexOf(s))
  assert.ok(at.every((n) => n > 0))
  assert.deepEqual(at, [...at].sort((a, b) => a - b))
})

test('自建 Name Server：兩個 zone 都有收尾的分號，設定檔裡沒有真的信箱', () => {
  const src = read('2019-04-25-custom_name_server')
  assert.equal(src.match(/SOA +customdns\.casper\.tw\. admin\.example\.com\. \(/g)?.length, 2)
  assert.ok(!/gmail/i.test(src))
  // 舊的搜尋索引（凍結檔）裡同一篇也只剩佔位字
  const search = fs.readFileSync(new URL('../../public/search.xml', import.meta.url), 'utf8')
  assert.deepEqual([...search.matchAll(/SOA +customdns\.casper\.tw\. (\S+) \(/g)].map((m) => m[1]), ['xxx.gmail.com.', 'admin.example.com.'])
  assert.ok(src.includes('allow-trans-ip; // 上方定義的變數\n    };\n};\n'))
})
