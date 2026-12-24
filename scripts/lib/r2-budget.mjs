/**
 * R2 每天上傳上限的接頭（站長 2026-12-24：每天 800 MB，整個帳號所有 bucket 加起來）。
 * 正本是 workspace 的 scripts/r2-budget.mjs，上限在 workspace 的 config/r2-budget.json，只有站長能改。這份各 repo 相同。
 * 傳第一個檔之前呼叫 reserveR2()，放不下會丟錯，一個都不要傳。找不到正本也丟錯，不當成沒有上限。
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** 這個 repo 在 <workspace>/projects/<name>；git worktree 放在哪裡都找得到 */
function budgetFile() {
  const git = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim()
  const workspace = process.env.CASPER_WORKSPACE || join(dirname(git), '../..')
  const file = join(workspace, 'scripts/r2-budget.mjs')
  if (!existsSync(file)) throw new Error(`找不到 ${file}，不能確認 R2 今天的上限，先不上傳。先把 workspace 更新到最新（或用 CASPER_WORKSPACE 指到它）`)
  return file
}

/**
 * @param {{ bucket: string, bytes: number, files: number, label: string }} batch bytes 只算真的要傳的，已經在 R2 上的不算
 * @returns {Promise<{ started: (bytes: number) => void, finish: () => void }>} 每個檔開始傳之前叫 started(大小)，全部結束叫 finish()
 */
export async function reserveR2(batch) {
  return (await import(pathToFileURL(budgetFile()).href)).reserve(batch)
}

/** 只問放不放得下，不佔額度：一次工作分幾批傳時，全部開始之前先問一次。放不下一樣丟錯 @param {{ bytes: number, label: string }} batch */
export async function checkR2(batch) {
  return (await import(pathToFileURL(budgetFile()).href)).check(batch)
}
