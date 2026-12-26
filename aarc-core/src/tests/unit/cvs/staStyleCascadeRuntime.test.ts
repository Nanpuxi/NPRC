// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ControlPointDir, ControlPointLinkType, ControlPointSta, LineType } from 'aarc-core/models/save'
import { StaCanvasRecorder } from 'aarc-core/models/cvs/staStyle/adapters'
import { SandboxedStaStyle, StaStyleSessionLike } from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { defaultStaStyle } from 'aarc-core/models/cvs/staStyle/defaultStaStyle'
import { getActiveStaStyle } from 'aarc-core/models/cvs/staStyle/chain'
import {
    clearStaCascadeMemo, getAllLeveledSandboxedStaStyles, getStaPtStyleMeta,
    getStaStyleEntriesForPoint, getStaStyleForPoint, getStaStyleSpread,
    wiredStaStyleChain
} from 'aarc-core/models/cvs/staStyle/cascadeRuntime'
import { StaPointInfo, StaRelatedLineInfo, StaRenderFrameContext, StationStyle } from 'aarc-core/models/cvs/staStyle/types'
import { useClusterCvsWorker } from 'aarc-core/models/cvs/workers/clusterCvsWorker'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { createEmptySave, createPoint, createLine } from '../../helpers/saveFactory'

const frame = (): StaRenderFrameContext => ({
    exporting: false,
    transparentMode: false,
    palette: {
        bg: '#ffffff', mark: '#999', markActive: '#000', staFill: '#ffffff',
        exchange: '#999999', linkMark: '#ccc',
        staSize: 10, staLineWidth: 4, bareSize: 12, bareLineWidth: 3, lineWidth: 14,
        nameFont: { fontSize: 26, font: '', weight: '', style: '', color: '#000000' },
        nameSubFont: { fontSize: 18, font: '', weight: '', style: '', color: '#888888' }
    }
})
const mkLineInfo = (id: number, parent?: number): StaRelatedLineInfo => ({
    id, parent, type: LineType.common, locked: false,
    color: { base: '#ff0000', ref: { $colorRef: 'line', lineId: id } }
})
const mkStaPtInfo = (id: number, lines: { id: number, parent?: number }[]): StaPointInfo => ({
    id, pos: [0, 0], dir: ControlPointDir.vertical, free: false,
    sta: ControlPointSta.sta, size: 1, active: false,
    relatedLines: lines.map(l => mkLineInfo(l.id, l.parent))
})
const markerOf = (rec: StaCanvasRecorder): unknown => {
    const hit = rec.instructions.find(i => i.op === 'set' && (i.p === 'fillStyle' || i.p === 'strokeStyle'))
    return hit && hit.op === 'set' ? hit.v : undefined
}
const ptMarker = (style: StationStyle, info: StaPointInfo): unknown => {
    const rec = new StaCanvasRecorder()
    style.drawPoint(info, rec, frame())
    return markerOf(rec)
}

const registered: string[] = []
function mkPlainStyle(id: string, marker: string, meta?: { noStaName?: boolean }): StationStyle {
    registered.push(id)
    const style: StationStyle = {
        id, displayName: id,
        drawPoint(info, ctx){
            ctx.fillStyle = marker
            ctx.fillRect(info.pos[0], info.pos[1], 2, 2)
        },
        drawCluster(info, slots){
            slots.body.fillStyle = marker
            slots.body.fillRect(info.bbox[0], info.bbox[1], 2, 2)
        },
        drawLink(info, layers){
            layers.body.strokeStyle = marker
            layers.body.beginPath()
            layers.body.moveTo(info.pts[0][0], info.pts[0][1])
            layers.body.lineTo(info.pts[1][0], info.pts[1][1])
            layers.body.stroke()
        },
        meta(){ return meta ?? {} }
    }
    registerStaStyle(style)
    return style
}

beforeEach(() => {
    ensureDomStub()
    createTestPinia()
    clearStaCascadeMemo()
})
afterEach(() => {
    while(registered.length)
        unregisterStaStyle(registered.pop()!)
    clearStaCascadeMemo()
})

/** 存档骨架（meta 带 textTagIconsVersion 避免 normalize 注入默认图标，见 AGENTS.md） */
function setupSave(overrides?: Parameters<typeof createEmptySave>[0]){
    const save = createEmptySave({
        points: [createPoint(1), createPoint(2), createPoint(3), createPoint(4)],
        meta: { textTagIconsVersion: 1 },
        ...overrides
    })
    useSaveStore().save = save
    return save
}
const ptOf = (id: number) => useSaveStore().save!.points.find(p => p.id === id)!
const lineOf = (id: number) => useSaveStore().save!.lines.find(l => l.id === id)!

