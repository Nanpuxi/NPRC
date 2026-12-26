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
    cascadeEntriesForPoint, resolveStaStyleCascadeForPoint,
    resolveStaStyleForCluster, resolveStaStyleForLink,
    getStaStyleOwnerLine, getStaStyleOwnerGroup, computeStaStyleSpread
} from 'aarc-core/models/cvs/staStyle/cascade'
import { StaClusterInfo, StaInstruction, StaLinkInfo, StaPointInfo, StaRelatedLineInfo, StaRenderFrameContext, StationStyle } from 'aarc-core/models/cvs/staStyle/types'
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
const mkStaPtInfo = (id: number, lines: { id: number, parent?: number }[], extra?: Partial<StaPointInfo>): StaPointInfo => ({
    id, pos: [0, 0], dir: ControlPointDir.vertical, free: false,
    sta: ControlPointSta.sta, size: 1, active: false,
    relatedLines: lines.map(l => mkLineInfo(l.id, l.parent)),
    ...extra
})
const mkClusterInfo = (): StaClusterInfo => ({
    pts: [], outline: [[0, 0], [10, 0], [10, 10]], maxStaSize: 1,
    isFromLink: false, bbox: [0, 0, 10, 10], ill: false
})
const mkLinkInfo = (endIds: [number, number] = [1, 2]): StaLinkInfo => ({
    endIds, pts: [[0, 0], [10, 0]], type: ControlPointLinkType.fat,
    sizeRatio: 1, staEnds: [true, true], endSizes: [1, 1], active: false
})
const clusterSlots = () => ({
    carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(),
    core: new StaCanvasRecorder(), top: new StaCanvasRecorder()
})
const linkSlots = () => ({
    carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder()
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
const clusterMarker = (style: StationStyle): unknown => {
    const slots = clusterSlots()
    style.drawCluster(mkClusterInfo(), slots, frame())
    return markerOf(slots.body)
}
const linkMarker = (style: StationStyle, endIds?: [number, number]): unknown => {
    const slots = linkSlots()
    style.drawLink?.(mkLinkInfo(endIds), slots, frame())
    return markerOf(slots.body)
}
const flush = () => new Promise(r => setTimeout(r, 0))

const registered: string[] = []
function mkPlainStyle(id: string, marker: string): StationStyle {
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
        meta(){ return {} }
    }
    registerStaStyle(style)
    return style
}

beforeEach(() => {
    ensureDomStub()
    createTestPinia()
})
afterEach(() => {
    while(registered.length)
        unregisterStaStyle(registered.pop()!)
})

/** 常用存档骨架：点 1-4 分属不同线路/组配置 */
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

describe('点级联：级别优先级与顺延（点 > 线 > 组 > 全局 > default）', () => {
    it('逐级命中与级联顺序', () => {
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
        const info = mkStaPtInfo(1, [{ id: 11 }])
        //点级链命中
        ptOf(1).staStyleChain = ['p1']
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(1)), info)).toBe('#aa0000')
        expect(resolveStaStyleCascadeForPoint(ptOf(1)).id).toBe('chain:p1|l1|g1|gl')
        //无点链 → 线路级
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(2)), info)).toBe('#bb0000')
        //线路无链 → 组级
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(3)), info)).toBe('#cc0000')
        //组也无 → 全局
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(4)), info)).toBe('#dd0000')
    })

    it('全部缺省 = 纯全局链（与 getActiveStaStyle 等价）；空链 = default', () => {
        mkPlainStyle('gl', '#dd0000')
        setupSave({ lines: [createLine([1], { id: 11 })] })
        useConfigStore().config.staStyleChain = ['gl']
        expect(resolveStaStyleCascadeForPoint(ptOf(1)).id).toBe(getActiveStaStyle().id)
        useConfigStore().config.staStyleChain = []
        const cascade = resolveStaStyleCascadeForPoint(ptOf(1))
        expect(cascade).toBe(defaultStaStyle)
        const rec1 = new StaCanvasRecorder()
        cascade.drawPoint(mkStaPtInfo(1, [{ id: 11 }]), rec1, frame())
        const recDef = new StaCanvasRecorder()
        defaultStaStyle.drawPoint(mkStaPtInfo(1, [{ id: 11 }]), recDef, frame())
        expect(rec1.instructions).toEqual(recDef.instructions)
    })

    it('跨级去重：同 key 只保留最高级的一次', () => {
        mkPlainStyle('x', '#aa0000')
        mkPlainStyle('l1', '#bb0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({ lines: [createLine([1], { id: 11, staStyleChain: ['x', 'l1'] })] })
        useConfigStore().config.staStyleChain = ['x', 'gl']
        ptOf(1).staStyleChain = ['x']
        const entries = cascadeEntriesForPoint(ptOf(1))
        expect(entries.map(e => e.key)).toEqual(['x', 'l1', 'gl'])
        expect(resolveStaStyleCascadeForPoint(ptOf(1)).id).toBe('chain:x|l1|gl')
    })

    it('跨级去重修订（2026-11-11）：同 key 不同 scope 配置视为不同条目——高级取消的类别顺延到低级同 key 样式', () => {
        mkPlainStyle('x', '#aa0000')
        setupSave({
            lines: [createLine([1], { id: 11, group: 1 })],
            lineGroups: [{
                id: 1, name: 'G', lineType: LineType.common,
                staStyleChain: ['x'], staStyleChainScopes: { x: { singleLine: false } }
            }]
        })
        useConfigStore().config.staStyleChain = ['x']
        //组级（取消单线站）与全局（全勾）的同 key 条目都保留
        const entries = cascadeEntriesForPoint(ptOf(1))
        expect(entries.map(e => e.dedupKey)).toEqual(['x|singleLine', 'x|'])
        //单线站：组级条目不认领 → 顺延到全局同名条目（修订前落到内置 default）
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(1)), mkStaPtInfo(1, [{ id: 11 }]))).toBe('#aa0000')
    })

    it('同 key 同 scope 配置跨级仍去重（只留最高级）', () => {
        mkPlainStyle('x', '#aa0000')
        setupSave({
            lines: [createLine([1], { id: 11, staStyleChain: ['x'], staStyleChainScopes: { x: { singleLine: false } } })]
        })
        useConfigStore().config.staStyleChain = ['x']
        useConfigStore().config.staStyleChainScopes = { x: { singleLine: false } }
        expect(cascadeEntriesForPoint(ptOf(1)).map(e => e.dedupKey)).toEqual(['x|singleLine'])
    })

    it('团合并：同 key 不同 scope 的条目都进入合并链', () => {
        mkPlainStyle('x', '#aa0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            points: [
                { ...createPoint(1), pos: [0, 0] as [number, number] },
                { ...createPoint(2), pos: [5, 0] as [number, number] }
            ],
            lines: [createLine([1, 2], { id: 11, staStyleChain: ['x'], staStyleChainScopes: { x: { singleLine: false } } })]
        })
        useConfigStore().config.staStyleChain = ['gl', 'x']
        //成员级联 = [Scoped(x)@线级, gl@全局, x@全局]（x 的两个 scope 变体都保留）
        expect(resolveStaStyleForCluster([ptOf(1), ptOf(2)]).id).toBe('chain:x|gl|x')
    })

    it('scope 顺延跨级：线路级条目取消勾选类别 → 落到全局', () => {
        mkPlainStyle('l1', '#bb0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            lines: [
                createLine([1, 2], { id: 11, staStyleChain: ['l1'], staStyleChainScopes: { l1: { singleLine: false } } }),
                createLine([2], { id: 12 })
            ]
        })
        useConfigStore().config.staStyleChain = ['gl']
        const single = mkStaPtInfo(1, [{ id: 11 }])
        const transfer = mkStaPtInfo(2, [{ id: 11 }, { id: 12 }])
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(1)), single)).toBe('#dd0000')
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(2)), transfer)).toBe('#bb0000')
    })

    it('显式 none 截断整条级联（上级下级都不再问）', async () => {
        const noneIntr: StaInstruction[] = [{ op: 'none' }]
        const session: StaStyleSessionLike = {
            invoke(path: string, ...args: unknown[]){
                if(path === 'staStyleHost.drawPoints')
                    return Promise.resolve((args[0] as StaPointInfo[]).map(() => noneIntr))
                return Promise.reject(new Error('unexpected: ' + path))
            },
            terminate(){}
        }
        const noneStyle = new SandboxedStaStyle('na', 'na', session, { onUpdate: () => {} })
        noneStyle.markReady()
        registerStaStyle(noneStyle)
        registered.push('na')
        mkPlainStyle('gl', '#dd0000')
        setupSave({ lines: [createLine([1], { id: 11 })] })
        useConfigStore().config.staStyleChain = ['gl']
        ptOf(1).staStyleChain = ['na']
        const info = mkStaPtInfo(1, [{ id: 11 }])
        const cascade = resolveStaStyleCascadeForPoint(ptOf(1))
        cascade.drawPoint(info, new StaCanvasRecorder(), frame()) // miss，积累录制请求
        await flush() // none 录制到达
        const rec = new StaCanvasRecorder()
        resolveStaStyleCascadeForPoint(ptOf(1)).drawPoint(info, rec, frame())
        expect(rec.instructions).toEqual([]) //none 认领画空：全局 gl 与 default 都不再被问
    })
})

