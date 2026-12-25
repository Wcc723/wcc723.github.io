// scripts/i18n.mjs 的測試（主站首頁規格 I.2）：check（真的文案檔要 exit 0）、stamp、rebase、report 與參數。
// stamp、rebase 一律在暫存資料夾的複本上跑，不動 source/.vitepress/i18n/home/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import siteConfig from '../source/.vitepress/site.config.mjs'
import { HOME_DIR } from '../source/.vitepress/lib/site-home.mjs'
import { STAMP_REMINDER } from '../source/.vitepress/theme/shared/shell/i18n/messages.mjs'
import { checkHome, formatReport, main, parseArgs, readHomeDir, summaryLine } from './i18n.mjs'

const AT = '2026-11-04'
const config = { ...siteConfig, home: { ...siteConfig.home, reviewers: { en: [{ id: 'casper', native: false }], ja: [{ id: 'yuki', native: true }] } } }

async function withCopy(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casper-i18n-'))
  try {
    for (const f of fs.readdirSync(HOME_DIR)) fs.copyFileSync(path.join(HOME_DIR, f), path.join(dir, f))
    return await fn(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
async function run(argv, opts = {}) {
  const logs = []
  const code = await main(argv, { log: (m) => logs.push(m), today: AT, ...opts })
  return { code, out: logs.join('\n') }
}
const readJson = (dir, code) => JSON.parse(fs.readFileSync(path.join(dir, `${code}.json`), 'utf8'))
const writeJson = (dir, code, v) => fs.writeFileSync(path.join(dir, `${code}.json`), `${JSON.stringify(v, null, 2)}\n`)

test('check：真的文案檔過 G1，exit 0；每個 roadmap 語系一行摘要', async () => {
  const { code, out } = await run(['check'])
  assert.equal(code, 0, out)
  assert.match(out, /G1 通過/)
  for (const c of siteConfig.home.roadmap) assert.match(out, new RegExp(`^  ${c}：`, 'm'))
  assert.match(out, /  zh-cn：沒有文案檔/)
  // en 2026-11-05 站長審過（casper）；ja、ko、de、es 照 0010 由站長看回譯後蓋章，審完前是 unreviewed
  assert.match(out, /  en：ok，/)
  for (const c of ['ja', 'ko', 'de', 'es']) assert.match(out, new RegExp(`  ${c}：(ok|unreviewed（\\d+ 個 key 未審）)，`))
  const { errors, rows } = checkHome()
  assert.deepEqual(errors, [])
  assert.deepEqual(rows.map((r) => r.code), ['en', 'zh-cn', 'ja', 'ko', 'de', 'es'])
  assert.deepEqual([...readHomeDir().files.keys()], ['en', 'ja', 'ko', 'de', 'es'])
})

test('check：G1 的錯誤（多一個 key、檔名不對、缺正本、不在 roadmap）exit 1', () => withCopy(async (dir) => {
  const ja = readJson(dir, 'ja')
  ja.hero.extra = 'もう一つ'
  writeJson(dir, 'ja', ja)
  fs.writeFileSync(path.join(dir, 'it.json'), '{}\n')
  const r = await run(['check'], { dir })
  assert.equal(r.code, 1)
  assert.match(r.out, /i18n\/home\/it\.json：檔名不是外語首頁的語系代碼/)
  assert.match(r.out, /hero\.extra/)
  fs.rmSync(path.join(dir, 'it.json'))
  fs.rmSync(path.join(dir, 'en.json'))
  assert.match((await run(['check'], { dir })).out, /缺正本 i18n\/home\/en\.json/)
  const noKo = { ...siteConfig, home: { ...siteConfig.home, roadmap: ['en', 'ja', 'de'] } }
  assert.match(checkHome({ config: noKo }).errors.join('\n'), /ko\.json：ko 不在 site\.config\.mjs 的 home\.roadmap/)
}))

test('stamp：寫進 $meta.review，提醒蓋章的意義；不在 home.reviewers 的人不能蓋', () => withCopy(async (dir) => {
  const r = await run(['stamp', '--locale', 'en', '--by', 'casper', '--at', AT], { dir, config })
  assert.equal(r.code, 0, r.out)
  assert.ok(r.out.startsWith(STAMP_REMINDER))
  assert.match(r.out, /已蓋章：i18n\/home\/en\.json（全部 key，casper，2026-11-04）/)
  const en = readJson(dir, 'en')
  assert.ok(Object.keys(en.$meta.review).length > 5)
  assert.ok(Object.values(en.$meta.review).every((rec) => rec.by === 'casper' && rec.at === AT))
  await run(['stamp', '--locale', 'ja', '--by', 'yuki', '--keys', 'hero.lead,tools.h2', '--at', AT], { dir, config })
  // ja 已由 casper 整份蓋過（0010，2026-11-06）：只看 yuki 這次蓋的兩個 key
  const jaReview = readJson(dir, 'ja').$meta.review
  assert.deepEqual(Object.keys(jaReview).filter((k) => jaReview[k].by === 'yuki').sort(), ['hero.lead', 'tools.h2'])
  await assert.rejects(run(['stamp', '--locale', 'ja', '--by', 'someone', '--at', AT], { dir, config }))
  assert.match(summaryLine(checkHome({ config, dir }).rows.find((x) => x.code === 'en')), new RegExp(`en：ok，${config.home.locales.includes('en') ? '已開放' : '未開放'}`))
}))

test('stamp：AI 的章（workspace 決策 0027）真的設定每個語系都能蓋，要寫兩家；站長蓋過而且字沒改的不動；AI 不能 rebase', () => withCopy(async (dir) => {
  const ai = ['--by', 'ai-cross', '--ai', 'gemini,codex', '--at', '2026-12-23']
  const before = readJson(dir, 'ja')
  const [first] = Object.keys(before.$meta.review)
  delete before.$meta.review[first]
  writeJson(dir, 'ja', before)
  const r = await run(['stamp', '--locale', 'ja', ...ai], { dir, config: siteConfig })
  assert.equal(r.code, 0, r.out)
  const after = readJson(dir, 'ja').$meta.review
  assert.deepEqual([after[first].by, after[first].ai], ['ai-cross', ['gemini', 'codex']])
  // 只比站長的章：AI 的章重蓋會換成這次的日期與兩家，正式檔案哪一天審的不影響這個測試
  const human = Object.entries(before.$meta.review).filter(([, v]) => v.by !== 'ai-cross')
  assert.ok(human.length > 0)
  for (const [key, stamp] of human) assert.deepEqual(after[key], stamp, key)
  assert.match(r.out, /站長蓋過而且字沒改的 \d+ 個 key 不動/)
  assert.equal(checkHome({ config: siteConfig, dir }).errors.length, 0)
  for (const code of siteConfig.home.locales) assert.equal((await run(['stamp', '--locale', code, ...ai], { dir, config: siteConfig })).code, 0, code)
  await assert.rejects(run(['stamp', '--locale', 'ja', '--by', 'ai-cross', '--ai', 'codex', '--at', AT], { dir, config: siteConfig }), /兩家不同公司/)
  await assert.rejects(run(['rebase', '--key', first, '--reason', 'x', ...ai], { dir, config: siteConfig }), /AI 不能 rebase/)
}))

test('rebase：正本改了字但意思不變，已審的譯文跟著換基準，記在 $meta.rebases', () => withCopy(async (dir) => {
  await run(['stamp', '--locale', 'en', '--by', 'casper', '--at', AT], { dir, config })
  await run(['stamp', '--locale', 'ja', '--by', 'yuki', '--at', AT], { dir, config })
  const en = readJson(dir, 'en')
  en.tools.h2 = `${en.tools.h2} `
  writeJson(dir, 'en', en)
  await run(['stamp', '--locale', 'en', '--by', 'casper', '--keys', 'tools.h2', '--updated', '--at', AT], { dir, config })
  assert.match(formatReport({ config, dir }), /tools\.h2\s+ok\s+outdated/)
  const r = await run(['rebase', '--key', 'tools.h2', '--by', 'casper', '--reason', '只多了空白', '--at', AT], { dir, config })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /已 rebase tools\.h2：ja/)
  assert.deepEqual(readJson(dir, 'ja').$meta.rebases, [{ key: 'tools.h2', by: 'casper', at: AT, reason: '只多了空白' }])
  assert.match(formatReport({ config, dir }), /tools\.h2\s+ok\s+ok/)
  // 重跑同一個 rebase：已經對到新原文，不多記一筆
  assert.match((await run(['rebase', '--key', 'tools.h2', '--by', 'casper', '--reason', '只多了空白', '--at', AT], { dir, config })).out, /沒有語系的 tools\.h2 需要 rebase/)
  assert.equal(readJson(dir, 'ja').$meta.rebases.length, 1)
  // 譯文自己改過（c 不符）的不 rebase
  const ja = readJson(dir, 'ja')
  ja.tools.lead = `${ja.tools.lead}。`
  writeJson(dir, 'ja', ja)
  assert.match((await run(['rebase', '--key', 'tools.lead', '--by', 'casper', '--reason', 'x', '--at', AT], { dir, config })).out, /沒有語系的 tools\.lead 需要 rebase/)
  await assert.rejects(run(['rebase', '--key', 'tools.h2', '--by', 'yuki', '--reason', 'x', '--at', AT], { dir, config }), /要由正本 en 的審稿人宣告/)
}))

test('report：列是 key、欄是語系，最後列出沒有文案檔的語系', () => {
  const text = formatReport()
  const lines = text.split('\n')
  assert.match(lines[0], /正本 en；已開放：/)
  assert.match(lines[1], /^key\s+en\s+ja\s+ko\s+de\s+es$/)
  assert.match(text, /^hero\.lead\s+ok(\s+(ok|unreviewed)){4}$/m)
  assert.equal(lines.at(-1), '沒有文案檔：zh-cn')
})

test('parseArgs', () => {
  assert.equal(parseArgs([]).command, 'check')
  assert.deepEqual(parseArgs(['stamp', '--locale', 'ja', '--by', 'yuki', '--keys', 'a, b', '--updated']).keys, ['a', 'b'])
  assert.throws(() => parseArgs(['publish']), /不認得的指令/)
  assert.throws(() => parseArgs(['stamp', '--locale', 'ja']), /stamp 要給 --locale 與 --by/)
  assert.throws(() => parseArgs(['rebase', '--key', 'a', '--by', 'casper']), /rebase 要給 --key、--by 與 --reason/)
  assert.throws(() => parseArgs(['check', '--at', '11/04']), /--at 要是 YYYY-MM-DD/)
  assert.throws(() => parseArgs(['stamp', '--by']), /--by 要接一個值/)
  assert.throws(() => parseArgs(['check', '--x']), /不認得的參數/)
})
