// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { ControlPointDir, ControlPointLinkType, ControlPointSta, LineType } from 'aarc-core/models/save'
import { StaCanvasRecorder } from 'aarc-core/models/cvs/staStyle/adapters'
import { SandboxedStaStyle, StaStyleSessionLike } from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { defaultStaStyle } from 'aarc-core/models/cvs/staStyle/defaultStaStyle'
import { resolveStaStyleChain, getActiveSandboxedStaStyles } from 'aarc-core/models/cvs/staStyle/chain'
import { ScopedStaStyle, staPointScopeKey, staScopeAllowed, staScopeHasAnyOff } from 'aarc-core/models/cvs/staStyle/scope'
import { StaClusterInfo, StaInstruction, StaLinkInfo, StaPointInfo, StaRelatedLineInfo, StaRenderFrameContext, StationStyle } from 'aarc-core/models/cvs/staStyle/types'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'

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
/** 车站点信息：lines 为 {id, parent?} 列表（族判定输入） */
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
const mkLinkInfo = (): StaLinkInfo => ({
    endIds: [1, 2], pts: [[0, 0], [10, 0]], type: ControlPointLinkType.fat,
    sizeRatio: 1, staEnds: [true, true], endSizes: [1, 1], active: false
})
const flush = () => new Promise(r => setTimeout(r, 0))

describe('staPointScopeKey / staScopeAllowed（分类与判定）', () => {
    it('点级分类：团成员 → clusterMember；plain → null；按线路族（parent||id 去重）分单线/换乘', () => {
        expect(staPointScopeKey(mkStaPtInfo(1, [{ id: 1 }], { inCluster: true }))).toBe('clusterMember')
        expect(staPointScopeKey(mkStaPtInfo(1, [{ id: 1 }], { sta: ControlPointSta.plain }))).toBe(null)
        //单线族：一条线 / 无线路 / 同族主线+支线（parent 指向主线）
        expect(staPointScopeKey(mkStaPtInfo(1, [{ id: 1 }]))).toBe('singleLine')
        expect(staPointScopeKey(mkStaPtInfo(1, []))).toBe('singleLine')
        expect(staPointScopeKey(mkStaPtInfo(1, [{ id: 1 }, { id: 2, parent: 1 }]))).toBe('singleLine')
        //多族：两条独立线 / 两族各带支线
        expect(staPointScopeKey(mkStaPtInfo(1, [{ id: 1 }, { id: 2 }]))).toBe('singlePtTransfer')
        expect(staPointScopeKey(mkStaPtInfo(1, [{ id: 1 }, { id: 2, parent: 1 }, { id: 3 }]))).toBe('singlePtTransfer')
    })

    it('staScopeAllowed：缺省/缺项 = 允许；null 类别恒允许；staScopeHasAnyOff 识别取消勾选', () => {
        expect(staScopeAllowed(undefined, 'singleLine')).toBe(true)
        expect(staScopeAllowed({}, 'cluster')).toBe(true)
        expect(staScopeAllowed({ cluster: false }, 'cluster')).toBe(false)
        expect(staScopeAllowed({ cluster: false }, 'singleLine')).toBe(true)
        expect(staScopeAllowed({ cluster: false }, null)).toBe(true)
        expect(staScopeHasAnyOff(undefined)).toBe(false)
        expect(staScopeHasAnyOff({})).toBe(false)
        expect(staScopeHasAnyOff({ singleLine: true })).toBe(false)
        expect(staScopeHasAnyOff({ clusterMember: false })).toBe(true)
    })
})

