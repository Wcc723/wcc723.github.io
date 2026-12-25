// 已經在畫面上的內容不准被清掉。每一頁都是預先產生的完整 HTML，程式只是來接手；接手出了狀況，寧可沒有互動，也不能動到讀者正在看的東西。
// 建置時改兩個套件的原始碼，跟 keep-scroll.mjs 同一個做法：沒有設定可以關，找不到原文就讓建置失敗，換版時一定會發現。
//
// 1. VitePress 的 router.js：這一頁的程式檔載不到（斷線、舊檔不在、被過濾軟體擋掉），重試也失敗，就改用「找不到頁面」的資料，
//    再把整頁換掉。網址其實是對的。改成停在那裡不接手，伺服器給的內容留著。真的不存在的網址拿到的是 404.html，那一頁沒有程式，不經過這裡。
//
// 2. Vue 接手（hydration）時照順序一個一個對節點，對不上就刪掉重做。自動廣告不等人，常常比 Vue 早一步把 div.google-auto-placed 插進文章；
//    建置後的文章只記「有幾個區塊」，插進一個廣告就少算一個，最後那個區塊被當成多出來的刪掉。改成：
//      - 認得的廣告（AD）：數節點時直接跳過，留在原地。
//      - 認不得的（廣告外面多包一層、多出來的空白或註解、擴充功能插的東西）：往後找這裡真正該接的那一個，跳過的留著不刪；
//        文章因此少算的區塊排在最後，也留著不刪。往後也找不到，才照 Vue 原本的做法重做那一個節點。
//    節點本身就對得上時一律照 Vue 原本的走，所以沒有人插東西的時候跟原本一樣。
//    只管接手那一刻。互動範例之後自己改寫整段文字時，插在那段文字裡面的東西會不見。之後如果讓 Vue 搬動、拿掉一段裡面有廣告的內容（KeepAlive、Teleport、v-if 包住文章），廣告會跟著被搬或拿掉；這個站都是整頁載入，沒有這樣用。
//    限制：兩個晚載的元件緊鄰、外框標籤和類別又一樣，前面剛好有認不得的東西，會接錯。這個站沒有這種排法，要加的話給它們不同的類別。
//    廣告在哪些頁載、什麼時候載都沒有動（workspace docs/architecture/ads.md）。要退回：config.mts 拿掉 keepContent()。

const file = (path) => new RegExp(`[\\\\/]${path.replaceAll('.', '\\.').replaceAll('/', '[\\\\/]')}(?:\\?.*)?$`)

const ROUTER = {
  id: file('vitepress/dist/client/app/router.js'),
  name: 'VitePress 的 router.js',
  edits: [[
    `latestPendingPath = null;
                route.path = inBrowser ? pendingPath : withBase(pendingPath);
                route.component = fallbackComponent ?`,
    `latestPendingPath = null;
                if (inBrowser && document.getElementById('app')?.firstElementChild) {
                    console.warn('[blog] 這一頁的程式檔載不到，內容照原樣留著，重新整理就會恢復互動', err);
                    return route.component ? undefined : new Promise(() => { });
                }
                route.path = inBrowser ? pendingPath : withBase(pendingPath);
                route.component = fallbackComponent ?`
  ]]
}

