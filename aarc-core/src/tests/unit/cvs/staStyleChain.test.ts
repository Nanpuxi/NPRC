// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { ControlPointDir, ControlPointLinkType, ControlPointSta } from 'aarc-core/models/save'
import { StaCanvasRecorder } from 'aarc-core/models/cvs/staStyle/adapters'
import { SandboxedStaStyle, StaStyleSessionLike } from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { getStaStyle, registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { defaultStaStyle } from 'aarc-core/models/cvs/staStyle/defaultStaStyle'
import { StaStyleChain, resolveStaStyleChain, getActiveStaStyle } from 'aarc-core/models/cvs/staStyle/chain'
import { StaInstruction, StaLinkInfo, StaPointInfo, StaRenderFrameContext, StationStyle } from 'aarc-core/models/cvs/staStyle/types'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { usePointLinkCvsWorker } from 'aarc-core/models/cvs/workers/pointLinkCvsWorker'
import { useCvsBlocksControlStore } from 'aarc-core/models/cvs/common/cvs'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createPoint, createLine, createEmptySave } from '../../helpers/saveFactory'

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
const mkPointInfo = (id: number, x = 0, y = 0): StaPointInfo => ({
    id, pos: [x, y], dir: ControlPointDir.vertical, free: false,
    sta: ControlPointSta.plain, size: 1, relatedLines: [], active: false
})
const flush = () => new Promise(r => setTimeout(r, 0))

function makeFakeSession(handler: (path: string, args: unknown[]) => unknown){
    const calls: { path: string, args: unknown[] }[] = []
    const session: StaStyleSessionLike & { calls: typeof calls } = {
        calls,
        invoke(path: string, ...args: unknown[]){
            calls.push({ path, args })
            return Promise.resolve().then(() => handler(path, args))
        },
        terminate(){}
    }
    return session
}

/** 沙箱样式工厂：id 注册进注册表，用假会话 */
function mkSandboxStyle(id: string, handler: (path: string, args: unknown[]) => unknown){
    const session = makeFakeSession(handler)
    const style = new SandboxedStaStyle(id, id, session, { onUpdate: () => {} })
    style.markReady()
    registerStaStyle(style)
    return { style, session }
}
/** 自绘内容录制：marker 色 fillRect（每样式用不同颜色区分） */
const contentIntr = (info: StaPointInfo, marker = '#123456'): StaInstruction[] => [
    { op: 'set', p: 'fillStyle', v: marker },
    { op: 'call', m: 'fillRect', args: [info.pos[0], info.pos[1], 4, 4] }
]
const deferIntr: StaInstruction[] = [{ op: 'defer' }]
const noneIntr: StaInstruction[] = [{ op: 'none' }]
/** 非沙箱的内联样式（无 peekPointClaim，链 meta 视为 unknown） */
function mkPlainStyle(id: string, marker: string): StationStyle {
    return {
        id, displayName: id,
        drawPoint(info, ctx){
            ctx.fillStyle = marker
            ctx.fillRect(info.pos[0], info.pos[1], 2, 2)
        },
        drawCluster(){},
        drawLink(info, layers){
            layers.body.strokeStyle = marker
            layers.body.lineWidth = 5
            layers.body.beginPath()
            layers.body.moveTo(info.pts[0][0], info.pts[0][1])
            layers.body.lineTo(info.pts[1][0], info.pts[1][1])
            layers.body.stroke()
        },
        meta(){ return {} }
    }
}
/** body 槽 marker 色描线（moveTo/lineTo/stroke，链接用） */
const linkBodyIntr = (info: StaLinkInfo, marker: string): StaInstruction[] => [
    { op: 'set', p: 'strokeStyle', v: marker },
    { op: 'call', m: 'beginPath' },
    { op: 'call', m: 'moveTo', args: [info.pts[0][0], info.pts[0][1]] },
    { op: 'call', m: 'lineTo', args: [info.pts[1][0], info.pts[1][1]] },
    { op: 'call', m: 'stroke' }
]

