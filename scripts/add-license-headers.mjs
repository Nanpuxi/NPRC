#!/usr/bin/env node
// 给源码文件头部添加/更新 AARC 版权与 AGPLv3 义务提示。
// 版权头由 BEGIN/END 标记行包围，脚本据此识别并更新已存在的头：
//   - 无标记且无版权头：在文件头部插入
//   - 有标记：标记块内容与本脚本 HEADER_LINES 不一致时整体替换（措辞/年份变更后重跑即可全库更新）
//   - 无标记但含 Copyright/版权（历史遗留头）：同样整体替换
// 用法:
//   node scripts/add-license-headers.mjs           # dry-run：只报告
//   node scripts/add-license-headers.mjs --write   # 实际写入
//   node scripts/add-license-headers.mjs --check   # CI 模式：存在缺头或头过期的文件时退出码 1
// 钩子用法：.git/hooks/pre-commit 以 --check 模式调用本脚本，存在缺头或头过期的
// 文件时拒绝提交；报错后运行 --write 补齐再重新提交即可。
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join, extname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(fileURLToPath(import.meta.url), '..', '..')

const HEADER_LINES = [
    'Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).',
    '本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。',
    '你可以自由使用、修改和再分发本文件，但须保留一切版权声明；',
    '任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。',
    '完整的许可证文本见仓库根目录的 LICENSE 文件。',
]

const MARK_BEGIN = '===== AARC COPYRIGHT HEADER BEGIN ====='
const MARK_END = '===== AARC COPYRIGHT HEADER END ====='

const TARGETS = [
    { dirs: ['AARC.WebApi', 'AARC.Collab', 'AARC.Diff', 'AARC.Collab.Test', 'AARC.Diff.Test', 'AARC.WebApi.Test'], exts: ['.cs'] },
    { dirs: ['aarc-core/src', 'aarc-web/src', 'aarc-tauri/src'], exts: ['.ts', '.tsx', '.vue', '.scss', '.css'] },
    { dirs: ['aarc-tauri/src-tauri'], exts: ['.rs'] },
]

const EXCLUDED_DIRS = new Set([
    'node_modules', 'bin', 'obj', 'dist', 'target', 'temp', 'temp-build',
    '.git', '.vs', '.idea', '.vscode', 'gallery',
])
const EXCLUDED_PATTERNS = [
    /[/\\]Migrations[/\\]/,
    /apiGenerated\.ts$/,
]

const isWrite = process.argv.includes('--write')
const isCheck = process.argv.includes('--check')

// 只渲染标记块本身（不含结尾空行），保证与 parseLeading 提取出的块可直接全等比较
function renderHeaderBlock(ext) {
    if (ext === '.vue') return `<!--\n${MARK_BEGIN}\n${HEADER_LINES.join('\n')}\n${MARK_END}\n-->`
    if (ext === '.css') return `/*\n${MARK_BEGIN}\n${HEADER_LINES.join('\n')}\n${MARK_END}\n*/`
    return [MARK_BEGIN, ...HEADER_LINES, MARK_END].map(l => `// ${l}`).join('\n')
}

// 提取文件开头的注释块（候选版权头区域）；无注释块返回 null
function parseLeading(content, ext) {
    if (ext === '.vue') {
        if (!content.startsWith('<!--')) return null
        const end = content.indexOf('-->')
        return end === -1 ? null : { block: content.slice(0, end + 3), rest: content.slice(end + 3) }
    }
    if (ext === '.css') {
        if (!content.startsWith('/*')) return null
        const end = content.indexOf('*/')
        return end === -1 ? null : { block: content.slice(0, end + 2), rest: content.slice(end + 2) }
    }
    const lines = content.split('\n')
    let i = 0
    while (i < lines.length && lines[i].startsWith('//')) i++
    if (i === 0) return null
    return { block: lines.slice(0, i).join('\n'), rest: lines.slice(i).join('\n') }
}

function* walk(dir, exts) {
    for (const name of readdirSync(dir)) {
        if (EXCLUDED_DIRS.has(name)) continue
        const p = join(dir, name)
        const st = statSync(p)
        if (st.isDirectory()) {
            yield* walk(p, exts)
        } else if (exts.includes(extname(name)) && !EXCLUDED_PATTERNS.some(r => r.test(p))) {
            yield p
        }
    }
}

function existsSyncSafe(p) {
    try { statSync(p); return true } catch { return false }
}

const added = []
const updated = []
let unchanged = 0

for (const { dirs, exts } of TARGETS) {
    for (const d of dirs) {
        const abs = join(ROOT, d)
        if (!existsSyncSafe(abs)) continue
        for (const file of walk(abs, exts)) {
            const ext = extname(file)
            const wantBlock = renderHeaderBlock(ext)
            let content = readFileSync(file, 'utf8')
            const bom = content.charCodeAt(0) === 0xFEFF ? '\uFEFF' : ''
            if (bom) content = content.slice(1)
            //Windows 工作区（core.autocrlf=true）文件是 CRLF：统一成 LF 再解析比较，
            //否则每个 CRLF 文件的头部块都因 \r 与 wantBlock 不等而被误判为"头过期"，
            //重写时又产生混合行尾与多余空行；写回时按原行尾还原
            const crlf = content.includes('\r\n')
            if (crlf) content = content.replace(/\r\n/g, '\n')

            const leading = parseLeading(content, ext)
            let action
            let newContent
            if (!leading) {
                action = 'add'
                newContent = wantBlock + '\n\n' + content
            } else if (leading.block.includes(MARK_BEGIN) || /copyright|版权/i.test(leading.block)) {
                if (leading.block === wantBlock) { unchanged++; continue }
                action = 'update'
                newContent = wantBlock + '\n\n' + leading.rest.replace(/^\n+/, '')
            } else {
                action = 'add'
                newContent = wantBlock + '\n\n' + content
            }

            ;(action === 'add' ? added : updated).push(relative(ROOT, file))
            if (isWrite) writeFileSync(file, bom + (crlf ? newContent.replace(/\n/g, '\r\n') : newContent), 'utf8')
        }
    }
}

const verb = isWrite ? '' : 'would '
for (const f of added) console.log(`${verb}add    ${f}`)
for (const f of updated) console.log(`${verb}update ${f}`)
console.log(`\n新增: ${added.length}，更新: ${updated.length}，已是最新: ${unchanged}`)
if (!isWrite) console.log('（dry-run，加 --write 生效）')
if (isCheck && added.length + updated.length > 0) process.exit(1)