describe("显式 'default' 级联截断（2026-12-08）", () => {
    it("点级链含 'default'：线/组/全局不再拼接，内置默认兜底；default 之前条目保留", () => {
        mkPlainStyle('p1', '#aa0000')
        mkPlainStyle('l1', '#bb0000')
        mkPlainStyle('g1', '#cc0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            lines: [createLine([1, 2], { id: 11, group: 1, staStyleChain: ['l1'] })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleChain: ['g1'] }]
        })
        useConfigStore().config.staStyleChain = ['gl']
        //点 1：['default'] → 全部下级截断 → default
        ptOf(1).staStyleChain = ['default']
        expect(resolveStaStyleCascadeForPoint(ptOf(1))).toBe(defaultStaStyle)
        //点 2：['p1', 'default'] → 仅 p1 参与（线/组/全局与 default 之后均截断）
        ptOf(2).staStyleChain = ['p1', 'default', 'gl']
        expect(cascadeEntriesForPoint(ptOf(2)).map(e => e.key)).toEqual(['p1'])
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(2)), mkStaPtInfo(2, [{ id: 11 }]))).toBe('#aa0000')
    })

    it("线路级链含 'default'：组/全局截断，点级不受影响；未注册 id 不截断级联", () => {
        mkPlainStyle('p1', '#aa0000')
        mkPlainStyle('g1', '#cc0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            lines: [createLine([1, 2], { id: 11, group: 1, staStyleChain: ['default'] })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleChain: ['g1'] }]
        })
        useConfigStore().config.staStyleChain = ['gl']
        //线路级 ['default']：组/全局截断，无点级条目 → default
        expect(resolveStaStyleCascadeForPoint(ptOf(1))).toBe(defaultStaStyle)
        //点级条目保留（截断只影响更低级）
        ptOf(1).staStyleChain = ['p1']
        expect(cascadeEntriesForPoint(ptOf(1)).map(e => e.key)).toEqual(['p1'])
        //未注册 id：只截断本级（容错降级），级联继续走组/全局
        lineOf(11).staStyleChain = ['nope']
        expect(cascadeEntriesForPoint(ptOf(2)).map(e => e.key)).toEqual(['g1', 'gl'])
    })
})