describe('resolveStaStyleChain（解析与 deferTarget 接线）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
    })
    const registered: string[] = []
    function reg(id: string, handler?: (path: string, args: unknown[]) => unknown){
        registered.push(id)
        return mkSandboxStyle(id, handler ?? ((path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(i => contentIntr(i))
            throw new Error('unexpected: ' + path)
        }))
    }
    function cleanup(){
        while(registered.length)
            unregisterStaStyle(registered.pop()!)
    }

    it('空链 / 未知 id / default → defaultStaStyle；链中遇 default 或未注册 id 截断解析', () => {
        reg('ra'); reg('rb')
        try{
            expect(resolveStaStyleChain(undefined)).toBe(defaultStaStyle)
            expect(resolveStaStyleChain([])).toBe(defaultStaStyle)
            expect(resolveStaStyleChain(['not-exists'])).toBe(defaultStaStyle)
            expect(resolveStaStyleChain(['default'])).toBe(defaultStaStyle)
            //['ra','not-exists','rb']：not-exists 解析为 default → 截断 → 单样式 ra
            expect(resolveStaStyleChain(['ra', 'not-exists', 'rb'])).toBe(getStaStyle('ra'))
            //default 显式出现在链中也截断
            expect(resolveStaStyleChain(['ra', 'default', 'rb'])).toBe(getStaStyle('ra'))
        }finally{ cleanup() }
    })

    it('单样式：返回该样式本身，且 deferTarget 重置为 undefined（不沿用上一帧链的目标）', async () => {
        const { style: solo } = reg('solo', (path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(() => deferIntr)
            throw new Error('unexpected: ' + path)
        })
        reg('nxt', (path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(i => contentIntr(i, '#222222'))
            throw new Error('unexpected: ' + path)
        })
        try{
            const pt = mkPointInfo(1, 7, 8)
            //先接成链 solo → nxt：miss 当帧委托到链尾 default，录制到达后 solo defer → nxt 内容
            const chain = resolveStaStyleChain(['solo', 'nxt'])
            expect(chain).toBeInstanceOf(StaStyleChain)
            chain.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            const recChain = new StaCanvasRecorder()
            chain.drawPoint(pt, recChain, frame())
            expect(recChain.instructions).toEqual(contentIntr(pt, '#222222')) //solo defer → nxt 内容
            //重新解析为单样式：deferTarget 重置回 default
            expect(resolveStaStyleChain(['solo'])).toBe(solo)
            const recSolo = new StaCanvasRecorder()
            solo.drawPoint(pt, recSolo, frame())
            const recDef = new StaCanvasRecorder()
            defaultStaStyle.drawPoint(pt, recDef, frame())
            expect(recDef.instructions.length).toBeGreaterThan(0)
            expect(recSolo.instructions).toEqual(recDef.instructions) //兜底回 default 而非 nxt
        }finally{ cleanup() }
    })

    it('多样式：返回 StaStyleChain（id 拼接、recVersion 求和）', () => {
        const { style: a } = reg('ca')
        const { style: b } = reg('cb')
        try{
            a.recVersion = 2
            b.recVersion = 3
            const chain = resolveStaStyleChain(['ca', 'cb'])
            expect(chain).toBeInstanceOf(StaStyleChain)
            expect(chain.id).toBe('chain:ca|cb')
            expect(chain.recVersion).toBe(5)
            a.recVersion = 7
            expect(chain.recVersion).toBe(10)
        }finally{ cleanup() }
    })

    it('clusterZOrder：链上第一个声明者生效；均不声明 → undefined', () => {
        const mkZ = (id: string, z?: 'over' | 'under') => {
            registered.push(id)
            const style = new SandboxedStaStyle(id, id, makeFakeSession(() => { throw new Error('unexpected') }), { onUpdate: () => {} }, z)
            style.markReady()
            registerStaStyle(style)
        }
        try{
            //空链 → default（不声明）
            expect(resolveStaStyleChain([]).clusterZOrder).toBeUndefined()
            mkZ('za'); mkZ('zb', 'under'); mkZ('zc', 'over')
            expect(resolveStaStyleChain(['za']).clusterZOrder).toBeUndefined()
            expect(resolveStaStyleChain(['zb']).clusterZOrder).toBe('under')
            //链：首个声明者（zb）生效；声明 'over' 在前则 'over'
            expect(resolveStaStyleChain(['za', 'zb', 'zc']).clusterZOrder).toBe('under')
            expect(resolveStaStyleChain(['zc', 'zb']).clusterZOrder).toBe('over')
        }finally{ cleanup() }
    })

    it('getActiveStaStyle：读 config.staStyleChain（空 = default）', () => {
        reg('ga')
        try{
            const config = useConfigStore().config
            config.staStyleChain = []
            expect(getActiveStaStyle()).toBe(defaultStaStyle)
            config.staStyleChain = ['ga']
            expect(getActiveStaStyle()).toBe(getStaStyle('ga'))
            config.staStyleChain = ['ga', 'ga'] //重复 id 去重 → 退化为单样式
            expect(getActiveStaStyle()).toBe(getStaStyle('ga'))
        }finally{ cleanup() }
    })
})