describe('点级基础条目 memo：引用元组失效', () => {
    it('引用不变 → 命中同一数组；链字段换引用 → 重算新数组', () => {
        mkPlainStyle('l1', '#aa0000')
        setupSave({ lines: [createLine([1], { id: 11, staStyleChain: ['l1'] })] })
        const pt = ptOf(1)
        const first = getStaStyleEntriesForPoint(pt)
        expect(getStaStyleEntriesForPoint(pt)).toBe(first)
        lineOf(11).staStyleChain = []
        const second = getStaStyleEntriesForPoint(pt)
        expect(second).not.toBe(first)
        expect(second).toEqual([])
    })

    it('链数组原位 push（长度入元组）→ 重算；注册表注册/注销 → 重算', () => {
        setupSave({ lines: [createLine([1], { id: 11 })] })
        const pt = ptOf(1)
        pt.staStyleChain = []
        const first = getStaStyleEntriesForPoint(pt)
        mkPlainStyle('p1', '#aa0000')
        //注册表版本变化（注册）→ 重算
        expect(getStaStyleEntriesForPoint(pt)).not.toBe(first)
        const second = getStaStyleEntriesForPoint(pt)
        pt.staStyleChain.push('p1')
        //原位 push：引用未换但长度变化 → 重算
        const third = getStaStyleEntriesForPoint(pt)
        expect(third).not.toBe(second)
        expect(third.map(e => e.key)).toEqual(['p1'])
        const fourth = getStaStyleEntriesForPoint(pt)
        unregisterStaStyle('p1')
        registered.length = 0
        //注册表版本变化（注销）→ 重算
        expect(getStaStyleEntriesForPoint(pt)).not.toBe(fourth)
    })
})

describe('getStaStyleForPoint：逐点级联（点 > 线 > 组 > 全局 > default）', () => {
    it('逐级命中；全部缺省 = 纯全局链（与 getActiveStaStyle 等价）', () => {
        mkPlainStyle('p1', '#aa0000')
        mkPlainStyle('l1', '#bb0000')
        mkPlainStyle('g1', '#cc0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            lines: [
                createLine([1, 2], { id: 11, group: 1, staStyleChain: ['l1'] }),
                createLine([3], { id: 12, group: 1 }),
                createLine([4], { id: 13 })
            ],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleChain: ['g1'] }]
        })
        useConfigStore().config.staStyleChain = ['gl']
        ptOf(1).staStyleChain = ['p1']
        const info = mkStaPtInfo(1, [{ id: 11 }])
        expect(ptMarker(getStaStyleForPoint(ptOf(1)), info)).toBe('#aa0000')
        expect(ptMarker(getStaStyleForPoint(ptOf(2)), info)).toBe('#bb0000')
        expect(ptMarker(getStaStyleForPoint(ptOf(3)), info)).toBe('#cc0000')
        expect(ptMarker(getStaStyleForPoint(ptOf(4)), info)).toBe('#dd0000')
        setupSave({ lines: [createLine([1], { id: 11 })] })
        expect(getStaStyleForPoint(ptOf(1)).id).toBe(getActiveStaStyle().id)
    })

    it('弱传染（spread=cluster）：团获胜者前置进成员点级联，非成员不受影响', () => {
        mkPlainStyle('w', '#aa0000')
        mkPlainStyle('p1', '#bb0000')
        setupSave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [5, 0] as [number, number] },
                { ...createPoint(3), pos: [500, 500] as [number, number] }
            ],
            lines: [
                createLine([1], { id: 11, staStyleChain: ['p1'] }),
                createLine([2], { id: 12 }),
                createLine([3], { id: 13 })
            ]
        })
        //点2 的点级链 w（级别 4）压过点1 的线级链 p1（级别 3）→ 团获胜者 = w
        ptOf(2).staStyleChain = ['w']
        ptOf(2).staStyleChainSpread = { w: 'cluster' }
        //w 前置进本团成员：点1 级联 = w 在前、p1 顺延（无传染时链首本应是 p1）
        expect(getStaStyleForPoint(ptOf(1)).id).toBe('chain:w|p1')
        expect(getStaStyleForPoint(ptOf(2)).id).toBe('w')
        //非成员点3：无传染、无任何链 → default
        expect(getStaStyleForPoint(ptOf(3))).toBe(defaultStaStyle)
        //取消传染 → 点1 链首回到 p1（cheap 路径不查成员条目，按 §6 滞后语义
        //先经 worker 主动校验通道 getStaStyleSpread 触发重算）
        ptOf(2).staStyleChainSpread = undefined
        getStaStyleSpread()
        expect(getStaStyleForPoint(ptOf(1)).id).toBe('p1')
    })
})

