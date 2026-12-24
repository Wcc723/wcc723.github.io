import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMarkdownRenderer } from 'vitepress'
import { bodyVariant, cardVariant, imageVariantsPlugin, postImages } from './image-variants.mjs'

const A = 'https://img.casper.tw/a.png'
const B = 'https://firebasestorage.googleapis.com/o/b.png?alt=media&token=1'
const images = { [A]: { w: 800, h: 400, card: 'variants/a-card.webp', body: 'variants/a-body.webp' }, [B]: { w: 50, h: 20 }, 'https://img.casper.tw/gone.png': { gone: 403 } }
const md = await createMarkdownRenderer(process.cwd(), { config: (m) => { m.use(imageVariantsPlugin, { images }) } }, '/')

test('cardVariant、bodyVariant：沒有縮小版回 null', () => {
  assert.equal(cardVariant(A, images), 'https://img.casper.tw/variants/a-card.webp')
  assert.equal(cardVariant(B, images), null)
  assert.equal(cardVariant(null, images), null)
  assert.equal(bodyVariant(A, images), 'https://img.casper.tw/variants/a-body.webp')
  assert.equal(bodyVariant(B, images), null)
})

test('內文圖：src 不變，加 srcset 與寬高，第二張起延遲載入', () => {
  const html = md.render(`![x](${A})\n\n![y](${B})`)
  assert.match(html, /<img src="https:\/\/img\.casper\.tw\/a\.png" alt="x" srcset="https:\/\/img\.casper\.tw\/variants\/a-body\.webp" width="800" height="400" decoding="async">/)
  assert.match(html, /<img src="https:\/\/firebasestorage[^"]+token=1" alt="y" width="50" height="20" loading="lazy" decoding="async">/)
  assert.equal((html.match(/loading="lazy"/g) ?? []).length, 1)
})

test('HTML 的 <img>：只加 srcset 與延遲載入，作者寫的屬性不動；不在清單、原圖打不開的不動', () => {
  const html = md.render(`<p><img src="${A}" width="300" loading="eager"></p>\n\n<img src="${B.replace('&', '&amp;')}">`)
  assert.match(html, /<img srcset="[^"]+a-body\.webp" decoding="async" src="[^"]+a\.png" width="300" loading="eager">/)
  assert.match(html, /<img loading="lazy" decoding="async" src="https:\/\/firebase/)
  assert.equal(md.render('![](https://example.com/z.png)'), '<p><img src="https://example.com/z.png" alt=""></p>\n')
  assert.equal(md.render('![](https://img.casper.tw/gone.png)'), '<p><img src="https://img.casper.tw/gone.png" alt=""></p>\n')
})

test('postImages：thumbnail、Markdown 與 HTML 的圖，註解裡的不算', () => {
  assert.deepEqual(postImages({ thumbnail: A, content: `<!-- ![](https://img.casper.tw/no.png) -->\n![](${B})\n<img alt="" src="https://img.casper.tw/c.jpg">` }), [A, B, 'https://img.casper.tw/c.jpg'])
})

test('postImages、外掛：網址有空白的 <…> 寫法、data-src 不會被當成 src', () => {
  assert.deepEqual(postImages({ content: '![](<https://img.casper.tw/images/a 1.png>)\n<img data-src="x.png" src="y.png">' }), ['https://img.casper.tw/images/a%201.png', 'y.png'])
})