describe('样式链委托（沙箱 A → 沙箱 B → default）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
    })
    const registered: string[] = []
    function regStyle(id: string, handler: (path: string, args: unknown[]) => unknown){
        registered.push(id)
        return mkSandboxStyle(id, handler)
    }
    function cleanup(){
        while(registered.length)
            unregisterStaStyle(registered.pop()!)
    }

    it('A defer → B 内容生效；A、B 都 defer → default 兜底', async () => {
        const deferHandler = (path: string, args: unknown[]) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(() => deferIntr)
            throw new Error('unexpected: ' + path)
        }
        const a = regStyle('da', deferHandler)
        regStyle('db', (path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(i => contentIntr(i, '#db0000'))
            throw new Error('unexpected: ' + path)
        })
        try{
            const chain = resolveStaStyleChain(['da', 'db'])
            const pt = mkPointInfo(1, 7, 8)
            chain.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush() //A、B 录制均到达
            const rec = new StaCanvasRecorder()
            chain.drawPoint(pt, rec, frame())
            expect(rec.instructions).toEqual(contentIntr(pt, '#db0000')) //A defer → B 内容
            expect(a.session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(1)
        }finally{ cleanup() }
        //A、B 都 defer → 链尾 default 兜底
        regStyle('da2', deferHandler)
        regStyle('db2', deferHandler)
        try{
            const chain = resolveStaStyleChain(['da2', 'db2'])
            const pt = mkPointInfo(1, 7, 8)
            chain.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            const rec = new StaCanvasRecorder()
            chain.drawPoint(pt, rec, frame())
            const recDef = new StaCanvasRecorder()
            defaultStaStyle.drawPoint(pt, recDef, frame())
            expect(recDef.instructions.length).toBeGreaterThan(0)
            expect(rec.instructions).toEqual(recDef.instructions) //default 兜底
        }finally{ cleanup() }
    })

    it('A 显式 none → B 不被调用（截断链），渲染为空', async () => {
        const a = regStyle('na', (path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(() => noneIntr)
            throw new Error('unexpected: ' + path)
        })
        const b = regStyle('nb', (path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(i => contentIntr(i))
            throw new Error('unexpected: ' + path)
        })
        try{
            const chain = resolveStaStyleChain(['na', 'nb'])
            const pt = mkPointInfo(1, 7, 8)
            chain.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            expect(a.session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(1)
            //miss 当帧 A 委托到 B，B 为自己的录制发过一次请求（speculative）；A 认领 none 后不得再增长
            const bCalls = b.session.calls.filter(c => c.path === 'staStyleHost.drawPoints').length
            const rec = new StaCanvasRecorder()
            chain.drawPoint(pt, rec, frame())
            expect(b.session.calls.filter(c => c.path === 'staStyleHost.drawPoints')).toHaveLength(bCalls)
            expect(rec.instructions).toEqual([]) //显式不画
        }finally{ cleanup() }
    })

    it('链中重复 id 去重：defer 样式自接不无限递归，落 default', async () => {
        regStyle('xa', (path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map(() => deferIntr)
            throw new Error('unexpected: ' + path)
        })
        try{
            //不去重时 xa.deferTarget 会接成自己，defer 时无限递归（栈溢出）
            const style = resolveStaStyleChain(['xa', 'xa'])
            expect(style).toBe(getStaStyle('xa')) //去重后单样式
            const pt = mkPointInfo(1, 7, 8)
            style.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            const rec = new StaCanvasRecorder()
            style.drawPoint(pt, rec, frame())
            const recDef = new StaCanvasRecorder()
            defaultStaStyle.drawPoint(pt, recDef, frame())
            expect(rec.instructions).toEqual(recDef.instructions) //defer 正常落 default
        }finally{ cleanup() }
    })

    it('链式 meta：A 认领（content/none）用 A 的 meta；A defer 用 B 的；A unknown 回 {}', async () => {
        const mk = (id: string, rec: 'content' | 'defer' | 'none', meta: Record<string, unknown>) =>
            regStyle(id, (path, args) => {
                if(path === 'staStyleHost.drawPoints')
                    return (args[0] as StaPointInfo[]).map((info: StaPointInfo) =>
                        rec === 'content' ? contentIntr(info) : [{ op: rec } as StaInstruction])
                if(path === 'staStyleHost.styleMetas')
                    return (args[0] as unknown[]).map(() => meta)
                throw new Error('unexpected: ' + path)
            })
        mk('ma', 'content', { noStaName: true })
        mk('mb', 'content', { hitRadius: 99 })
        try{
            const chain = resolveStaStyleChain(['ma', 'mb'])
            const pt = mkPointInfo(1, 7, 8)
            expect(chain.meta(pt)).toEqual({}) //unknown：录制未到达
            chain.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            expect(chain.meta(pt)).toEqual({ noStaName: true }) //A 认领（content）→ A 的 meta
        }finally{ cleanup() }
        mk('ma2', 'defer', { noStaName: true })
        mk('mb2', 'content', { hitRadius: 99 })
        try{
            const chain = resolveStaStyleChain(['ma2', 'mb2'])
            const pt = mkPointInfo(1, 7, 8)
            chain.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            expect(chain.meta(pt)).toEqual({ hitRadius: 99 }) //A defer → B 认领 → B 的 meta
        }finally{ cleanup() }
        mk('ma3', 'none', { noStaName: true })
        mk('mb3', 'content', { hitRadius: 99 })
        try{
            const chain = resolveStaStyleChain(['ma3', 'mb3'])
            const pt = mkPointInfo(1, 7, 8)
            chain.drawPoint(pt, new StaCanvasRecorder(), frame())
            await flush()
            expect(chain.meta(pt)).toEqual({ noStaName: true }) //none 同样认领并截断链
        }finally{ cleanup() }
    })

    it('peekPointClaim 四态：unknown/content/defer/none（信息签名变化回 unknown；errored 视作 defer）', async () => {
        const { style } = regStyle('pa', (path, args) => {
            if(path === 'staStyleHost.drawPoints')
                return (args[0] as StaPointInfo[]).map((info: StaPointInfo) =>
                    info.id === 1 ? contentIntr(info)
                    : info.id === 2 ? deferIntr
                    : noneIntr)
            throw new Error('unexpected: ' + path)
        })
        try{
            const pt1 = mkPointInfo(1, 7, 8)
            expect(style.peekPointClaim(pt1)).toBe('unknown') //录制未到达
            style.drawPoint(pt1, new StaCanvasRecorder(), frame())
            style.drawPoint(mkPointInfo(2), new StaCanvasRecorder(), frame())
            style.drawPoint(mkPointInfo(3), new StaCanvasRecorder(), frame())
            await flush()
            expect(style.peekPointClaim(pt1)).toBe('content')
            expect(style.peekPointClaim(mkPointInfo(2))).toBe('defer')
            expect(style.peekPointClaim(mkPointInfo(3))).toBe('none')
            //信息签名变化（点位移）→ unknown
            expect(style.peekPointClaim(mkPointInfo(1, 9, 9))).toBe('unknown')
            //errored → defer（链继续下传，不吞掉）
            style.fail('炸了')
            expect(style.peekPointClaim(pt1)).toBe('defer')
        }finally{ cleanup() }
    })
})