describe('洪泛 memo：cheap 命中与失效重算', () => {
    it('重复取用返回同一结果对象；clearStaCascadeMemo 后重算', () => {
        setupSave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [5, 0] as [number, number] }
            ],
            lines: [createLine([1, 2], { id: 11 })]
        })
        const first = getStaStyleSpread()
        expect(getStaStyleSpread()).toBe(first)
        clearStaCascadeMemo()
        expect(getStaStyleSpread()).not.toBe(first)
    })

    it('成员链字段变化：主动校验（worker 通道）检出并重算合并链', () => {
        mkPlainStyle('l1', '#aa0000')
        mkPlainStyle('gl', '#bb0000')
        setupSave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [5, 0] as [number, number] }
            ],
            lines: [createLine([1, 2], { id: 11, staStyleChain: ['l1'] })]
        })
        useConfigStore().config.staStyleChain = ['gl']
        const first = getStaStyleSpread()
        expect(first.clusterEntries[0].map(e => e.key)).toEqual(['l1', 'gl'])
        lineOf(11).staStyleChain = undefined
        const second = getStaStyleSpread()
        expect(second).not.toBe(first)
        expect(second.clusterEntries[0].map(e => e.key)).toEqual(['gl'])
    })

    it('链接合并链（§4.5 双端点）：一端线级链优先于全局；两端竞争按级别分胜负', () => {
        mkPlainStyle('l1', '#aa0000')
        mkPlainStyle('p2', '#bb0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleChain: ['l1'] }),
                createLine([2], { id: 12 })
            ],
            pointLinks: [{ pts: [1, 2], type: ControlPointLinkType.fat }]
        })
        useConfigStore().config.staStyleChain = ['gl']
        //一端（点1）线级链 l1 级别高于全局 → 链接候选 l1 在前
        expect(getStaStyleSpread().linkEntries[0].map(e => e.key)).toEqual(['l1', 'gl'])
        //另一端（点2）设点级链 p2 → 点级 4 > 线级 3，p2 胜出排最前
        ptOf(2).staStyleChain = ['p2']
        expect(getStaStyleSpread().linkEntries[0].map(e => e.key)).toEqual(['p2', 'l1', 'gl'])
    })
})

describe('wiredStaStyleChain：链对象按条目身份复用', () => {
    it('同一条目数组 → 同一链对象；空 → default；单条目 → 样式本身', () => {
        mkPlainStyle('a', '#aa0000')
        mkPlainStyle('b', '#bb0000')
        setupSave({ lines: [createLine([1], { id: 11, staStyleChain: ['a', 'b'] })] })
        const entries = getStaStyleEntriesForPoint(ptOf(1))
        const chain1 = wiredStaStyleChain(entries)
        expect(wiredStaStyleChain(entries)).toBe(chain1)
        expect(chain1.id).toBe('chain:a|b')
        expect(wiredStaStyleChain([])).toBe(defaultStaStyle)
        expect(wiredStaStyleChain([entries[0]]).id).toBe('a')
    })
})

describe('getStaPtStyleMeta：改问该点级联', () => {
    it('线级链样式的 meta 生效；点级链覆盖线级', () => {
        mkPlainStyle('l1', '#aa0000', { noStaName: true })
        mkPlainStyle('p1', '#bb0000')
        setupSave({
            lines: [createLine([1], { id: 11, staStyleChain: ['l1'] })]
        })
        expect(getStaPtStyleMeta(ptOf(1)).noStaName).toBe(true)
        ptOf(1).staStyleChain = ['p1']
        expect(getStaPtStyleMeta(ptOf(1)).noStaName).toBeUndefined()
    })

    it('default 短路：无自定义样式 → 空 meta', () => {
        setupSave({ lines: [createLine([1], { id: 11 })] })
        expect(getStaPtStyleMeta(ptOf(1))).toEqual({})
    })
})

