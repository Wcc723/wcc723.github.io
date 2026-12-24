import { alive, post } from './site.mjs'
/** 按住滑桿的圓點，從最右邊拉到最左邊再放開 */
async function drag(p, q) {
  const { left, w, y } = await p.box(q), x = (k) => left + w - 10 + (16 - w) * k, steps = Array.from({ length: 10 }, (_, i) => (i + 1) / 10)
  if (p.phone) {
    const touch = (type, k) => p.raw.send('Input.dispatchTouchEvent', { type, touchPoints: k === undefined ? [] : [{ x: x(k), y }] })
    await touch('touchStart', 0); for (const k of steps) await touch('touchMove', k); await touch('touchEnd')
  } else {
    const mouse = (type, k, buttons) => p.raw.send('Input.dispatchMouseEvent', { type, x: x(k), y, button: 'left', buttons, clickCount: 1 })
    await mouse('mousePressed', 0, 1); for (const k of steps) await mouse('mouseMoved', k, 1); await mouse('mouseReleased', 1, 0)
  }
}

export default [
  { name: '搜尋主控台的互動圖：拖滑桿、按鍵盤、換情境，數字跟著變', path: post('gemini-gsc-seo-diagnosis').url, async run(p, assert) {
    await alive(p, '.gscd__tab'); const big = () => p.text('.gscd__big'), last = () => p.eval(() => [...document.querySelectorAll('.gscd__nums b')].at(-1).innerText)
    // 圖上寫的模擬數字自己乘：第 30 天曝光 1,740 × 點閱率 8.2% = 143，第 1 天 130 × 2.5% = 3
    assert.equal(await big(), '143 次'); const range = '.gscd input[type=range]', day = (n) => p.wait((d) => document.querySelector('.gscd__day').innerText.startsWith(`第 ${d} 天`), { args: [n] })
    await day(30); assert.equal(await last(), '143'); await drag(p, range); await day(1); assert.equal(await last(), '3')
    await p.eval((q) => document.querySelector(q).focus(), range); await p.key('End'); await day(30); assert.equal(await last(), '143'); await p.key('Home'); await day(1); assert.equal(await last(), '3')
    await p.click('.gscd__tab:nth-child(2)'); await p.wait(() => document.querySelector('.gscd__now').innerText.includes('使用者行為不滿意')); assert.notEqual(await big(), '143 次')
    await p.click('.gscd__switch'); await p.wait(() => !document.querySelector('.gscd__phases'))
  } },
  // 文章寫的示範程式分批載入，沒載到就只剩不會動的畫面
  // 第 1 題要有一個 http 開頭的連結才成立。Cloudflare 會把一部分網域的 http 連結改成 https（2026-12-24 正式站的 Facebook 就是這樣，答對也會多框一個），換連結後一定要對正式站跑
  { name: '選取器練習：打什麼選取器，就框出選到的東西', path: post('css-selector').url, async run(p, assert) {
    const framed = (want) => p.wait((w) => [...document.querySelectorAll('#demo .outline')].map((e) => e.id || e.innerText.trim()).join() === w, { args: [want] })
    await framed('W3Schools,Google,Apple')
    // 放開按鍵才會算，所以打完再按一個鍵
    for (const [css, want] of [['[href^="https"]', 'Google,Apple'], ['input, textarea', 'exampleFormControlInput1,exampleFormControlTextarea1,flexCheckDefault,flexCheckChecked'], ['[type=checkbox]', 'flexCheckChecked'], ['[href$="/tw/"]', 'Apple']]) {
      await p.fill('#selectorPractice', css); await p.key('End'); await framed(want); assert.match(await p.text('#preBlock'), /^document\.querySelectorAll\(/)
    }
  } },
]
