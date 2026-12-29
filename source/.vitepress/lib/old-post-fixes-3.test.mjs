// 舊文第三批（blog-12-fixes）改的句子，改回去就會失敗。網址、標題 id 都沒有動
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(new URL(`../../_posts/${file}.md`, import.meta.url), 'utf8')

// [檔名, 一定要在的, 不能再出現的]
const FIXES = [
  ['2022-01-10-install-nvm', '先輸入 `xcode-select --install` 裝好 Xcode 命令列工具', null],
  ['2022-01-10-install-nvm', '如果沒有這個檔案，先輸入 `touch ~/.zshrc` 新增一個', null],
  ['2022-01-10-install-nvm', '```\n24.24.0\n```', '```\nlts/*\n```'],
  ['2022-01-10-install-nvm', '第一次先輸入 `nvm install` 把那一版裝起來', null],
  ['2017-07-21-css-flex', '`flex-basis` 會跟著變成 `0%`', '元件的收縮性: 元件的伸展性'],
  ['2017-07-21-css-flex', '如果設置為 0 則不會伸展', '則不會縮放'],
  ['2020-03-08-flex-size', '右方為 `flex-shrink: 2`，中間為 `flex-shrink: 1`', '左方為 `flex-shrink: 1`，右方為 `flex-shrink: 1`'],
  ['2020-03-08-flex-size', '如果設置為 0 則不會伸展', '則不會縮放'],
  ['2020-02-16-all-new-promise', 'req.onerror = () => reject(new Error(\'連線失敗\'));', 'reject(new Error(req))'],
  ['2020-10-12-frosted-glass', '這個區塊的背景必須是透明或半透明', '```css\n<style>'],
  ['2020-10-16-async-await', '等 Promise 完成', '中止 `Promise` 的運行'],
  ['2020-10-16-async-await', '只會暫停這一筆，map 會繼續處理下一筆', '不會暫停函式運行'],
  ['2019-11-23-ten-mins-learn-markdown', '如果只按一次 Enter，在 GitHub 的 README 裡會接成同一行', '在接下一段的內容'],
  ['2019-11-23-ten-mins-learn-markdown', '數字列表的子項目則要對齊上一層的文字', '縮排的規則與一般列表相同'],
  ['2019-11-23-ten-mins-learn-markdown', '其文字內容是圖片的替代文字', '作為 hover 後的提示文字'],
  ['2017-12-24-javascript-spread-operator', '現在 `...` 也可以用在物件上', null],
]

test('第三批改正的句子都在，原本寫錯的不在', () => {
  for (const [file, has, gone] of FIXES) {
    const src = read(file)
    assert.ok(src.includes(has), `${file} 少了：${has}`)
    if (gone) assert.ok(!src.includes(gone), `${file} 還有：${gone}`)
  }
})

test('2023 年鐵人賽的文章都不再寫「影片會在活動開始後發布」', () => {
  const dir = new URL('../../_posts/', import.meta.url)
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => [f, fs.readFileSync(new URL(f, dir), 'utf8')])
  assert.deepEqual(all.filter(([, s]) => s.includes('影片會在活動開始後發布')).map(([f]) => f), [])
  assert.equal(all.filter(([, s]) => s.includes('這是鐵人賽相關文章，可以搭配影片一起看')).length, 9)
})