describe('代表线路/线路组的优先级竞争（§4.2）', () => {
    it('staStylePriority 大者出场；并列按族内主线 + lines 顺序兜底', () => {
        mkPlainStyle('la', '#aa0000')
        mkPlainStyle('lb', '#bb0000')
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleChain: ['la'], staStylePriority: 5 }),
                createLine([1], { id: 12, staStyleChain: ['lb'], staStylePriority: 10 })
            ]
        })
        expect(getStaStyleOwnerLine(1)?.id).toBe(12)
        lineOf(11).staStylePriority = 99
        expect(getStaStyleOwnerLine(1)?.id).toBe(11)
        //并列（缺省优先级）→ lines 顺序先者
        delete lineOf(11).staStylePriority
        delete lineOf(12).staStylePriority
        expect(getStaStyleOwnerLine(1)?.id).toBe(11)
    })

    it('族内主线为代表：支线的链不参与竞争', () => {
        mkPlainStyle('la', '#aa0000')
        mkPlainStyle('lb', '#bb0000')
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleChain: ['la'] }),
                createLine([1], { id: 12, parent: 11, staStyleChain: ['lb'] })
            ]
        })
        expect(getStaStyleOwnerLine(1)?.id).toBe(11)
        expect(resolveStaStyleCascadeForPoint(ptOf(1)).id).toBe('la')
    })

    it('无线路点跳过线/组级；悬空 group 不贡献组候选', () => {
        mkPlainStyle('g1', '#cc0000')
        setupSave({
            lines: [createLine([1], { id: 11, group: 999 })] //组 999 不存在
        })
        expect(getStaStyleOwnerLine(1)).toBeUndefined()
        expect(getStaStyleOwnerGroup(1)).toBeUndefined()
        expect(getStaStyleOwnerLine(2)).toBeUndefined() //点 2 不属于任何线路
        expect(resolveStaStyleCascadeForPoint(ptOf(1))).toBe(defaultStaStyle)
    })

    it('组级竞争：staStylePriority 大者出场，并列按 lineGroups 顺序', () => {
        mkPlainStyle('g1', '#cc0000')
        mkPlainStyle('g2', '#00cc00')
        setupSave({
            lines: [
                createLine([1], { id: 11, group: 1 }),
                createLine([1], { id: 12, group: 2 })
            ],
            lineGroups: [
                { id: 1, name: 'g1', lineType: LineType.common, staStyleChain: ['g1'], staStylePriority: 1 },
                { id: 2, name: 'g2', lineType: LineType.common, staStyleChain: ['g2'], staStylePriority: 9 }
            ]
        })
        expect(getStaStyleOwnerGroup(1)?.id).toBe(2)
        const groups = useSaveStore().save!.lineGroups!
        delete groups[0].staStylePriority
        delete groups[1].staStylePriority
        expect(getStaStyleOwnerGroup(1)?.id).toBe(1)
    })
})

