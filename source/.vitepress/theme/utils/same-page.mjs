// 主題不 import lib/，所以這支放 theme/utils/。捲動位置的另一半在 lib/keep-scroll.mjs

/**
 * 同一頁裡的上一頁、下一頁（點過目錄再按上一頁）：VitePress 會把同一篇重新載入、整篇重畫。
 * 這個站的連結都是整頁載入，所以一份 document 從頭到尾只有一頁：VitePress 只換過一次頁（剛打開那次）時，
 * 上一頁、下一頁一定還是這一頁，內容已經在畫面上，不用再載入。回傳 false 是 VitePress 約定的「不要載入」。
 * onBeforeRouteChange 只有真的換頁（go）才會呼叫，上一頁、下一頁不會；哪天有程式呼叫 router.go()，就照 VitePress 原本的做法。
 */
export function skipSamePage(router) {
  let changes = 0
  let loaded = false
  const { onBeforeRouteChange, onBeforePageLoad, onAfterPageLoad } = router
  router.onBeforeRouteChange = (to) => {
    changes += 1
    return onBeforeRouteChange?.(to)
  }
  router.onBeforePageLoad = (to) => (loaded && changes === 1 ? false : onBeforePageLoad?.(to))
  router.onAfterPageLoad = (to) => {
    loaded = true
    return onAfterPageLoad?.(to)
  }
}