// 放進 createHydrationFunctions 開頭的小工具。nextNodeOf 是 Vue 原本的 nextSibling，Text、Comment、Static、Fragment、isComment 是同一個檔裡的
const HELPERS = `
  // 自動廣告放進內容的元素。這個站自己不輸出這兩個 class（audit 的 ads 會擋）
  const AD = ".google-auto-placed, .adsbygoogle";
  const isAd = (n) => n.nodeType === 1 && n.matches(AD);
  const skipAds = (n) => {
    while (n && isAd(n)) n = nextNodeOf(n);
    return n;
  };
  const nextSibling = (n) => skipAds(nextNodeOf(n));
  // 裡面只有廣告、沒有別的東西的外框。有 Vue 自己的占位註解（空的、[、]）就是這個站的
  const hollow = (n) => n.nodeType === 8 && !["", "[", "]"].includes(n.data) || n.nodeType === 3 && !n.data.trim() || n.nodeType === 1 && (isAd(n) || [...n.childNodes].every(hollow));
  // 已經有人接手的元素：不能再給第二個（晚載的元件比後面的晚到）
  const taken = new WeakSet();
  const blank = (n) => n.nodeType === 3 && n.data !== " " && !n.data.trim();
  const lines = (t) => t.replace(/\\r\\n|\\r/g, "\\n");
  // 元素自己的文字：排版用的空白和別的元素裡的字不算
  const ownText = (el, want) => [...el.childNodes].filter((n) => n.nodeType === 3 && (!blank(n) || n.data === want)).map((n) => n.data).join("");
  // 這個節點是不是 vnode 要接的那一個。strict：連 class、id、文字都要對；不 strict：種類對就好，跟 Vue 原本的標準一樣
  const fits = (n, { type, props, children, shapeFlag }, strict) => {
    const kind = n.nodeType, start = kind === 8 && n.data === "[";
    // 相鄰的文字在 HTML 裡會併成一個，所以比開頭
    if (type === Text) return !children || kind === 3 && (!strict || n.data.startsWith(children));
    if (type === Static) return kind !== 8 || start;
    if (type === Fragment) return start;
    if (shapeFlag & 64) return kind === 8 && n.data === "teleport start";
    if (type !== Comment && typeof type !== "string") return true;
    // <Transition appear> 的內容放在 <template> 裡，Vue 自己會拿出來
    if (isTemplateNode(n)) return true;
    if (type === Comment) return kind === 8 && !start && n.data !== "]" && (!strict || n.data === (children || ""));
    if (kind !== 1 || n.tagName.toLowerCase() !== type.toLowerCase()) return false;
    const cls = props && (props.class || props.className), want = typeof cls === "string" ? cls.split(/\\s+/).filter(Boolean) : [];
    const named = want.length > 0 && want.every((c) => n.classList.contains(c));
    if (!named && n.querySelector(AD) && hollow(n)) return false;
    if (!strict) return true;
    // 伺服器端用同一份資料畫的，這些一定一樣；不一樣又找不到更像的，還是會回來接這一個
    if (n.id !== String((props && props.id) ?? "")) return false;
    if (props && typeof props.href === "string" && n.getAttribute("href") !== props.href) return false;
    if (typeof children === "string" && lines(ownText(n, children)).trim() !== lines(children).trim()) return false;
    if (named) return true;
    if (want.length || n.classList.length) return false;
    if (typeof children === "string") return true;
    // 沒有類別可以認：裡面第一個元素的標籤要對
    const kid = Array.isArray(children) && children.find((c) => c && typeof c.type === "string");
    if (kid && ![...n.childNodes].some((c) => c.nodeType === 1 && (isTemplateNode(c) || c.tagName.toLowerCase() === kid.type.toLowerCase()))) return false;
    return n.hasChildNodes() || !children || !children.length;
  };
  // 從 n 往後找同一層裡 vnode 要接的那一個；別的片段（<!--[--> 到 <!--]-->）整段跳過，碰到自己這一段的結尾就停。都沒有就是 n
  const seek = (n, vnode) => {
    // 文字：對得上，或本來就是有字的，就是它。只有要的是字、眼前卻是空白時才往後找
    if (vnode.type === Text && n.nodeType === 3 && (n.data.trim() || n.data.startsWith(vnode.children))) return n;
    for (const strict of [true, false]) {
      for (let m = n, depth = 0; m; m = nextSibling(m)) {
        if (!depth && !taken.has(m) && fits(m, vnode, strict)) return m;
        if (m.nodeType === 8 && m.data === "[") depth++;
        else if (m.nodeType === 8 && m.data === "]" && --depth < 0) break;
      }
    }
    // 都不像，照 Vue 原本的當成不一致處理；但已經有人接手的不能拿來重做
    let m = n;
    while (m && taken.has(m)) m = nextSibling(m);
    return m && !(m.nodeType === 8 && m.data === "]") ? m : n;
  };
  // 固定的區塊還沒數完就碰到這些，是別人插的。建置後的文章只記數量、內容是空的（lean），這時區塊之間不會有註解，空白也只會是一個空格（generateBundle 會查）；
  // 內容還在的不一定，註解和空白都照原本的數，只跳過廣告的外框
  const skipInStatic = (n, lean) => {
    while (n && (lean && (n.nodeType === 8 || blank(n)) || n.nodeType === 1 && n.querySelector(AD) && hollow(n))) n = nextSibling(n);
    return n;
  };
  // 只有文字的元素裡多了別的東西：只比它自己的文字，一樣就不動
  const textOf = (el, want) => el.childNodes.length > 1 && lines(ownText(el, want)).trim() === lines(want).trim() ? want : el.textContent;
  // 這一段片段的結尾
  const closing = (n) => {
    for (let depth = 0; n; n = nextSibling(n)) {
      if (n.nodeType === 8 && n.data === "[") depth++;
      else if (n.nodeType === 8 && n.data === "]" && --depth < 0) return n;
    }
    return null;
  };
`