describe('默认分组：config.lineGroupDefault 参与组级竞争（2026-11-11）', () => {
    it('未指派组的线路 → 默认分组链接管；未设置时顺延全局', () => {
        mkPlainStyle('gd', '#cc0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({ lines: [createLine([1], { id: 11 })] })
        useConfigStore().config.staStyleChain = ['gl']
        const info = () => mkStaPtInfo(1, [{ id: 11 }])
        //未设置默认分组：全局兜底
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(1)), info())).toBe('#dd0000')
        useConfigStore().config.lineGroupDefault = { staStyleChain: ['gd'] }
        expect(getStaStyleOwnerGroup(1)?.id).toBe(0)
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(1)), info())).toBe('#cc0000')
    })

    it('与其他组同规则竞争：并列真实组胜，默认分组可用优先级反超', () => {
        mkPlainStyle('g1', '#cc0000')
        mkPlainStyle('gd', '#00cc00')
        setupSave({
            lines: [
                createLine([1], { id: 11, group: 1 }),
                createLine([1], { id: 12 })
            ],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, staStyleChain: ['g1'] }]
        })
        useConfigStore().config.lineGroupDefault = { staStyleChain: ['gd'] }
        //并列（均优先级 0）：真实组在前，默认分组殿后落败
        expect(getStaStyleOwnerGroup(1)?.id).toBe(1)
        //默认分组优先级反超
        useConfigStore().config.lineGroupDefault = { staStyleChain: ['gd'], staStylePriority: 9 }
        expect(getStaStyleOwnerGroup(1)?.id).toBe(0)
    })

    it('点的线路全部指派了组 → 默认分组不是候选', () => {
        mkPlainStyle('gd', '#cc0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            lines: [createLine([1], { id: 11, group: 1 })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common }]
        })
        useConfigStore().config.staStyleChain = ['gl']
        useConfigStore().config.lineGroupDefault = { staStyleChain: ['gd'] }
        expect(resolveStaStyleCascadeForPoint(ptOf(1)).id).toBe('gl')
    })
})

