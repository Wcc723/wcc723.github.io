import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COPY_BUTTON, COPY_WAIT_MS, POST_LINK, installBlogTracking, send, toolSlugOf, trackCopyCode, trackToolLink } from './track.mjs'

// 假的 window：只有 gtag，記下每次呼叫的參數（純值陣列）
function withGtag(fn, gtag) {
  const calls = []
  globalThis.window = { gtag: gtag ?? ((...args) => calls.push(args)) }
  try {
    fn(calls)
  } finally {
    delete globalThis.window
  }
  return calls
}

// fm.site.tools 的樣子（siteToolLinks() 的 slug、href），網址照 tools.json
const TOOLS = [
  { slug: 'sound-effects', href: 'https://www.casper.tw/sound-effects/zh-tw/' },
  { slug: 'illustrations', href: 'https://illustrations.casper.tw/zh-tw/' },
  { slug: 'screen', href: 'https://www.casper.tw/screen/zh-tw/' },
  { slug: 'toolbox', href: 'https://www.casper.tw/toolbox/zh-tw/' },
  { slug: 'free-fonts', href: 'https://www.casper.tw/free-fonts/' },
  { slug: 'lottery-tool', href: 'https://www.casper.tw/lottery-tool/' },
]
const POST_URL = 'https://www.casper.tw/css/2013/08/23/web-font/'

test('send：沒有 window 不丟錯、什麼都不做', () => {
  assert.equal(typeof globalThis.window, 'undefined')
  assert.doesNotThrow(() => send('copy_code', {}))
  assert.doesNotThrow(() => trackToolLink('screen'))
  assert.doesNotThrow(() => trackCopyCode())
})

test('send：有 window 但沒有 gtag 時不送', () => {
  globalThis.window = {}
  try {
    assert.doesNotThrow(() => trackToolLink('screen'))
    globalThis.window = { gtag: 'not a function' }
    assert.doesNotThrow(() => trackCopyCode())
  } finally {
    delete globalThis.window
  }
})

test('trackToolLink：select_content，content_type tool、content_id 是工具 slug，不帶別的參數', () => {
  const calls = withGtag(() => trackToolLink('sound-effects'))
  assert.deepEqual(calls, [['event', 'select_content', { content_type: 'tool', content_id: 'sound-effects' }]])
})

test('trackCopyCode：copy_code 不帶參數（用 pagePath 分文章）', () => {
  const calls = withGtag(() => trackCopyCode())
  assert.deepEqual(calls, [['event', 'copy_code', {}]])
})

test('send：gtag 丟例外時吞掉', () => {
  let tried = 0
  withGtag(() => {
    assert.doesNotThrow(() => trackToolLink('screen'))
    assert.doesNotThrow(() => trackCopyCode())
  }, () => {
    tried++
    throw new Error('gtag 壞了')
  })
  assert.equal(tried, 2)
})

test('toolSlugOf：www 的工具看路徑第一段，絕對與相對網址都算', () => {
  assert.equal(toolSlugOf('https://www.casper.tw/free-fonts/', TOOLS), 'free-fonts')
  assert.equal(toolSlugOf('https://www.casper.tw/free-fonts', TOOLS), 'free-fonts')
  assert.equal(toolSlugOf('/sound-effects/', TOOLS, POST_URL), 'sound-effects')
  assert.equal(toolSlugOf('/sound-effects/ja/search/?q=cat#top', TOOLS, POST_URL), 'sound-effects')
  assert.equal(toolSlugOf('/toolbox/favicon/', TOOLS, POST_URL), 'toolbox')
  assert.equal(toolSlugOf('http://www.casper.tw/screen/', TOOLS), 'screen')
  assert.equal(toolSlugOf('https://casper.tw/lottery-tool/', TOOLS), 'lottery-tool')
})

test('toolSlugOf：子網域工具看主機，content_id 是 slug', () => {
  assert.equal(toolSlugOf('https://illustrations.casper.tw/', TOOLS), 'illustrations')
  assert.equal(toolSlugOf('https://illustrations.casper.tw/ja/tags/cat/', TOOLS), 'illustrations')
  // www 底下的 /illustrations/ 已經撤下，不是工具
  assert.equal(toolSlugOf('https://www.casper.tw/illustrations/', TOOLS), null)
})

test('toolSlugOf：分類資料夾、只有前綴相同、別的主機都不算', () => {
  for (const href of [
    '/tools/2014/01/01/x/',
    '/tool/',
    '/categories/tools/',
    '/screenshot-xxx/',
    '/screen-saver/',
    '/sound-effectsX/',
    '/css/2013/08/23/web-font/',
    '#free-fonts',
    'https://github.com/screen/',
    'https://img.casper.tw/sound-effects/a.webp',
    'https://evil.example/www.casper.tw/screen/',
    'mailto:screen@casper.tw',
    'javascript:void(0)',
  ]) {
    assert.equal(toolSlugOf(href, TOOLS, POST_URL), null, href)
  }
})

