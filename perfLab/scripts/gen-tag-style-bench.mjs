// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 生成 perfLab 用例存档 tag-style-bench.json：100 个 forId 线路标签分属 100 条
 * 线路（线路端点置于画布外——线路/点被视口剔除，不绘制，只测标签步骤），
 * 线路分属两个线路组：胶囊组（style-capsule）/竖杠组（style-line-bar），
 * 组级 tagStyleChain 引用两条嵌入的 tagStyles 资源（走 2026-11-29 落地的
 * 标签样式级联）。用法：node perfLab/scripts/gen-tag-style-bench.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const perfLabDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = join(perfLabDir, '..')
const loadStyle = (file) => JSON.parse(readFileSync(join(repoRoot, 'tagStyleLab', 'styles', file), 'utf8'))
const capsule = loadStyle('style-capsule.json')
const lineBar = loadStyle('style-line-bar.json')

const LINE_COUNT = 100
const COLS = 10
const canvasW = 4000
const canvasH = 3000
/** 线路色循环（胶囊底色跟随线路色，组间视觉可区分） */
const colors = ['#e60012', '#0072c6', '#00a650', '#f08300', '#8e44ad', '#009e96', '#c7a252', '#6c6c6c']

const save = {
    idIncre: 10000,
    cvsSize: [canvasW, canvasH],
    meta: { textTagIconsVersion: 1 },
    config: { tagStyleChain: [] },
    points: [],
    lines: [],
    lineGroups: [
        { id: 1, name: '胶囊组', lineType: 0, tagStyleChain: ['res:1'] },
        { id: 2, name: '竖杠组', lineType: 0, tagStyleChain: ['res:2'] }
    ],
    textTags: [],
    tagStyles: [
        { id: 1, name: capsule.name, code: capsule.code },
        { id: 2, name: lineBar.name, code: lineBar.code }
    ]
}

for (let i = 1; i <= LINE_COUNT; i++) {
    //线路两端点放到画布外（y 为负）：checkOmittableLine 判视野外省略——
    //线路本身与点都不绘制，存档里只有标签参与主画布渲染
    const pA = 200 + i * 2
    const pB = 201 + i * 2
    save.points.push(
        { id: pA, pos: [-3000, -3000 - i * 20], dir: 0, sta: 0 },
        { id: pB, pos: [-2900, -3000 - i * 20], dir: 0, sta: 0 }
    )
    save.lines.push({
        id: i,
        pts: [pA, pB],
        name: `测试${i}号线`,
        nameSub: `Test Line ${i}`,
        color: colors[i % colors.length],
        type: 0,
        group: i <= LINE_COUNT / 2 ? 1 : 2,
        width: 1
    })
    const col = (i - 1) % COLS
    const row = Math.floor((i - 1) / COLS)
    save.textTags.push({
        id: i,
        pos: [400 + col * 320, 320 + row * 270],
        forId: i,
        text: `测试${i}号线`,
        textS: `Test Line ${i}`
    })
}

const outPath = join(perfLabDir, 'saves', 'tag-style-bench.json')
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, JSON.stringify(save))
console.log(`已生成 ${outPath}：${LINE_COUNT} 标签 / ${LINE_COUNT} 线路（不绘制）/ 2 组（${capsule.name} + ${lineBar.name}）`)