describe('团归属竞争：全成员合并链（§4.3）', () => {
    it('优先级元组决定链首；级别高于显式优先级；链首先问', () => {
        mkPlainStyle('la', '#aa0000')
        mkPlainStyle('lb', '#bb0000')
        mkPlainStyle('pc', '#cc0000')
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleChain: ['la'], staStylePriority: 1 }),
                createLine([2], { id: 12, staStyleChain: ['lb'], staStylePriority: 5 })
            ]
        })
        //线路级竞争：lb 优先级高 → 获得整个团
        expect(clusterMarker(resolveStaStyleForCluster([ptOf(1), ptOf(2)]))).toBe('#bb0000')
        expect(resolveStaStyleForCluster([ptOf(1), ptOf(2)]).id).toBe('chain:lb|la')
        //点级（level 4）压过线路级显式优先级
        ptOf(1).staStyleChain = ['pc']
        expect(clusterMarker(resolveStaStyleForCluster([ptOf(1), ptOf(2)]))).toBe('#cc0000')
        expect(resolveStaStyleForCluster([ptOf(1), ptOf(2)]).id).toBe('chain:pc|lb|la')
    })

    it('scope 未勾 cluster 的条目不是团的候选', () => {
        mkPlainStyle('la', '#aa0000')
        mkPlainStyle('lb', '#bb0000')
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleChain: ['la'] }),
                createLine([2], {
                    id: 12, staStyleChain: ['lb'], staStylePriority: 5,
                    staStyleChainScopes: { lb: { cluster: false } }
                })
            ]
        })
        //lb 优先级高但 scope 不允许 cluster → la 获得团
        expect(clusterMarker(resolveStaStyleForCluster([ptOf(1), ptOf(2)]))).toBe('#aa0000')
    })

    it('全部缺省 → 团由全局链/default 绘制', () => {
        mkPlainStyle('gl', '#dd0000')
        setupSave({ lines: [createLine([1, 2], { id: 11 })] })
        useConfigStore().config.staStyleChain = ['gl']
        expect(clusterMarker(resolveStaStyleForCluster([ptOf(1), ptOf(2)]))).toBe('#dd0000')
        useConfigStore().config.staStyleChain = []
        expect(resolveStaStyleForCluster([ptOf(1), ptOf(2)])).toBe(defaultStaStyle)
    })
})

describe('链接归属：双端点合并（§4.5，D6）', () => {
    it('仅第二端点侧有链也生效（无死配置）；两端竞争按元组分胜负', () => {
        mkPlainStyle('la', '#aa0000')
        mkPlainStyle('lb', '#bb0000')
        setupSave({
            lines: [
                createLine([1], { id: 11 }),
                createLine([2], { id: 12, staStyleChain: ['lb'] })
            ]
        })
        //仅端点 2 的线路设链 → 链接由 lb 绘制（首端点规则下此为死配置）
        expect(linkMarker(resolveStaStyleForLink([ptOf(1), ptOf(2)]))).toBe('#bb0000')
        //两端都有链：优先级元组分胜负
        lineOf(11).staStyleChain = ['la']
        lineOf(11).staStylePriority = 9
        lineOf(12).staStylePriority = 5
        expect(linkMarker(resolveStaStyleForLink([ptOf(1), ptOf(2)]))).toBe('#aa0000')
        //并列 → 端点顺序（endIds[0] 末位 tiebreak）
        lineOf(12).staStylePriority = 9
        expect(linkMarker(resolveStaStyleForLink([ptOf(1), ptOf(2)]))).toBe('#aa0000')
        expect(linkMarker(resolveStaStyleForLink([ptOf(2), ptOf(1)]))).toBe('#bb0000')
    })
})