test('toolSlugOf：壞的輸入回 null', () => {
  assert.equal(toolSlugOf('', TOOLS, POST_URL), null)
  assert.equal(toolSlugOf(null, TOOLS, POST_URL), null)
  assert.equal(toolSlugOf('/screen/', null, POST_URL), null)
  assert.equal(toolSlugOf('/screen/', undefined, POST_URL), null)
  assert.equal(toolSlugOf('/screen/', TOOLS), null, '相對網址沒有 base 解不開')
  assert.equal(toolSlugOf('/screen/', [null, { slug: 'screen' }, { slug: '', href: 'https://www.casper.tw/' }, { slug: 'screen', href: 'not a url' }], POST_URL), null)
})

// installBlogTracking 用的假 document：記下 listener，點擊時直接呼叫
function fakeDoc({ MutationObserver } = {}) {
  const listeners = {}
  const timers = []
  const doc = {
    defaultView: {
      MutationObserver,
      setTimeout: (fn, ms) => timers.push({ fn, ms }) - 1,
      clearTimeout: (id) => {
        if (timers[id]) timers[id].cleared = true
      },
    },
    addEventListener: (type, fn) => {
      listeners[type] = fn
    },
    removeEventListener: (type, fn) => {
      if (listeners[type] === fn) delete listeners[type]
    },
  }
  return { doc, listeners, timers }
}

// 文章本文裡的連結：closest(POST_LINK) 回連結本身
function postLink(href) {
  const a = { getAttribute: (name) => (name === 'href' ? href : null), baseURI: POST_URL }
  return { closest: (sel) => (sel === POST_LINK ? a : null), matches: () => false }
}

// 本文以外的連結（頁首、頁尾、側欄）：不在 .page-post .prose 裡
const outsideLink = { closest: () => null, matches: () => false }

test('installBlogTracking：文章裡點到工具送一次；中鍵（auxclick）也送，右鍵不送', () => {
  const { doc, listeners } = fakeDoc()
  installBlogTracking(doc, () => TOOLS)
  assert.deepEqual(Object.keys(listeners).sort(), ['auxclick', 'click'])
  const calls = withGtag(() => {
    listeners.click({ type: 'click', button: 0, target: postLink('/sound-effects/zh-tw/') })
    listeners.auxclick({ type: 'auxclick', button: 1, target: postLink('https://illustrations.casper.tw/') })
    listeners.auxclick({ type: 'auxclick', button: 2, target: postLink('/screen/') })
    listeners.click({ type: 'click', button: 1, target: postLink('/screen/') })
  })
  assert.deepEqual(calls, [
    ['event', 'select_content', { content_type: 'tool', content_id: 'sound-effects' }],
    ['event', 'select_content', { content_type: 'tool', content_id: 'illustrations' }],
  ])
})

test('installBlogTracking：本文以外的連結、不是工具、被 preventDefault、沒有工具清單都不送', () => {
  let tools = TOOLS
  const { doc, listeners } = fakeDoc()
  installBlogTracking(doc, () => tools)
  const calls = withGtag(() => {
    listeners.click({ type: 'click', button: 0, target: outsideLink })
    listeners.click({ type: 'click', button: 0, target: postLink('/tools/2014/01/01/x/') })
    listeners.click({ type: 'click', button: 0, target: postLink('/screen/'), defaultPrevented: true })
    listeners.click({ type: 'click', button: 0, target: null })
    listeners.click({ type: 'click', button: 0, target: { nodeType: 3 } })
    tools = undefined
    listeners.click({ type: 'click', button: 0, target: postLink('/screen/') })
  })
  assert.deepEqual(calls, [])
})

test('installBlogTracking：getTools 丟錯也不影響點擊；回傳的函式拿掉 listener', () => {
  const { doc, listeners } = fakeDoc()
  const off = installBlogTracking(doc, () => {
    throw new Error('沒有 frontmatter')
  })
  assert.doesNotThrow(() => listeners.click({ type: 'click', button: 0, target: postLink('/screen/') }))
  off()
  assert.deepEqual(Object.keys(listeners), [])
  assert.doesNotThrow(() => installBlogTracking(null, () => TOOLS)())
})

// 假的 MutationObserver：記下觀察的對象與 callback，測試自己觸發
function fakeObserverClass(log) {
  return class {
    constructor(cb) {
      this.cb = cb
      this.connected = false
      log.push(this)
    }
    observe(target, opts) {
      this.connected = true
      this.filter = opts.attributeFilter
    }
    disconnect() {
      this.connected = false
    }
    fire() {
      this.cb([])
    }
  }
}

