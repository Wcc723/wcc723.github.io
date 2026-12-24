// 2026-12-24 補測試時抓到（d6abe709ad 修好）：注音、拼音還在選字時，Esc、方向鍵、Enter 是給輸入法用的，以前被搜尋視窗拿走
import { alive } from './site.mjs'
const compose = (p, text) => p.raw.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
export default [
  // 只驗搜尋還開著。輸入框是 type=search，模擬的 Esc 會觸發瀏覽器自己的清空，真的輸入法會不會這樣，這裡量不出來
  { name: '注音組字中按 Esc 只取消那個字，不關掉搜尋', path: '/', on: ['desktop'], async run(p, assert) {
    await alive(p, 'header .search-btn'); await p.click('header .search-btn'); await p.wait('.search-modal__input'); await p.type('css'); await p.wait('.search-hit'); await compose(p, 'ㄒㄩㄢˇ')
    await p.eval(() => addEventListener('keydown', (e) => { window.__composing = e.isComposing }, { capture: true, once: true }))
    await p.key('Escape'); assert.equal(await p.eval(() => window.__composing), true, '測試沒有真的在組字'); await p.sleep(300)
    assert.equal(await p.count('.search-modal'), 1, '搜尋整個關掉了')
  } },
  { name: '注音選字按方向鍵，底下的結果不能跟著跑', path: '/', on: ['desktop'], async run(p, assert) {
    await alive(p, 'header .search-btn'); await p.click('header .search-btn'); await p.wait('.search-modal__input'); await p.type('css'); await p.wait('.search-hit'); await compose(p, 'ㄒㄩㄢˇ')
    await p.key('ArrowDown'); await p.key('ArrowDown'); assert.equal(await p.attr('.search-hit[aria-selected=true]', 'id'), 'search-hit-0')
  } },
  // Mac 的 Safari 先送 compositionend 才送這個 Enter：isComposing 已經是 false，只剩 keyCode 229 認得出來（WebKit bug 165004）。
  // 自動操作的瀏覽器開不了輸入法，所以照那個順序送一樣的事件
  { name: 'Mac 的 Safari 用注音選好字按 Enter，不會直接跳去第一筆', path: '/', on: ['safari-desktop'], async run(p, assert) {
    await alive(p, 'header .search-btn'); await p.click('header .search-btn'); await p.wait('.search-modal__input'); await p.type('css'); await p.wait('.search-hit')
    await p.eval(() => { document.querySelector('.search-modal__input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true, cancelable: true })) })
    await p.sleep(500); assert.equal(await p.path(), '/')
  } },
]