describe('传染性洪泛（§4.4）', () => {
    it('弱传染（cluster）：获胜者前置到本团全部成员点', () => {
        mkPlainStyle('w', '#aa0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            lines: [
                createLine([1], { id: 11, staStyleChain: ['w'], staStyleChainSpread: { w: 'cluster' } }),
                createLine([2], { id: 12 })
            ]
        })
        useConfigStore().config.staStyleChain = ['gl']
        const res = computeStaStyleSpread({ clusters: [[ptOf(1), ptOf(2)]], links: [] })
        expect(res.pointPrepends.get(1)?.map(e => e.key)).toEqual(['w'])
        expect(res.pointPrepends.get(2)?.map(e => e.key)).toEqual(['w'])
        expect(res.clusterPrepends[0]).toEqual([]) //弱不前置团自身
        //成员点级联：w 排最前（member 类别默认可认领）
        const memberInfo = mkStaPtInfo(2, [{ id: 12 }], { inCluster: true })
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(2), res.pointPrepends.get(2)), memberInfo)).toBe('#aa0000')
    })

    it('D5：传染不绕过 scope——clusterMember 未勾选则成员点照常顺延', () => {
        mkPlainStyle('w', '#aa0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            lines: [
                createLine([1], {
                    id: 11, staStyleChain: ['w'],
                    staStyleChainSpread: { w: 'cluster' },
                    staStyleChainScopes: { w: { clusterMember: false } }
                }),
                createLine([2], { id: 12 })
            ]
        })
        useConfigStore().config.staStyleChain = ['gl']
        const res = computeStaStyleSpread({ clusters: [[ptOf(1), ptOf(2)]], links: [] })
        const memberInfo = mkStaPtInfo(2, [{ id: 12 }], { inCluster: true })
        //w 前置但其 scope 关闭 clusterMember → defer → 全局 gl
        expect(ptMarker(resolveStaStyleCascadeForPoint(ptOf(2), res.pointPrepends.get(2)), memberInfo)).toBe('#dd0000')
        //但 w 的 scope 仍允许 cluster：团级绘制仍由 w 认领
        expect(clusterMarker(resolveStaStyleForCluster([ptOf(1), ptOf(2)]))).toBe('#aa0000')
    })

    it('强传染（link）：洪泛连通分量全体；碰撞按元组分胜负', () => {
        mkPlainStyle('w1', '#aa0000')
        mkPlainStyle('w2', '#bb0000')
        setupSave({
            lines: [
                createLine([1, 2], { id: 11, staStyleChain: ['w1'], staStylePriority: 5, staStyleChainSpread: { w1: 'link' } }),
                createLine([3], { id: 12, staStyleChain: ['w2'], staStylePriority: 9, staStyleChainSpread: { w2: 'link' } })
            ],
            pointLinks: [{ pts: [2, 3], type: ControlPointLinkType.fat }]
        })
        const res = computeStaStyleSpread({
            clusters: [[ptOf(1), ptOf(2)], [ptOf(3)]],
            links: [{ pts: [2, 3], type: ControlPointLinkType.fat }]
        })
        //两个强获胜者同分量：w2（优先级 9）排前
        expect(res.pointPrepends.get(3)?.map(e => e.key)).toEqual(['w2', 'w1'])
        expect(res.clusterPrepends[1].map(e => e.key)).toEqual(['w2', 'w1'])
        expect(res.linkPrepends[0].map(e => e.key)).toEqual(['w2', 'w1'])
        expect(res.clusterPrepends[0].map(e => e.key)).toEqual(['w2', 'w1'])
        //被感染团/链接的绘制：w2 排最前
        expect(clusterMarker(resolveStaStyleForCluster([ptOf(3)], res.clusterPrepends[1]))).toBe('#bb0000')
        expect(linkMarker(resolveStaStyleForLink([ptOf(2), ptOf(3)], res.linkPrepends[0]))).toBe('#bb0000')
    })

    it('dot 链接不跨越洪泛（D4）：分量隔离，dot 链接自身无前置', () => {
        mkPlainStyle('w1', '#aa0000')
        mkPlainStyle('w2', '#bb0000')
        setupSave({
            lines: [
                createLine([1, 2], { id: 11, staStyleChain: ['w1'], staStyleChainSpread: { w1: 'link' } }),
                createLine([3], { id: 12, staStyleChain: ['w2'], staStyleChainSpread: { w2: 'link' } })
            ],
            pointLinks: [{ pts: [2, 3], type: ControlPointLinkType.dot }]
        })
        const res = computeStaStyleSpread({
            clusters: [[ptOf(1), ptOf(2)], [ptOf(3)]],
            links: [{ pts: [2, 3], type: ControlPointLinkType.dot }]
        })
        //分量隔离：各自只被本团获胜者前置
        expect(res.pointPrepends.get(1)?.map(e => e.key)).toEqual(['w1'])
        expect(res.pointPrepends.get(3)?.map(e => e.key)).toEqual(['w2'])
        expect(res.clusterPrepends[0].map(e => e.key)).toEqual(['w1'])
        expect(res.clusterPrepends[1].map(e => e.key)).toEqual(['w2'])
        //dot 链接无前置（其绘制由端点级联合并决定）
        expect(res.linkPrepends[0]).toEqual([])
    })

    it('dotCover 链接同样不跨越洪泛（与 dot 同口径）：分量隔离且自身无前置', () => {
        mkPlainStyle('w1', '#aa0000')
        mkPlainStyle('w2', '#bb0000')
        setupSave({
            lines: [
                createLine([1, 2], { id: 11, staStyleChain: ['w1'], staStyleChainSpread: { w1: 'link' } }),
                createLine([3], { id: 12, staStyleChain: ['w2'], staStyleChainSpread: { w2: 'link' } })
            ],
            pointLinks: [{ pts: [2, 3], type: ControlPointLinkType.dotCover }]
        })
        const res = computeStaStyleSpread({
            clusters: [[ptOf(1), ptOf(2)], [ptOf(3)]],
            links: [{ pts: [2, 3], type: ControlPointLinkType.dotCover }]
        })
        expect(res.pointPrepends.get(1)?.map(e => e.key)).toEqual(['w1'])
        expect(res.pointPrepends.get(3)?.map(e => e.key)).toEqual(['w2'])
        expect(res.clusterPrepends[0].map(e => e.key)).toEqual(['w1'])
        expect(res.clusterPrepends[1].map(e => e.key)).toEqual(['w2'])
        expect(res.linkPrepends[0]).toEqual([])
    })

    it('thin（细线）与 cluster（车站团型）连线参与洪泛跨越', () => {
        mkPlainStyle('w1', '#aa0000')
        setupSave({
            lines: [
                createLine([1, 2], { id: 11, staStyleChain: ['w1'], staStyleChainSpread: { w1: 'link' } }),
                createLine([3], { id: 12 }),
                createLine([4], { id: 13 })
            ],
            pointLinks: [
                { pts: [2, 3], type: ControlPointLinkType.thin },
                { pts: [3, 4], type: ControlPointLinkType.cluster }
            ]
        })
        const res = computeStaStyleSpread({
            clusters: [[ptOf(1), ptOf(2)], [ptOf(3)], [ptOf(4)]],
            links: [
                { pts: [2, 3], type: ControlPointLinkType.thin },
                { pts: [3, 4], type: ControlPointLinkType.cluster }
            ]
        })
        //两类连线都作边：三点团连成同一分量，w1 洪泛全体
        for(const id of [1, 2, 3, 4])
            expect(res.pointPrepends.get(id)?.map(e => e.key)).toEqual(['w1'])
        for(const i of [0, 1, 2])
            expect(res.clusterPrepends[i].map(e => e.key)).toEqual(['w1'])
        for(const k of [0, 1])
            expect(res.linkPrepends[k].map(e => e.key)).toEqual(['w1'])
    })

    it('spread 缺省 off：无传染', () => {
        mkPlainStyle('w', '#aa0000')
        setupSave({
            lines: [createLine([1, 2], { id: 11, staStyleChain: ['w'] })]
        })
        const res = computeStaStyleSpread({ clusters: [[ptOf(1), ptOf(2)]], links: [] })
        expect(res.pointPrepends.size).toBe(0)
        expect(res.clusterPrepends[0]).toEqual([])
    })
})
