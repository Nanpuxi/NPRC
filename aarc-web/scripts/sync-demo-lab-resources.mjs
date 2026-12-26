// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * demo lab 资源同步脚本（docs/diy-custom-tool/demo-visual-inspection.md）：
 * 把三个 lab 工作区的 DIY 资源同步进 aarc-web/public/demoDataSource/，供内置
 * demo 存档（体验环境）的 dataSource 注入消费——资源在真实编辑器里目检。
 *
 * - staStyleLab/styles/*.json  → demoDataSource/staStyles.json（StaStyleResource[]，
 *   内嵌 code，单层结构）
 * - tagStyleLab/styles/*.json  → demoDataSource/tagStyles.json（TagStyleResource[]，同上）
 * - customToolLab/tools/*.json → demoDataSource/customTools/<file> + customTools.json
 *   （CustomToolResource[] 引用索引 [{name, url}]，两级结构——merge 只并引用，
 *   工具 JSON 由 customToolStore 按 url 再拉）
 *
 * 由 aarc-web 的 predev/prebuild 调用（package.json）。生成物全部 gitignore。
 * 规则：宽容解析（对象取 code / 数组取 [0]）；重名/坏文件/超限（256KB、32 条）
 * 直接报错退出——不产出半份索引让浏览器里才 errored。任一 lab 目录缺失或为空
 * 生成空数组并 warn（不拖垮其余类型）；全部缺失才退出 1。幂等（按文件名排序）。
 */

import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = path.join(repoRoot, 'aarc-web', 'public', 'demoDataSource')

const MAX_ITEM_COUNT = 32
const MAX_STYLE_SCRIPT_BYTES = 256 * 1024

/** 宽容解析（与 customToolStore.unpackToolCode / lab 驱动同口径）：对象取 code，数组取 [0].code */
function parseEntry(text, file) {
    const trimmed = text.trim()
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
            const parsed = JSON.parse(trimmed)
            if (Array.isArray(parsed))
                return parsed[0]
            return parsed
        } catch {
            throw new Error(`${file}：JSON 解析失败`)
        }
    }
    throw new Error(`${file}：应为 JSON 条目文件（{ name, code } 或包装数组）`)
}

function fail(msg) {
    console.error(`[sync-demo-lab-resources] ${msg}`)
    process.exitCode = 1
}

/** 读 lab 目录全部 *.json（只取顶层，忽略 archive/ 等子目录），返回 {file, entry}[] */
function readLabDir(dir) {
    if (!fs.existsSync(dir))
        return undefined
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()
    return files.map(f => ({
        file: f,
        entry: parseEntry(fs.readFileSync(path.join(dir, f), 'utf8'), f)
    }))
}

function checkCommon(list, label) {
    if (list.length > MAX_ITEM_COUNT)
        throw new Error(`${label} 条目过多（${list.length} 个），上限 ${MAX_ITEM_COUNT}`)
    const seen = new Set()
    for (const { file, entry } of list) {
        if (!entry || typeof entry !== 'object')
            throw new Error(`${label}/${file}：条目不是对象`)
        if (typeof entry.code !== 'string' || !entry.code.trim())
            throw new Error(`${label}/${file}：缺少非空 code 字段`)
        const size = Buffer.byteLength(entry.code, 'utf8')
        if (size > MAX_STYLE_SCRIPT_BYTES)
            throw new Error(`${label}/${file}：code ${size}B 超限（上限 ${MAX_STYLE_SCRIPT_BYTES / 1024}KB）`)
        const name = typeof entry.name === 'string' && entry.name ? entry.name : file.replace(/\.json$/, '')
        if (seen.has(name))
            throw new Error(`${label}：重名条目 "${name}"（merge 按 name 判重，重名会让更新不生效）`)
        seen.add(name)
    }
}

/** 样式类（sta/tag）：打包资源条目数组写出（name 缺省补文件名，供 merge 判重） */
function writePacked(list, label, outFile) {
    checkCommon(list, label)
    const data = list.map(({ file, entry }) => ({ ...entry, name: entry.name ?? file.replace(/\.json$/, '') }))
    fs.writeFileSync(path.join(outDir, outFile), JSON.stringify(data, null, 1))
    return data.length
}

/** 工具类：复制文件 + 生成引用索引 [{name, url}]（同步删除源侧已删除的文件） */
function writeTools(list, label) {
    checkCommon(list, label)
    const filesDir = path.join(outDir, 'customTools')
    fs.mkdirSync(filesDir, { recursive: true })
    const wanted = new Set(list.map(({ file }) => file))
    for (const stale of fs.readdirSync(filesDir).filter(f => f.endsWith('.json') && !wanted.has(f))) {
        fs.unlinkSync(path.join(filesDir, stale))
        console.log(`[sync-demo-lab-resources] 下架 ${stale}`)
    }
    const refs = []
    for (const { file, entry } of list) {
        fs.copyFileSync(path.join(repoRoot, label, file), path.join(filesDir, file))
        refs.push({
            name: entry.name ?? file.replace(/\.json$/, ''),
            url: `/demoDataSource/customTools/${file}`
        })
    }
    fs.writeFileSync(path.join(outDir, 'customTools.json'), JSON.stringify(refs, null, 1))
    return refs.length
}

const jobs = [
    { label: 'staStyleLab/styles', out: 'staStyles.json', kind: 'packed' },
    { label: 'tagStyleLab/styles', out: 'tagStyles.json', kind: 'packed' },
    { label: 'customToolLab/tools', out: 'customTools.json', kind: 'tools' },
]

fs.mkdirSync(outDir, { recursive: true })
let any = false
for (const job of jobs) {
    let list
    try {
        list = readLabDir(path.join(repoRoot, job.label))
        if (list === undefined)
            throw new Error('目录不存在')
        if (list.length === 0) {
            console.warn(`[sync-demo-lab-resources] ${job.label} 为空/无 json，写出空 ${job.out}`)
            if (job.kind === 'tools')
                writeTools([], job.label)
            else
                fs.writeFileSync(path.join(outDir, job.out), '[]')
            continue
        }
        const n = job.kind === 'tools' ? writeTools(list, job.label) : writePacked(list, job.label, job.out)
        console.log(`[sync-demo-lab-resources] ${job.label} → ${job.out}（${n} 条）`)
        any = true
    } catch (e) {
        fail(`${job.label}：${e instanceof Error ? e.message : String(e)}`)
    }
}
if (!any) {
    fail('三个 lab 目录均不可用，未产出任何文件')
}
else if (process.exitCode) {
    fail('存在错误——已写出的文件可能不完整，请修复后重跑')
}