const HYDRATION = {
  id: file('@vue/runtime-core/dist/runtime-core.esm-bundler.js'),
  name: 'Vue 的 runtime-core',
  // 只動 createHydrationFunctions：接手以後的更新、卸載照 Vue 原本的走
  from: 'function createHydrationFunctions(rendererInternals) {',
  to: 'const resourceProps = ',
  edits: [
    ['    p: patch,\n    o: {', '    p: patch,\n    n: nextHostOf,\n    o: {'],
    ['      nextSibling,\n      parentNode,\n', '      nextSibling: nextNodeOf,\n      parentNode,\n'],
    ['  } = rendererInternals;\n', `  } = rendererInternals;\n${HELPERS}`],
    ['hydrateNode(container.firstChild, vnode,', 'hydrateNode(skipAds(container.firstChild), vnode,'],
    ['          el.firstChild,\n', '          skipAds(el.firstChild),\n'],
    ['return el.nextSibling;', 'taken.add(el);\n    return nextSibling(el);'],
    // 先找到該接的那一個。它是元件的最外層時，元件記的節點也要一起換（Vue 自己在重做節點時也這樣做）
    ['    const isFragmentStart = isComment(node) && node.data === "[";\n', `    const given = node;
    node = seek(node, vnode);
    if (node !== given && parentComponent && parentComponent.subTree === vnode) {
      parentComponent.vnode.el = node;
      updateHOCHostEl(parentComponent, node);
    }
    const isFragmentStart = isComment(node) && node.data === "[";
`],
    // 元件最後接到的不是原本給的那一個，下一個就從它後面算起
    [`            subTree.el = node;
            vnode.component.subTree = subTree;
          }
`, `            subTree.el = node;
            vnode.component.subTree = subTree;
          } else if (vnode.el !== node) {
            nextNode = skipAds(nextHostOf(vnode));
          }
`],
    ['if (isText && !optimized) {', 'if (isText && !optimized && (node = seek(node, vnode)).nodeType === 3) {'],
    ['const { textContent } = el;', 'const textContent = textOf(el, clientText);'],
    // 區塊不夠數（被別的程式拿走）時不要當掉
    ['for (let i = 0; i < vnode.staticCount; i++) {', 'for (let i = 0; i < vnode.staticCount && (nextNode = skipInStatic(nextNode, needToAdoptContent)); i++) {'],
    // 每一個都先當成結尾，數不夠的時候才不會沒有結尾（卸載時會丟錯）
    ['            if (i === vnode.staticCount - 1) {\n              vnode.anchor = nextNode;\n            }\n', '            vnode.anchor = nextNode;\n'],
    ['return isFragmentStart ? nextSibling(nextNode) : nextNode;', 'return isFragmentStart && nextNode ? nextSibling(nextNode) : nextNode;'],
    // 多出來的留著，不刪
    [`        while (next) {
          const cur = next;
          next = next.nextSibling;
          remove(cur);
        }
`, ''],
    ['    if (next && isComment(next) && next.data === "]") {\n      return nextSibling(vnode.anchor = next);', '    const end = closing(next);\n    if (end) {\n      return nextSibling(vnode.anchor = end);']
  ]
}

