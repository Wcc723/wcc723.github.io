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
    const outside = () => p.eval(() => [...document.querySelectorAll('.outline')].filter((e) => !document.querySelector('#demo').contains(e) || e.id === 'demo').length), BOX = 'exampleFormControlInput1,exampleFormControlTextarea1,flexCheckDefault,flexCheckChecked'
    // 用打的、用貼的都一樣，不必再按一個鍵。逗號前後怎麼排都只框卡片裡面的；彎引號是 iPhone 鍵盤自己換的
    for (const [css, want] of [['[href^="https"]', 'Google,Apple'], ['input, textarea', BOX], ['textarea, input', BOX], ['label, a', 'W3Schools,Google,Apple,Email address,Example textarea,Radio,Checkbox'], ['[type=checkbox]', 'flexCheckChecked'], ['[href$="/tw/"]', 'Apple'], ['[href^=“https”]', 'Google,Apple'], ['[href$=“/tw/”]', 'Apple'], ['[for=‘exampleFormControlTextarea1’]', 'Example textarea']]) {
      await p.fill('#selectorPractice', css); await framed(want); assert.equal(await outside(), 0, `${css} 框到卡片外面了`); assert.equal((await p.text('#preBlock')).trim(), `document.querySelectorAll(${css.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")});`)
    }
    // 直引號裡面的彎引號是要找的字，不能換掉（換了就不成立，會留著上一題的框）
    await p.fill('#selectorPractice', 'textarea'); await framed('exampleFormControlTextarea1'); await p.fill('#selectorPractice', 'a:not([href*="“"])'); await framed('W3Schools,Google,Apple'); await p.fill('#selectorPractice', 'textarea'); await framed('exampleFormControlTextarea1')
    // 打到一半還不成立：留著上一次的。清空：都不框
    await p.fill('#selectorPractice', 'input['); await p.sleep(100); await framed('exampleFormControlTextarea1'); await p.fill('#selectorPractice', ''); await framed('')
    // 第 4 題只選 checkbox，框到的那個旁邊要寫 Checkbox
    await p.fill('#selectorPractice', 'input[type="checkbox"]'); await framed('flexCheckChecked'); assert.deepEqual(await p.eval(() => ['checkbox', 'radio'].map((t) => { const e = document.querySelector(`#demo [type=${t}]`); return e.labels[0].innerText.trim() })), ['Checkbox', 'Radio'])
    // iPhone 只有關掉拼字檢查的欄位才不會自己換成彎引號
    assert.deepEqual(await p.eval(() => { const e = document.querySelector('#selectorPractice'); return [e.spellcheck, e.getAttribute('autocapitalize'), e.getAttribute('autocorrect')] }), [false, 'off', 'off'])
  } },
  // 正式站也要測：Cloudflare 會把一部分網域的 http 改成 https，那樣兩個連結都會變紅（www.google.com 就是）
  { name: '「開頭是 https」的範例：只有 https 的那個連結是紅的，下面的程式碼跟範例一樣', path: post('css-selector').url, async run(p, assert) {
    const list = await p.eval(() => [...document.querySelectorAll('.demo-5 a')].map((a) => [a.getAttribute('href'), a.innerText.trim(), getComputedStyle(a).color]))
    assert.deepEqual(list.map(([href, text]) => [href, text]), [['https://www.apple.com/', 'Apple 官網連結'], ['http://www.w3schools.com/', 'W3Schools']]); assert.equal(list[0][2], 'rgb(255, 0, 0)'); assert.notEqual(list[1][2], 'rgb(255, 0, 0)')
    const code = await p.eval(() => document.querySelector('.demo-5').nextElementSibling.innerText); for (const [href, text] of list) { assert.ok(code.includes(`href="${href}"`), `程式碼沒有 ${href}`); assert.ok(code.includes(`>${text}</a>`)) }
  } },
  { name: '系統開了「減少動態效果」：CSS Animation 的工具會說方塊為什麼不動，沒開就不說', path: post('css-animation').url, on: ['desktop', 'phone'], reducedMotion: true, async run(p, assert) {
    await p.wait('.css-animation-demo .still-note'); assert.match(await p.text('.css-animation-demo .still-note'), /減少動態效果/); assert.equal(await p.eval(() => getComputedStyle(document.querySelector('.css-animation-demo .box')).animationName), 'none')
  } },
  { name: '沒開「減少動態效果」：CSS Animation 的工具不會多一行說明', path: post('css-animation').url, on: ['desktop'], async run(p, assert) {
    await alive(p, '#animationName'); assert.equal(await p.count('.still-note'), 0)
  } },
  // 字級不到 16px，iPhone 一點就把整頁放大，也不會自己縮回來
  ...['css-selector', 'css-animation', 'frosted-glass'].map((slug) => ({ name: `範例裡的輸入框和選單，字級至少 16px（${slug}）`, path: post(slug).url, on: ['phone', 'safari'], async run(p, assert) {
    // 電腦版 WebKit 的原生選單不管怎麼寫都是 13px（iPhone 不會），量之前先拿掉原生外觀
    const list = await p.eval(() => [...document.querySelectorAll('.prose :is(input:not([type=checkbox], [type=radio], [type=range]), select, textarea)')].filter((e) => e.getClientRects().length).map((e) => { if (e.localName === 'select') e.style.appearance = 'none'; return e }).map((e) => [e.id, parseFloat(getComputedStyle(e).fontSize), e.getBoundingClientRect().right <= innerWidth])); assert.ok(list.length)
    assert.deepEqual(list.filter(([, size, fits]) => size < 16 || !fits), [])
  } })),
]
