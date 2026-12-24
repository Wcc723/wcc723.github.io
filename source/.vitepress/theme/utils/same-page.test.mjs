import test from 'node:test'
import assert from 'node:assert/strict'
import { skipSamePage } from './same-page.mjs'

const POST = '/development/2022/01/10/install-nvm/'
/** 照 VitePress router.js 的順序：go 先問 onBeforeRouteChange 再 loadPage；popstate 直接 loadPage。回傳有沒有真的載入 */
function vitepress(router = {}) {
  skipSamePage(router)
  const load = (to, ok = true) => {
    if (router.onBeforePageLoad(to) === false) return false
    if (ok) router.onAfterPageLoad(to)
    return true
  }
  return { load, back: load, go: (to, ok) => router.onBeforeRouteChange(to) !== false && load(to, ok) }
}

test('打開照常載入；之後在同一頁按上一頁、下一頁都不重新載入', () => {
  const v = vitepress()
  assert.equal(v.go(POST), true)
  // 網址被 VitePress 補過尾斜線、改過編碼也一樣，不比對網址
  for (const to of [POST, `${POST}#常用-nvm-指令`, POST.slice(0, -1), '/development/2022/01/10/%69nstall-nvm/']) assert.equal(v.back(to), false, to)
})

test('第一次抓檔失敗，VitePress 的重試不能擋', () => {
  const v = vitepress()
  v.go(POST, false)
  assert.equal(v.load(POST), true)
  assert.equal(v.back(POST), false)
})

test('有程式用 router.go() 換過頁，上一頁就照 VitePress 原本的做法', () => {
  const v = vitepress()
  v.go(POST)
  assert.equal(v.go('/about/'), true)
  assert.equal(v.back(POST), true)
})

test('原本就有的 hook 照樣執行，回傳值也留著', () => {
  const seen = []
  const v = vitepress({ onBeforeRouteChange: (to) => { seen.push(`change ${to}`) }, onBeforePageLoad: (to) => { seen.push(`before ${to}`); return to !== '/no/' }, onAfterPageLoad: (to) => { seen.push(`after ${to}`) } })
  assert.equal(v.go('/no/'), false)
  assert.equal(v.go('/about/'), true)
  assert.deepEqual(seen, ['change /no/', 'before /no/', 'change /about/', 'before /about/', 'after /about/'])
})