/** 照清單改，每一句都要剛好出現一次 */
function patch(code, { name, from, to, edits }) {
  const once = (text, part) => {
    const n = text.split(part).length - 1
    if (n !== 1) throw new Error(`keep-content：${name} 裡「${part.trim()}」出現 ${n} 次，應該是 1 次。套件換版後要重看 lib/keep-content.mjs`)
  }
  let head = '', body = code, tail = ''
  if (from) {
    once(code, from)
    once(code, to)
    const a = code.indexOf(from), b = code.indexOf(to)
    if (b < a) throw new Error(`keep-content：${name} 裡「${to.trim()}」跑到前面去了。套件換版後要重看 lib/keep-content.mjs`)
    head = code.slice(0, a)
    body = code.slice(a, b)
    tail = code.slice(b)
  }
  for (const [before, after] of edits) {
    once(body, before)
    body = body.replace(before, () => after)
  }
  return head + body + tail
}
export const keepPageOnLoadError = (code) => patch(code, ROUTER)
export const keepForeignNodes = (code) => patch(code, HYDRATION)

// 壓縮後還認得出來的字：客戶端的輸出裡兩個都要有，才算真的改到
const MARKS = [['[blog] 這一頁的程式檔載不到', ROUTER], ['.google-auto-placed, .adsbygoogle', HYDRATION]]
const VOID = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i
/** 這段 HTML 最外層有沒有註解，或不是剛好一個空格的空白：lean 版接手時會把這兩種當成別人插的 */
function looseTop(html) {
  let depth = 0
  for (const [, note, end, tag, self, text] of html.matchAll(/(<!--[\s\S]*?-->)|<(\/?)([a-z][^\s/>]*)(?:"[^"]*"|'[^']*'|[^>"'])*?(\/?)>|([^<]+|<)/gi)) {
    if (tag) { if (end) depth--; else if (!self && !VOID.test(tag)) depth++ } else if (!depth && (note || (text !== ' ' && !text.trim()))) return true
  }
  return false
}
/** 程式檔裡有哪些 createStaticVNode 的內容，最外層有註解或多的空白 */
export function staticNotes(code) {
  return [...code.matchAll(/\(\s*(`(?:[^`\\]|\\[\s\S])*`|'(?:[^'\\]|\\[\s\S])*'|"(?:[^"\\]|\\[\s\S])*")\s*,\s*\d+\s*\)/g)]
    .map(([, s]) => s.slice(1, -1).replace(/\\(?:n|t|([\s\S]))/g, (m, c) => c ?? (m === '\\n' ? '\n' : '\t'))).filter((html) => html.includes('<') && looseTop(html)).map((html) => html.slice(0, 80))
}

/** Vite 外掛（config.mts 的 vite.plugins）。客戶端和伺服器端各建一次、共用這一個外掛：每次建置重新數，伺服器端不打包 Vue，不查 */
export function keepContent() {
  let left = new Set(), ssr = false
  return {
    name: 'blog:keep-content',
    // 開發伺服器沒有預先產生的 HTML，沒有東西要留
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      ssr = !!config.build.ssr
      left = new Set([ROUTER, HYDRATION])
    },
    transform(code, id) {
      const target = [ROUTER, HYDRATION].find((t) => t.id.test(id))
      if (!target) return null
      const out = patch(code, target)
      left.delete(target)
      return { code: out, map: null }
    },
    generateBundle(_, bundle) {
      if (ssr) return
      const chunks = Object.values(bundle).filter((c) => c.type === 'chunk')
      for (const [mark, t] of MARKS) if (left.has(t) || !chunks.some((c) => c.code.includes(mark))) this.error(`keep-content：客戶端的程式檔裡沒有改過的${t.name}，路徑或打包方式可能變了`)
      for (const c of chunks) for (const html of staticNotes(c.code)) this.error(`keep-content：${c.fileName} 的固定區塊最外層有註解或多的空白「${html}」，接手時會被當成別人插的。拿掉它，或重看 lib/keep-content.mjs 的 skipInStatic`)
    }
  }
}
