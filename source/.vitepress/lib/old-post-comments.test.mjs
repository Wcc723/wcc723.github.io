// 留言區已經拿掉：請讀者留言的句子都改成到聯絡頁
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const dir = new URL('../../_posts/', import.meta.url)
const POSTS = [
  '2013-12-16-banner-slider', '2014-06-24-d3-js-intro', '2014-10-29-Ironman-30-days-30', '2015-12-20-replace-compass-with-node-sass',
  '2018-10-15-frontend-design-holy-road', '2018-11-09-communication-tools', '2020-10-05-js-for-loop-vs-for-each', '2021-09-14-js-console', '2021-09-17-resume-skills',
]

test('9 篇都連到聯絡頁，不再請讀者在下面留言', () => {
  for (const name of POSTS) {
    const src = fs.readFileSync(new URL(`${name}.md`, dir), 'utf8')
    assert.ok(src.includes('到[聯絡頁](/contact/)'), name)
    assert.ok(!/下方留言|在下留言|底下留言|歡迎留言|留言給我/.test(src), name)
  }
})