describe('链上样式的单元类别作用域（ScopedStaStyle 顺延）', () => {
    beforeEach(() => {
        ensureDomStub()
        createTestPinia()
    })
    const registered: string[] = []
    function cleanup(){
        while(registered.length)
            unregisterStaStyle(registered.pop()!)
    }
    /** 非沙箱的内联样式：drawPoint/drawCluster 录 marker 色 fillRect，drawLink 录 marker 色描线 */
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
    const markerOf = (rec: StaCanvasRecorder): unknown => {
        const hit = rec.instructions.find(i => i.op === 'set' && (i.p === 'fillStyle' || i.p === 'strokeStyle'))
        return hit && hit.op === 'set' ? hit.v : undefined
    }

    it('无取消勾选的作用域记录不包装（零开销直通，返回裸样式）', () => {
        const a = mkPlainStyle('sa', '#aaaaaa')
        try{
            const cfg = useConfigStore().config
            cfg.staStyleChainScopes = {}
            expect(resolveStaStyleChain(['sa'])).toBe(a)
            cfg.staStyleChainScopes = { sa: {} }
            expect(resolveStaStyleChain(['sa'])).toBe(a)
            cfg.staStyleChainScopes = { sa: { singleLine: true } }
            expect(resolveStaStyleChain(['sa'])).toBe(a)
        }finally{ cleanup() }
    })

    it('点级：取消勾选的类别顺延到链上下一样式；其余类别仍认领；包装器 id 与内层相同', () => {
        mkPlainStyle('pa', '#aaaaaa')
        mkPlainStyle('pb', '#bbbbbb')
        try{
            useConfigStore().config.staStyleChainScopes = { pa: { singleLine: false } }
            const chain = resolveStaStyleChain(['pa', 'pb'])
            expect(chain.id).toBe('chain:pa|pb') //包装器 id 代理内层，不进指纹
            const single = mkStaPtInfo(1, [{ id: 1 }])
            const transfer = mkStaPtInfo(2, [{ id: 1 }, { id: 2 }])
            const plain = mkStaPtInfo(3, [], { sta: ControlPointSta.plain })
            const rec1 = new StaCanvasRecorder()
            chain.drawPoint(single, rec1, frame())
            expect(markerOf(rec1)).toBe('#bbbbbb') //单线站：pa 弃权 → pb
            const rec2 = new StaCanvasRecorder()
            chain.drawPoint(transfer, rec2, frame())
            expect(markerOf(rec2)).toBe('#aaaaaa') //换乘站：pa 仍认领
            const rec3 = new StaCanvasRecorder()
            chain.drawPoint(plain, rec3, frame())
            expect(markerOf(rec3)).toBe('#aaaaaa') //plain 点不受作用域约束
        }finally{ cleanup() }
    })

    it('团成员类别：clusterMember 取消勾选后成员点顺延，非成员点不受影响', () => {
        mkPlainStyle('ma', '#aaaaaa')
        mkPlainStyle('mb', '#bbbbbb')
        try{
            useConfigStore().config.staStyleChainScopes = { ma: { clusterMember: false } }
            const chain = resolveStaStyleChain(['ma', 'mb'])
            const member = mkStaPtInfo(1, [{ id: 1 }, { id: 2 }], { inCluster: true })
            const outsider = mkStaPtInfo(2, [{ id: 1 }, { id: 2 }])
            const rec1 = new StaCanvasRecorder()
            chain.drawPoint(member, rec1, frame())
            expect(markerOf(rec1)).toBe('#bbbbbb')
            const rec2 = new StaCanvasRecorder()
            chain.drawPoint(outsider, rec2, frame())
            expect(markerOf(rec2)).toBe('#aaaaaa')
        }finally{ cleanup() }
    })

    it('车站团类别：drawCluster 与 drawLink 一并顺延（伪集群/链接团/pointLink 同属 cluster）', () => {
        mkPlainStyle('ca', '#aaaaaa')
        mkPlainStyle('cb', '#bbbbbb')
        try{
            useConfigStore().config.staStyleChainScopes = { ca: { cluster: false } }
            const chain = resolveStaStyleChain(['ca', 'cb'])
            const clusterRec = { body: new StaCanvasRecorder() }
            chain.drawCluster(mkClusterInfo(), {
                carpet: new StaCanvasRecorder(), body: clusterRec.body,
                core: new StaCanvasRecorder(), top: new StaCanvasRecorder()
            }, frame())
            expect(markerOf(clusterRec.body)).toBe('#bbbbbb')
            const linkRec = { body: new StaCanvasRecorder() }
            chain.drawLink?.(mkLinkInfo(), {
                carpet: new StaCanvasRecorder(), body: linkRec.body, core: new StaCanvasRecorder()
            }, frame())
            expect(markerOf(linkRec.body)).toBe('#bbbbbb')
        }finally{ cleanup() }
    })

    it('meta 顺延：禁用类别的 noStaName 抑制随之移交 next（单样式路径自闭环）', () => {
        mkPlainStyle('na', '#aaaaaa', { noStaName: true })
        const b = mkPlainStyle('nb', '#bbbbbb')
        try{
            useConfigStore().config.staStyleChainScopes = { na: { singlePtTransfer: false } }
            //单样式路径：resolve 返回包装器本身，meta 顺延在包装器内闭环
            const style = resolveStaStyleChain(['na'])
            expect(style).toBeInstanceOf(ScopedStaStyle)
            ;(style as ScopedStaStyle).next = b //模拟链中接线（链尾本应为 default，此处用 b 验证顺延目标）
            const single = mkStaPtInfo(1, [{ id: 1 }])
            const transfer = mkStaPtInfo(2, [{ id: 1 }, { id: 2 }])
            expect(style.meta(single).noStaName).toBe(true)   //单线站：na 认领 → 抑制
            expect(style.meta(transfer).noStaName).toBeUndefined() //换乘站：na 弃权 → next（无抑制）
            //认领探针：禁用类别报 defer（链式 meta 沿链下传），允许类别透传内层探针
            const scoped = style as ScopedStaStyle
            expect(scoped.peekPointClaim(transfer)).toBe('defer')
            expect(scoped.peekPointClaim(single)).toBe('unknown') //内层无探针 → unknown
        }finally{ cleanup() }
    })

    it('单样式路径：返回包装器，禁用类别顺延到链尾 default', () => {
        mkPlainStyle('xa', '#aaaaaa')
        try{
            useConfigStore().config.staStyleChainScopes = { xa: { singleLine: false } }
            const style = resolveStaStyleChain(['xa'])
            expect(style).toBeInstanceOf(ScopedStaStyle)
            expect(style.id).toBe('xa')
            const single = mkStaPtInfo(1, [{ id: 1 }])
            const rec1 = new StaCanvasRecorder()
            style.drawPoint(single, rec1, frame())
            const recDef = new StaCanvasRecorder()
            defaultStaStyle.drawPoint(single, recDef, frame())
            expect(rec1.instructions.length).toBeGreaterThan(0)
            expect(rec1.instructions).toEqual(recDef.instructions) //链尾 default 兜底
            const transfer = mkStaPtInfo(2, [{ id: 1 }, { id: 2 }])
            const rec2 = new StaCanvasRecorder()
            style.drawPoint(transfer, rec2, frame())
            expect(markerOf(rec2)).toBe('#aaaaaa')
        }finally{ cleanup() }
    })

    it('沙箱样式自身 defer 经过下游作用域过滤（两条 defer 路径合一）', async () => {
        //A：沙箱样式，内容恒 defer；B：内联样式，换乘站被取消勾选
        const deferIntr: StaInstruction[] = [{ op: 'defer' }]
        const session: StaStyleSessionLike = {
            invoke(path: string, ...args: unknown[]){
                if(path === 'staStyleHost.drawPoints')
                    return Promise.resolve((args[0] as StaPointInfo[]).map(() => deferIntr))
                return Promise.reject(new Error('unexpected: ' + path))
            },
            terminate(){}
        }
        const a = new SandboxedStaStyle('da', 'da', session, { onUpdate: () => {} })
        a.markReady()
        registerStaStyle(a)
        registered.push('da')
        mkPlainStyle('db', '#bbbbbb')
        try{
            useConfigStore().config.staStyleChainScopes = { db: { singlePtTransfer: false } }
            const chain = resolveStaStyleChain(['da', 'db'])
            const transfer = mkStaPtInfo(1, [{ id: 1 }, { id: 2 }])
            const single = mkStaPtInfo(2, [{ id: 1 }])
            chain.drawPoint(transfer, new StaCanvasRecorder(), frame())
            chain.drawPoint(single, new StaCanvasRecorder(), frame())
            await flush() //A 的 defer 录制到达
            //换乘站：A defer → B 被作用域禁用 → 链尾 default
            const recT = new StaCanvasRecorder()
            chain.drawPoint(transfer, recT, frame())
            const recTDef = new StaCanvasRecorder()
            defaultStaStyle.drawPoint(transfer, recTDef, frame())
            expect(recT.instructions).toEqual(recTDef.instructions)
            //单线站：A defer → B 认领
            const recS = new StaCanvasRecorder()
            chain.drawPoint(single, recS, frame())
            expect(markerOf(recS)).toBe('#bbbbbb')
        }finally{ cleanup() }
    })

    it('getActiveSandboxedStaStyles：包装后解壳返回内层沙箱样式', () => {
        const session: StaStyleSessionLike = {
            invoke(){ return Promise.reject(new Error('unexpected')) },
            terminate(){}
        }
        const a = new SandboxedStaStyle('ua', 'ua', session, { onUpdate: () => {} })
        a.markReady()
        registerStaStyle(a)
        registered.push('ua')
        try{
            const cfg = useConfigStore().config
            cfg.staStyleChain = ['ua']
            cfg.staStyleChainScopes = {}
            expect(getActiveSandboxedStaStyles()).toEqual([a])
            cfg.staStyleChainScopes = { ua: { cluster: false } }
            expect(getActiveSandboxedStaStyles()).toEqual([a]) //包装后仍能解壳
        }finally{ cleanup() }
    })
})