function copyButton() {
  const classes = new Set(['copy'])
  return {
    classes,
    classList: { contains: (c) => classes.has(c) },
    matches: (sel) => sel === COPY_BUTTON,
    closest: () => null,
  }
}

test('copy_code：複製鈕出現 copied（VitePress 複製成功）才送，一次按下只送一次', () => {
  const observers = []
  const { doc, listeners, timers } = fakeDoc({ MutationObserver: fakeObserverClass(observers) })
  installBlogTracking(doc, () => TOOLS)
  const button = copyButton()
  const calls = withGtag(() => {
    listeners.click({ type: 'click', button: 0, target: button })
    assert.equal(observers.length, 1)
    assert.equal(observers[0].connected, true)
    assert.deepEqual(observers[0].filter, ['class'])
    assert.deepEqual(timers.map((t) => t.ms), [COPY_WAIT_MS])
    observers[0].fire() // 還沒有 copied：不送
    button.classes.add('copied')
    observers[0].fire()
    observers[0].fire() // 已經送過、停了
  })
  assert.deepEqual(calls, [['event', 'copy_code', {}]])
  assert.equal(observers[0].connected, false)
  assert.equal(timers[0].cleared, true)
})

test('copy_code：等不到 copied（複製失敗）就停掉不送；中鍵不算按複製鈕', () => {
  const observers = []
  const { doc, listeners, timers } = fakeDoc({ MutationObserver: fakeObserverClass(observers) })
  installBlogTracking(doc, () => TOOLS)
  const button = copyButton()
  const calls = withGtag(() => {
    listeners.auxclick({ type: 'auxclick', button: 1, target: button })
    assert.equal(observers.length, 0)
    listeners.click({ type: 'click', button: 0, target: button })
    timers[0].fn() // COPY_WAIT_MS 到了
    assert.equal(observers[0].connected, false)
    button.classes.add('copied')
    observers[0].fire()
  })
  assert.deepEqual(calls, [])
})

// DOM 把一筆 class 的變動紀錄送給每個還接著的 observer
function mutate(observers) {
  for (const o of observers.filter((x) => x.connected)) o.fire()
}

test('copy_code：上一次複製失敗、再按一次成功，只送一次（每顆鈕只留一個 observer）', () => {
  const observers = []
  const { doc, listeners, timers } = fakeDoc({ MutationObserver: fakeObserverClass(observers) })
  installBlogTracking(doc, () => TOOLS)
  const button = copyButton()
  const calls = withGtag(() => {
    listeners.click({ type: 'click', button: 0, target: button }) // 第一次：clipboard 被拒，VitePress 不加 copied
    listeners.click({ type: 'click', button: 0, target: button }) // 第二次：成功
    assert.equal(observers.length, 2)
    assert.equal(observers[0].connected, false, '再按一次先停掉上一次的 observer')
    assert.equal(timers[0].cleared, true)
    assert.equal(observers[1].connected, true)
    button.classes.add('copied')
    mutate(observers)
    observers[0].fire() // 舊的 observer 就算還收到紀錄也不送
  })
  assert.deepEqual(calls, [['event', 'copy_code', {}]])
  assert.equal(observers[1].connected, false)
  assert.equal(timers[1].cleared, true)
})

test('copy_code：連按兩次都成功各送一次；舊的計時器不會停掉新的 observer；不同的鈕互不影響', () => {
  const observers = []
  const { doc, listeners, timers } = fakeDoc({ MutationObserver: fakeObserverClass(observers) })
  installBlogTracking(doc, () => TOOLS)
  const button = copyButton()
  const other = copyButton()
  const calls = withGtag(() => {
    listeners.click({ type: 'click', button: 0, target: button })
    button.classes.add('copied')
    mutate(observers)
    listeners.click({ type: 'click', button: 0, target: button }) // copied 還在，VitePress 再 add 一次
    timers[0].fn() // 第一次的計時器（瀏覽器裡已經 clear）就算跑了也不影響第二次
    assert.equal(observers[1].connected, true)
    listeners.click({ type: 'click', button: 0, target: other })
    assert.equal(observers[1].connected, true, '按別顆鈕不停掉這顆的 observer')
    mutate([observers[1]])
    other.classes.add('copied')
    mutate([observers[2]])
  })
  assert.deepEqual(calls, [
    ['event', 'copy_code', {}],
    ['event', 'copy_code', {}],
    ['event', 'copy_code', {}],
  ])
  assert.deepEqual(observers.map((o) => o.connected), [false, false, false])
})

test('copy_code：沒有 MutationObserver 時不丟錯、不送', () => {
  const { doc, listeners } = fakeDoc()
  installBlogTracking(doc, () => TOOLS)
  const calls = withGtag(() => {
    assert.doesNotThrow(() => listeners.click({ type: 'click', button: 0, target: copyButton() }))
  })
  assert.deepEqual(calls, [])
})