describe('样式链接入 pointLinkCvsWorker（A 只画 fat，thin 落到 B）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
        useCvsBlocksControlStore().blocksControl = [{
            idx: 0, widthRatio: 1, heightRatio: 1, leftRatio: 0, topRatio: 0,
            canvasWidth: 1000, canvasHeight: 1000, key: 1
        }]
    })
    function makeLogCtx(){
        const log: { m: string, args: unknown[] }[] = []
        const ctx: Record<string, unknown> = {
            save(){ log.push({ m: 'save', args: [] }) },
            restore(){ log.push({ m: 'restore', args: [] }) },
            beginPath(){ log.push({ m: 'beginPath', args: [] }) },
            closePath(){ log.push({ m: 'closePath', args: [] }) },
            moveTo(x: number, y: number){ log.push({ m: 'moveTo', args: [x, y] }) },
            lineTo(x: number, y: number){ log.push({ m: 'lineTo', args: [x, y] }) },
            arc(...args: number[]){ log.push({ m: 'arc', args }) },
            fill(){ log.push({ m: 'fill', args: [] }) },
            stroke(){ log.push({ m: 'stroke', args: [] }) },
            strokeRect(...args: number[]){ log.push({ m: 'strokeRect', args }) },
            fillRect(...args: number[]){ log.push({ m: 'fillRect', args }) },
            setLineDash(segments: number[]){ log.push({ m: 'setLineDash', args: [segments] }) },
        }
        const props: Record<string, unknown> = {
            lineJoin: 'miter', lineCap: 'butt', lineWidth: 1,
            strokeStyle: '#000', fillStyle: '#000', globalAlpha: 1,
            font: { fontSize: 10 }, textAlign: 'start', textBaseline: 'alphabetic',
        }
        for(const p of Object.keys(props)){
            Object.defineProperty(ctx, p, {
                get(){ return props[p] },
                set(v){ props[p] = v; log.push({ m: 'set', args: [p, v] }) }
            })
        }
        return { log, ctx: ctx as unknown as CvsContext }
    }
    /** 第 n 次 stroke 所在路径段的 strokeStyle（回放器以 set 指令记录属性赋值） */
    const segStrokeStyle = (log: { m: string, args: unknown[] }[], n: number) => {
        const strokes = log.map((e, i) => ({ e, i })).filter(x => x.e.m === 'stroke')
        const end = strokes[n].i
        const start = n > 0 ? strokes[n - 1].i + 1 : 0
        return log.slice(start, end).find(e => e.m === 'set' && e.args[0] === 'strokeStyle')?.args[1]
    }

    it('链上 A（沙箱）只画 fat 链接，thin 链接落到链上的 B（内联样式）', async () => {
        useSaveStore().save = createEmptySave({
            points: [1, 2, 3, 4].map(i => ({
                ...createPoint(i),
                pos: [i * 200, 100] as [number, number],
                sta: ControlPointSta.sta
            })),
            lines: [createLine([1, 2]), createLine([3, 4])],
            pointLinks: [
                { pts: [1, 2], type: ControlPointLinkType.fat },
                { pts: [3, 4], type: ControlPointLinkType.thin }
            ]
        })
        mkSandboxStyle('wka', (path, args) => {
            if(path === 'staStyleHost.drawLinks')
                return (args[0] as StaLinkInfo[]).map(info => info.type === ControlPointLinkType.fat
                    ? { carpet: deferIntr, body: linkBodyIntr(info, '#aabbcc'), core: deferIntr }
                    : { carpet: deferIntr, body: deferIntr, core: deferIntr })
            throw new Error('unexpected: ' + path)
        })
        registerStaStyle(mkPlainStyle('wkb', '#bbaacc'))
        useConfigStore().config.staStyleChain = ['wka', 'wkb']
        try{
            const worker = usePointLinkCvsWorker()
            //第一遍：全部 miss → 沿链委托到 B/default；A 积累批量请求
            worker.renderAllLinks(makeLogCtx().ctx, 'body')
            await flush() //A 的录制到达
            const body = makeLogCtx()
            worker.renderAllLinks(body.ctx, 'body')
            //fat → A 自绘；thin → A defer → B 的 marker
            expect(segStrokeStyle(body.log, 0)).toBe('#aabbcc')
            expect(segStrokeStyle(body.log, 1)).toBe('#bbaacc')
            //default 未参与：无 exchange 色的 body 描边
            expect(JSON.stringify(body.log)).not.toContain(useConfigStore().config.ptStaExchangeLineColor)
        }finally{
            unregisterStaStyle('wka')
            unregisterStaStyle('wkb')
        }
    })
})
