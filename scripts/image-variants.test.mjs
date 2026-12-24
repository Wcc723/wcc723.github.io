import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { CARD, BODY_MAX, makeVariants, worthIt } from './image-variants.mjs'
import { checkImages } from './audit-build.mjs'

const noise = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 40 } } })

test('worthIt：省不到三成或 20 KB 就不換', () => {
  assert.equal(worthIt(100_000, 60_000), true)
  assert.equal(worthIt(100_000, 75_000), false)
  assert.equal(worthIt(25_000, 6_000), false)
})

test('makeVariants：封面裁成卡片的兩倍大，內文縮到上限以內，回傳原圖寬高', async () => {
  const png = await noise(2000, 900).png().toBuffer()
  const v = await makeVariants(png, { card: true, body: true })
  assert.deepEqual([v.w, v.h], [2000, 900])
  const card = await sharp(v.card).metadata()
  assert.deepEqual([card.format, card.width, card.height], ['webp', CARD.w, CARD.h])
  const body = await sharp(v.body).metadata()
  assert.deepEqual([body.format, body.width, body.height], ['webp', BODY_MAX, 648])
})

test('makeVariants：小圖不放大、不換；直拍的照片照轉正後的寬高', async () => {
  const small = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#fff' } }).png().toBuffer()
  assert.deepEqual(await makeVariants(small, { body: true }), { w: 200, h: 100 })
  const turned = await noise(400, 300).withMetadata({ orientation: 6 }).jpeg().toBuffer()
  const v = await makeVariants(turned, {})
  assert.deepEqual([v.w, v.h], [300, 400])
})

test('makeVariants：動圖照舊用原圖', async () => {
  const frame = await noise(300, 300).raw().toBuffer()
  const other = Buffer.from(frame.map((x) => 255 - x)) // 兩格要不同，一樣的會被合成一格
  const gif = await sharp(Buffer.concat([frame, other]), { raw: { width: 300, height: 600, channels: 3, pageHeight: 300 } }).gif({ delay: [100, 100] }).toBuffer()
  assert.deepEqual(Object.keys(await makeVariants(gif, { card: true, body: true })), ['w', 'h'])
})

test('audit 的 images：沒壓縮過的圖、沒有縮圖的封面要擋下來，別人網站的圖不管', () => {
  const u = (n) => `https://img.casper.tw/posts/x/${n}.png`
  const post = { published: true, url: '/life/x/', thumbnail: u('cover'), content: `![](${u('a')}) ![](https://example.com/b.png)` }
  const run = (images) => checkImages({ posts: [post] }, images).failures
  const row = { w: 1, h: 1 }
  assert.equal(run({ [u('cover')]: { ...row, asCard: true }, [u('a')]: row }).length, 0)
  assert.equal(run({ [u('cover')]: { ...row, asCard: true } }).length, 1)
  assert.equal(run({ [u('cover')]: row, [u('a')]: row }).length, 1)
})
