// 舊文第四批（blog-16-fixes）改的句子，改回去就會失敗。網址、標題 id 都沒有動
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (file) => fs.readFileSync(new URL(`../../_posts/${file}.md`, import.meta.url), 'utf8')

// [檔名, 一定要在的, 不能再出現的]
const FIXES = [
  ['2019-12-01-vscode-chinese', '輸入 `configure display language`', '輸入 `display language`'],
  ['2019-12-01-vscode-chinese', '如果想換回英文版', null],
  ['2026-12-06-weiya-lottery-ideas', '如果跳出確認視窗，再按一次「撤銷上一次」', null],
  ['2026-12-06-weiya-lottery-ideas', '彩排完記得按「結束並看結果」，再按「清除得獎名單」', '彩排完記得按「清除得獎名單」清掉'],
  ['2017-07-21-css-flex', '- align-content\n- gap（元件之間的間距', '順序會依據數值的大小排列'],
  ['2017-06-29-es6-native-array', '不然會得到 `[object Object]2413` 這樣的結果', '如果是第一個陣列的話'],
  ['2017-06-29-es6-native-array', '在嚴格模式或 ES Module（例如用 Vite 建立的專案）裡則是 undefined', null],
  ['2017-06-29-es6-native-array', '箭頭函式沒有自己的 this', null],
  ['2020-02-16-all-new-promise', '有一個失敗就算失敗', '全部完成後統一回傳'],
  ['2020-02-16-all-new-promise', '寫成 `then` 的第二個參數則接不到', '這兩種寫法差異很小'],
  ['2023-10-11-portainer', 'casper723/ironman-app-2023-amd64', 'casper723/nodejs-docker'],
  ['2023-10-11-portainer', 'host 填 `8080`、container 填 `3000`', null],
  ['2023-10-11-portainer', '`docker update --restart=always 容器名稱`', '先前必須在建置 container 時，就要設定重啟策略'],
  ['2020-10-12-frosted-glass', '.navbar::before {', null],
  ['2026-11-19-gemini-gsc-seo-diagnosis', '人工判決處罰', null],
  ['2023-09-26-newebay', '正式機是 https://core.newebpay.com/MPG/mpg_gateway', '測試機、正式機 API 路徑'],
  ['2017-12-20-javascript-es6-let-const', "Cannot access 'ming' before initialization", '目前還不是所有語法支援'],
  ['2020-10-04-js-array-methods', '`toSpliced()`', 'splice(索引位置, 數量)'],
  ['2019-11-23-ten-mins-learn-markdown', '寫成 `#標題` 不會變成標題', 'thrad 2'],
  ['2017-12-24-javascript-spread-operator', '// 小明 杰倫 阿姨', '悠遊卡的儲值是使用 `for...in`'],
  ['2026-07-07-anthropic-loop-engineering', '評估模型只看得到對話裡出現過的內容', null],
  ['2020-12-13-vscode-extension', 'itemName=pnp.polacode', null],
  ['2021-09-11-css-selector', '選取 /tw/ 結尾的 a 標籤', '選取 /tw 結尾'],
]

test('第四批改正的句子都在，原本寫錯的不在', () => {
  for (const [file, has, gone] of FIXES) {
    const src = read(file)
    assert.ok(src.includes(has), `${file} 少了：${has}`)
    if (gone) assert.ok(!src.includes(gone), `${file} 還有：${gone}`)
  }
})
