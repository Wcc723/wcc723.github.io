// 捲動位置交給瀏覽器。VitePress 1.6.4 的路由每次載入頁面都會自己捲一次（client/app/router.js 的 loadPage）：
// 沒有 # 就 scrollTo(0, 0)，有 # 就捲到標題上方 134px。這是給不換 document 的換頁用的；
// 這個站每一頁都整頁載入（決策 0006），瀏覽器自己會記得位置、會捲到 #，那一次只會蓋掉它：
// 網路慢時先往下讀的人，程式一載好就被拉回最上面；帶 # 打開的頁會多跳一下。
// 沒有設定可以關，所以建置時拿掉那兩行。VitePress 改版後找不到原文就讓建置失敗，不會默默失效。

const ROUTER = /[\\/]vitepress[\\/]dist[\\/]client[\\/]app[\\/]router\.js(?:\?.*)?$/
const CUTS = [
  ['window.scrollTo(0, scrollPosition);', ''],
  ['scrollTo(target, targetLoc.hash);', '']
]

/** 拿掉 loadPage 裡的兩次捲動；每一句都要剛好出現一次 */
export function withoutRouterScroll(code) {
  return CUTS.reduce((out, [from, to]) => {
    const n = out.split(from).length - 1
    if (n !== 1) throw new Error(`keep-scroll：VitePress 的 router.js 裡「${from}」出現 ${n} 次，應該是 1 次。VitePress 換版後要重看 lib/keep-scroll.mjs`)
    return out.replace(from, to)
  }, code)
}

/** Vite 外掛（config.mts 的 vite.plugins） */
export function keepScroll() {
  let done = false
  return {
    name: 'blog:keep-scroll',
    // 開發伺服器沒有預先產生的 HTML，內容是程式畫的，那時仍要靠 VitePress 捲到 #
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!ROUTER.test(id)) return null
      done = true
      return { code: withoutRouterScroll(code), map: null }
    },
    buildEnd(error) {
      if (!error && !done) this.error('keep-scroll：這次建置沒有經過 VitePress 的 router.js，路徑可能改了')
    }
  }
}
