import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { keepScroll, withoutRouterScroll } from './keep-scroll.mjs'

const root = dirname(createRequire(import.meta.url).resolve('vitepress/package.json'))
const file = join(root, 'dist/client/app/router.js')
const source = readFileSync(file, 'utf8')

test('裝著的 VitePress：loadPage 的兩次捲動都拿掉，點頁內連結的捲動留著', () => {
  const load = (code) => code.slice(code.indexOf('async function loadPage'), code.indexOf("window.addEventListener('click'"))
  assert.match(load(source), /window\.scrollTo\(0, scrollPosition\)/)
  const out = withoutRouterScroll(source)
  assert.doesNotMatch(load(out), /scrollTo\(/)
  assert.match(out, /export function scrollTo\(/)
  assert.equal(source.length - out.length, 'window.scrollTo(0, scrollPosition);scrollTo(target, targetLoc.hash);'.length)
})

test('VitePress 改版後找不到原文，或出現兩次，都要失敗', () => {
  assert.throws(() => withoutRouterScroll('go()'), /出現 0 次/)
  assert.throws(() => withoutRouterScroll(source + source), /出現 2 次/)
})

test('外掛只動 router.js；整次建置都沒經過它就失敗', () => {
  const plugin = keepScroll()
  const errors = []
  const ctx = { error: (m) => errors.push(m) }
  assert.equal(plugin.transform(source, '/x/vitepress/dist/client/app/index.js'), null)
  plugin.buildEnd.call(ctx)
  assert.equal(errors.length, 1)
  assert.ok(plugin.transform(source, file).code)
  plugin.buildEnd.call(ctx)
  assert.equal(errors.length, 1)
})