describe('getAllLeveledSandboxedStaStyles：全集并集', () => {
    const mkSession = (): StaStyleSessionLike => ({ invoke: () => Promise.resolve([]), terminate(){} })
    it('全局 ∪ 点/线/组链，按 key 去重，未注册与 default 过滤', () => {
        const s1 = new SandboxedStaStyle('res:1', 's1', mkSession(), { onUpdate: () => {} })
        const s2 = new SandboxedStaStyle('res:2', 's2', mkSession(), { onUpdate: () => {} })
        registered.push('res:1', 'res:2')
        registerStaStyle(s1)
        registerStaStyle(s2)
        mkPlainStyle('plain', '#000000')
        setupSave({
            lines: [createLine([1], { id: 11, group: 1, staStyleChain: ['res:2', 'default'] })],
            lineGroups: [{ id: 1, name: 'g', lineType: LineType.common, staStyleChain: ['res:2'] }]
        })
        useConfigStore().config.staStyleChain = ['res:1', 'plain', 'missing']
        ptOf(1).staStyleChain = ['res:1']
        const all = getAllLeveledSandboxedStaStyles()
        expect(all.map(s => s.id).sort()).toEqual(['res:1', 'res:2'])
    })
})

describe('clusterCvsWorker：逐团级联录制与指纹失效', () => {
    const noopCtx = {
        save(){}, restore(){}, beginPath(){}, closePath(){}, moveTo(){}, lineTo(){},
        arc(){}, fill(){}, stroke(){}, strokeRect(){}, fillRect(){}, setLineDash(){},
        lineJoin: '', lineCap: '', lineWidth: 0, strokeStyle: '', fillStyle: '', globalAlpha: 1
    } as unknown as CvsContext
    const clusterSave = () => setupSave({
        points: [
            { ...createPoint(1), pos: [0, 0] as [number, number] },
            { ...createPoint(2), pos: [5, 0] as [number, number] }
        ],
        lines: [createLine([1, 2], { id: 11 })]
    })

    it('团按成员级联渲染（线级链画团）；改线级链 → 指纹失配重录', () => {
        mkPlainStyle('l1', '#aa0000')
        mkPlainStyle('l2', '#bb0000')
        mkPlainStyle('gl', '#cc0000')
        clusterSave()
        lineOf(11).staStyleChain = ['l1']
        useConfigStore().config.staStyleChain = ['gl']
        const worker = useClusterCvsWorker()
        const data = worker.getClustersRenderingData()
        worker.renderClusters(noopCtx, data, 'body')
        expect(JSON.stringify(data[0].rec?.body)).toContain('#aa0000')
        //改线级链（换引用）→ 指纹失配 → 整体重录
        const recBefore = data[0].rec
        lineOf(11).staStyleChain = ['l2']
        worker.renderClusters(noopCtx, data, 'body')
        expect(data[0].rec).not.toBe(recBefore)
        expect(JSON.stringify(data[0].rec?.body)).toContain('#bb0000')
        expect(JSON.stringify(data[0].rec?.body)).not.toContain('#aa0000')
    })

    it('线级条目 scope 取消 cluster 勾选 → 团级回落全局链（重录）', () => {
        mkPlainStyle('l1', '#aa0000')
        mkPlainStyle('gl', '#cc0000')
        clusterSave()
        lineOf(11).staStyleChain = ['l1']
        useConfigStore().config.staStyleChain = ['gl']
        const worker = useClusterCvsWorker()
        const data = worker.getClustersRenderingData()
        worker.renderClusters(noopCtx, data, 'body')
        expect(JSON.stringify(data[0].rec?.body)).toContain('#aa0000')
        //取消 l1 的 cluster 类别 → 不再是团的候选 → 全局链 gl 接管
        lineOf(11).staStyleChainScopes = { l1: { cluster: false } }
        worker.renderClusters(noopCtx, data, 'body')
        expect(JSON.stringify(data[0].rec?.body)).toContain('#cc0000')
        expect(JSON.stringify(data[0].rec?.body)).not.toContain('#aa0000')
    })

    it('spread 配置变化 → 条目元数据失配 → 重录', () => {
        mkPlainStyle('gl', '#cc0000')
        clusterSave()
        useConfigStore().config.staStyleChain = ['gl']
        const worker = useClusterCvsWorker()
        const data = worker.getClustersRenderingData()
        worker.renderClusters(noopCtx, data, 'body')
        const recBefore = data[0].rec
        useConfigStore().config.staStyleChainSpread = { gl: 'cluster' }
        worker.renderClusters(noopCtx, data, 'body')
        expect(data[0].rec).not.toBe(recBefore)
    })
})
