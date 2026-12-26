// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { TextTag } from 'aarc-core/models/save'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore'
import { useTextTagRectStore } from 'aarc-core/models/stores/saveDerived/textTagRectStore'
import { useTextTagCvsWorker } from 'aarc-core/models/cvs/workers/textTagCvsWorker'
import { getTagStyle, unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { clearTagRecCache } from 'aarc-core/models/cvs/tagStyle/recCache'
import { validateTagInstructions, validateTagMeta } from 'aarc-core/models/cvs/tagStyle/validate'
import {
    SandboxedTagStyle, TagStyleSessionLike, buildSandboxTagStyleCode, createSandboxedTagStyle,
    recordTagStyleSamples
} from 'aarc-core/models/cvs/tagStyle/sandboxHost'
import { RecInstruction, isRecDeferRecording, isRecNoneRecording } from 'aarc-core/models/cvs/recordCanvas/types'
import { RecCanvasRecorder } from 'aarc-core/models/cvs/recordCanvas/adapters'
import { getSandboxedTagStylesInChain } from 'aarc-core/models/cvs/tagStyle/chain'
import { TagInfo, TagPaint, TagRenderFrameContext } from 'aarc-core/models/cvs/tagStyle/types'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createEmptySave, createLine } from '../../helpers/saveFactory'

/**
 * tagStyle 批次 C（2026-10-29，docs/diy-tag-style/README.md §6 批次 C）沙箱接线测试：
 * 校验器（validateTagInstructions/validateTagMeta）、createSandboxedTagStyle 握手、
 * SandboxedTagStyle 的"未命中当帧委托兜底 + microtask 合帧批量 invoke + 到达后
 * recVersion 重录"全流程（经 worker + config.tagStyleChain 驱动）、单单元抛错 /
 * 校验失败 errored 永久降级、none/defer 委托语义、样式链 defer 传递、
 * meta.hitRect 与 default 公式回测两种 rect 登记、ColorRef 逐帧解析。
 * 会话用同步兑现的假 session（对标 sandboxStaStyle.test.ts 的 makeFakeSession）。
 */

type LogEntry = { kind: 'prop', name: string, value: unknown } | { kind: 'call', name: string, args: unknown[] }

function createCtxRecorder(){
    const log: LogEntry[] = []
    const props: Record<string, unknown> = {}
    const ctx: Record<string, unknown> = {
        beginPath(){ log.push({ kind: 'call', name: 'beginPath', args: [] }) },
        closePath(){ log.push({ kind: 'call', name: 'closePath', args: [] }) },
        stroke(){ log.push({ kind: 'call', name: 'stroke', args: [] }) },
        fill(){ log.push({ kind: 'call', name: 'fill', args: [] }) },
        save(){ log.push({ kind: 'call', name: 'save', args: [] }) },
        restore(){ log.push({ kind: 'call', name: 'restore', args: [] }) },
        moveTo(...args: number[]){ log.push({ kind: 'call', name: 'moveTo', args }) },
        lineTo(...args: number[]){ log.push({ kind: 'call', name: 'lineTo', args }) },
        strokeRect(...args: number[]){ log.push({ kind: 'call', name: 'strokeRect', args }) },
        fillRect(...args: number[]){ log.push({ kind: 'call', name: 'fillRect', args }) },
        setLineDash(segments: number[]){ log.push({ kind: 'call', name: 'setLineDash', args: [segments] }) },
        fillText(...args: [string, number, number]){ log.push({ kind: 'call', name: 'fillText', args: [...args] }) },
        strokeText(...args: [string, number, number]){ log.push({ kind: 'call', name: 'strokeText', args: [...args] }) },
        drawImage(...args: unknown[]){ log.push({ kind: 'call', name: 'drawImage', args: [...args] }) },
        rotateAround(...args: number[]){ log.push({ kind: 'call', name: 'rotateAround', args }) },
        translateBy(...args: number[]){ log.push({ kind: 'call', name: 'translateBy', args }) },
        rotate(...args: number[]){ log.push({ kind: 'call', name: 'rotate', args }) },
        measureText(text: string){
            return { width: text.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }
        },
        getUnderlyingCanvas(){ return {} }
    }
    for(const p of ['lineJoin', 'lineCap', 'lineWidth', 'strokeStyle', 'fillStyle', 'globalAlpha', 'font', 'textAlign', 'textBaseline']){
        Object.defineProperty(ctx, p, {
            get(){ return props[p] },
            set(v: unknown){ props[p] = v; log.push({ kind: 'prop', name: p, value: v }) }
        })
    }
    return { log, ctx: ctx as unknown as CvsContext }
}
const fillTextSeq = (log: LogEntry[]) =>
    log.filter(e => e.kind === 'call' && e.name === 'fillText').map(e => (e as { args: unknown[] }).args[0] as string)
const flush = async () => { await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0)) }

function mkTag(id: number, x: number, y: number, overrides?: Partial<TextTag>): TextTag {
    return { id, pos: [x, y], ...overrides }
}

/** 自定义录制的标志指令：fillStyle #123456 + fillRect（与 default 兜底内容明显不同） */
const customIntr = (x: number, y: number): RecInstruction<TagPaint>[] => [
    { op: 'set', p: 'fillStyle', v: '#123456' },
    { op: 'call', m: 'fillRect', args: [x, y, 4, 4] }
]

interface FakeSessionOpts {
    meta?: { id?: unknown, displayName?: unknown, params?: unknown }
    /** drawTags 处理器：入参为 stripped infos 与 frame，返回每单元录制 */
    onDrawTags?: (infos: unknown[], frame: unknown) => unknown[]
    onStyleMetas?: (infos: unknown[]) => unknown[]
}
function makeFakeSessionFactory(opts: FakeSessionOpts){
    const calls: { path: string, args: unknown[] }[] = []
    const factory = (_code: string, _onFatal: (m: string) => void, _timeout: number): TagStyleSessionLike => ({
        invoke(path: string, ...args: unknown[]){
            calls.push({ path, args })
            return Promise.resolve().then(() => {
                if(path === 'tagStyleHost.styleMeta')
                    return opts.meta ?? { id: 'fake', displayName: 'Fake' }
                if(path === 'tagStyleHost.drawTags'){
                    const infos = args[0] as unknown[]
                    return opts.onDrawTags?.(infos, args[1]) ?? infos.map(() => [{ op: 'defer' }])
                }
                if(path === 'tagStyleHost.styleMetas')
                    return opts.onStyleMetas?.(args[0] as unknown[]) ?? (args[0] as unknown[]).map(() => ({}))
                throw new Error(`未知调用: ${path}`)
            })
        },
        terminate(){}
    })
    return { factory, calls }
}

const createdStyles: SandboxedTagStyle[] = []
async function createStyle(registerKey: string, opts: FakeSessionOpts){
    const fake = makeFakeSessionFactory(opts)
    const style = await createSandboxedTagStyle('// user code', registerKey, {
        sessionFactory: fake.factory,
        onUpdate: () => {}
    })
    createdStyles.push(style)
    return { style, calls: fake.calls }
}

function registeredRects(){
    const res: { id: number, anchor: number[] }[] = []
    useTextTagRectStore().enumerateTextTagRects((id, v) => {
        res.push({ id, anchor: [...v.anchor] })
    })
    return res
}

beforeEach(() => {
    ensureDomStub()
    resetIdCounter()
    createTestPinia()
    clearTagRecCache()
})
afterEach(() => {
    useConfigStore().config.tagStyleChain = []
    for(const s of createdStyles.splice(0)){
        unregisterTagStyle(s.id)
        s.dispose()
    }
    clearTagRecCache()
})

describe('批次 C - 校验器（validateTagInstructions）', () => {
    it('合法录制通过（字符串色值与 line/lineText/palette 引用）', () => {
        expect(validateTagInstructions([
            { op: 'set', p: 'fillStyle', v: '#fff' },
            { op: 'set', p: 'strokeStyle', v: { $colorRef: 'line', lineId: 3 } },
            { op: 'set', p: 'fillStyle', v: { $colorRef: 'lineText', lineId: 3 } },
            { op: 'set', p: 'fillStyle', v: { $colorRef: 'palette', key: 'bgColor' } },
            { op: 'set', p: 'fillStyle', v: { $colorRef: 'palette', key: 'textTagFontColorHex' } },
            { op: 'call', m: 'fillText', args: ['文字', 0, 0] },
            { op: 'call', m: 'fillRect', args: [0, 0, 10, 10] }
        ])).toBeUndefined()
    })
    it('非法引用拒绝：未知 ref / 非法 palette key / 非有限 lineId', () => {
        expect(validateTagInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'wat' } }])).toBeTruthy()
        expect(validateTagInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'palette', key: 'lineWidth' } }])).toBeTruthy()
        expect(validateTagInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'line', lineId: NaN } }])).toBeTruthy()
        expect(validateTagInstructions([{ op: 'set', p: 'fillStyle', v: { $colorRef: 'lineText', lineId: '1' } }])).toBeTruthy()
    })
    it('骨架校验沿用机制层（非法 op / 非有限数值 / defer 混用）', () => {
        expect(validateTagInstructions([{ op: 'hack' }])).toBeTruthy()
        expect(validateTagInstructions([{ op: 'call', m: 'moveTo', args: [NaN, 0] }])).toBeTruthy()
        expect(validateTagInstructions([{ op: 'defer' }, { op: 'call', m: 'fill' }])).toBeTruthy()
        expect(validateTagInstructions([{ op: 'defer' }])).toBeUndefined()
        expect(validateTagInstructions([{ op: 'none' }])).toBeUndefined()
    })
})

describe('批次 C - meta 校验器（validateTagMeta）', () => {
    it('空 meta 与合法 hitRect 通过', () => {
        expect(validateTagMeta({})).toBeUndefined()
        expect(validateTagMeta({ hitRect: { dx: -10, dy: -5, w: 20, h: 10 } })).toBeUndefined()
    })
    it('非法字段/结构/数值拒绝', () => {
        expect(validateTagMeta(null)).toBeTruthy()
        expect(validateTagMeta({ nope: 1 })).toBeTruthy()
        expect(validateTagMeta({ hitRect: { dx: 0, dy: 0, w: NaN, h: 1 } })).toBeTruthy()
        expect(validateTagMeta({ hitRect: { dx: 0, dy: 0, w: -1, h: 1 } })).toBeTruthy()
        expect(validateTagMeta({ hitRect: 'x' })).toBeTruthy()
    })
    it('hitQuad（2026-12-08）：合法四点通过；点数/结构/数值非法拒绝', () => {
        expect(validateTagMeta({ hitQuad: [[0, 0], [10, 0], [10, 5], [0, 5]] })).toBeUndefined()
        expect(validateTagMeta({ hitQuad: [[0, 0], [10, 0], [10, 5]] })).toBeTruthy() // 3 点
        expect(validateTagMeta({ hitQuad: [[0, 0], [10, 0], [10, 5], [0, NaN]] })).toBeTruthy()
        expect(validateTagMeta({ hitQuad: [[0, 0], [10, 0], [10, 5], [0, 5, 9]] })).toBeTruthy()
        expect(validateTagMeta({ hitQuad: 'x' })).toBeTruthy()
        expect(validateTagMeta({ hitRect: { dx: 0, dy: 0, w: 5, h: 5 }, hitQuad: [[0, 0], [1, 0], [1, 1], [0, 1]] })).toBeUndefined()
    })
})

describe('批次 C - 加载握手（createSandboxedTagStyle）', () => {
    it('握手成功：以 registerKey 注册，脚本自报 id 仅作展示', async () => {
        const { style, calls } = await createStyle('rk1', { meta: { id: 'script-id', displayName: '脚本名' } })
        expect(style.id).toBe('rk1')
        expect(style.displayName).toBe('脚本名')
        expect(style.state).toBe('ready')
        expect(calls.map(c => c.path)).toEqual(['tagStyleHost.styleMeta'])
    })
    it('握手失败（无字符串 id）：reject 且不注册', async () => {
        await expect(createStyle('rk2', { meta: { displayName: 'x' } })).rejects.toThrow()
    })
    it('prelude/epilogue 拼接：包含捕获包装与宿主入口', () => {
        const code = buildSandboxTagStyleCode('REGISTER_HERE')
        expect(code).toContain("if(name === 'tagStyle') __tagStyle = obj;")
        expect(code).toContain('REGISTER_HERE')
        expect(code).toContain("__origRegister('tagStyleHost'")
        expect(code).toContain('drawTags')
    })
})

describe('批次 C - 沙箱样式渲染全流程', () => {
    it('未命中当帧 default 兜底；录制到达后重录为自定义内容；送入沙箱的是 TagInfo 形同构的 strip 数据', async () => {
        let receivedInfos: unknown[] = []
        const { calls } = await createStyle('sb1', {
            onDrawTags(infos){
                receivedInfos = infos
                return infos.map(i => {
                    const t = (i as { tag: { pos: number[] } }).tag
                    return customIntr(t.pos[0], t.pos[1])
                })
            }
        })
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 100, 100, { text: '沙箱' })] })
        useConfigStore().config.tagStyleChain = ['sb1']
        const tag = useSaveStore().save!.textTags![0]
        //第一帧：录制未到达 → default 兜底直画
        const r1 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r1.ctx, tag)
        expect(fillTextSeq(r1.log)).toEqual(['沙箱'])
        await flush()
        //到达后：recVersion 递增 → 签名失配 → 重录 → 自定义内容
        const r2 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r2.ctx, tag)
        expect(fillTextSeq(r2.log)).toEqual([])
        expect(r2.log).toContainEqual({ kind: 'prop', name: 'fillStyle', value: '#123456' })
        expect(r2.log).toContainEqual({ kind: 'call', name: 'fillRect', args: [100, 100, 4, 4] })
        //drawTags 只批量调用一次；infos 与宿主 TagInfo 同构（tag 包装 + active）
        expect(calls.filter(c => c.path === 'tagStyleHost.drawTags').length).toBe(1)
        const info = receivedInfos[0] as { tag: { id: number, text: string }, active: boolean }
        expect(info.tag.id).toBe(1)
        expect(info.tag.text).toBe('沙箱')
        expect(info.active).toBe(false)
        //第三帧：外层缓存命中，不再调用沙箱
        const r3 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r3.ctx, tag)
        expect(r3.log).toContainEqual({ kind: 'call', name: 'fillRect', args: [100, 100, 4, 4] })
        expect(calls.filter(c => c.path === 'tagStyleHost.drawTags').length).toBe(1)
    })
    it('forId 上下文进 strip：线路上下文随 info 送入沙箱', async () => {
        let received: unknown
        await createStyle('sb2', {
            onDrawTags(infos){ received = infos[0]; return infos.map(() => [{ op: 'defer' }]) }
        })
        const line = createLine([], { color: '#ff0000', name: '1号线' })
        useSaveStore().save = createEmptySave({ lines: [line], textTags: [mkTag(1, 0, 0, { forId: line.id })] })
        useConfigStore().config.tagStyleChain = ['sb2']
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, useSaveStore().save!.textTags![0])
        await flush()
        const info = received as { forLine: { lineId: number, color: string, name: string } }
        expect(info.forLine.lineId).toBe(line.id)
        expect(info.forLine.color).toBe('#ff0000')
        expect(info.forLine.name).toBe('1号线')
    })
    it('单单元抛错（$unitError）：该标签回退 default，不拖垮样式', async () => {
        const { style, calls } = await createStyle('sb3', {
            onDrawTags: infos => infos.map(() => ({ $unitError: 'boom' }))
        })
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '兜底' })] })
        useConfigStore().config.tagStyleChain = ['sb3']
        const tag = useSaveStore().save!.textTags![0]
        //先渲染一次积累录制请求，flush 后 $unitError 到达并缓存为 defer
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tag)
        await flush()
        expect(calls.filter(c => c.path === 'tagStyleHost.drawTags').length).toBe(1)
        const { log, ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(fillTextSeq(log)).toEqual(['兜底'])
        expect(style.state).toBe('ready') //单元错误不降级整样式
    })
    it('录制校验失败：整样式 errored 永久回退 default（不再调用沙箱）', async () => {
        const { style, calls } = await createStyle('sb4', {
            onDrawTags: infos => infos.map(() => [{ op: 'hack' }])
        })
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '降级' })] })
        useConfigStore().config.tagStyleChain = ['sb4']
        const tag = useSaveStore().save!.textTags![0]
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tag)
        await flush()
        expect(style.state).toBe('errored')
        const { log, ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(fillTextSeq(log)).toEqual(['降级'])
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(calls.filter(c => c.path === 'tagStyleHost.drawTags').length).toBe(1)
    })
    it("脚本 return 'none'：到达后渲染为空（不登记 rect）", async () => {
        await createStyle('sb5', {
            onDrawTags: infos => infos.map(() => [{ op: 'none' }])
        })
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '隐藏' })] })
        useConfigStore().config.tagStyleChain = ['sb5']
        const tag = useSaveStore().save!.textTags![0]
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tag)
        await flush()
        const { log, ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(log.filter(e => e.kind === 'call')).toEqual([])
        expect(registeredRects()).toEqual([])
    })
    it('样式链：首样式 defer → 链中下一个的内容生效（含链式 meta）', async () => {
        await createStyle('sbA', { onDrawTags: infos => infos.map(() => [{ op: 'defer' }]) })
        await createStyle('sbB', {
            onDrawTags: infos => infos.map(i => {
                const t = (i as { tag: { pos: number[] } }).tag
                return customIntr(t.pos[0], t.pos[1])
            }),
            onStyleMetas: infos => infos.map(() => ({ hitRect: { dx: -50, dy: -20, w: 100, h: 40 } }))
        })
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 100, 100, { text: '链' })] })
        useConfigStore().config.tagStyleChain = ['sbA', 'sbB']
        const tag = useSaveStore().save!.textTags![0]
        //第一帧：两者都未到达 → default 兜底
        const r1 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r1.ctx, tag)
        expect(fillTextSeq(r1.log)).toEqual(['链'])
        await flush()
        //到达后：A defer → B 内容
        const r2 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r2.ctx, tag)
        expect(r2.log).toContainEqual({ kind: 'call', name: 'fillRect', args: [100, 100, 4, 4] })
        //链式 meta：B 认领（A defer），hitRect 生效（锚点 = pos）
        expect(registeredRects()).toEqual([{ id: 1, anchor: [100, 100] }])
    })
    it('meta.hitRect 缺省时回退 default 公式重测登记（仅测量不产生像素）', async () => {
        await createStyle('sb6', {
            onDrawTags: infos => infos.map(i => {
                const t = (i as { tag: { pos: number[] } }).tag
                return customIntr(t.pos[0], t.pos[1])
            })
            //styleMetas 缺省 → 每单元 {} → 回退 default 重测
        })
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 100, 100, { text: '重测' })] })
        useConfigStore().config.tagStyleChain = ['sb6']
        const tag = useSaveStore().save!.textTags![0]
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tag)
        await flush()
        const { log, ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        //自定义内容画出；default 重测只登记不产生额外文本像素
        expect(fillTextSeq(log)).toEqual([])
        expect(r2RectOf(1)).toEqual([100, 100])
    })
    it('ColorRef 逐帧解析：line/lineText 引用在回放时解析为当前线路色', async () => {
        await createStyle('sb7', {
            onDrawTags: infos => infos.map(i => {
                const lineId = (i as { forLine: { lineId: number } }).forLine.lineId
                return [
                    { op: 'set', p: 'fillStyle', v: { $colorRef: 'line', lineId } },
                    { op: 'call', m: 'fillRect', args: [0, 0, 10, 10] },
                    { op: 'set', p: 'fillStyle', v: { $colorRef: 'lineText', lineId } },
                    { op: 'call', m: 'fillRect', args: [0, 0, 5, 5] }
                ]
            })
        })
        const line = createLine([], { color: '#ff0000' })
        useSaveStore().save = createEmptySave({ lines: [line], textTags: [mkTag(1, 0, 0, { forId: line.id, text: '引用' })] })
        useConfigStore().config.tagStyleChain = ['sb7']
        const tag = useSaveStore().save!.textTags![0]
        await flush()
        const { log, ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(log).toContainEqual({ kind: 'prop', name: 'fillStyle', value: '#ff0000' })
        //lineText：未淡化 → 反色二值（line 无 tagTextColor）
        const { useColorProcStore } = await import('aarc-core/models/stores/utils/colorProcStore')
        const inv = useColorProcStore().colorProcInvBinary.convert('#ff0000')
        expect(log).toContainEqual({ kind: 'prop', name: 'fillStyle', value: inv })
    })
    it('palette 引用解析 + exporting 帧标志随帧传入沙箱', async () => {
        let receivedFrame: unknown
        await createStyle('sb8', {
            onDrawTags(infos, frame){
                receivedFrame = frame
                return infos.map(() => [
                    { op: 'set', p: 'fillStyle', v: { $colorRef: 'palette', key: 'textTagFontColorHex' } },
                    { op: 'call', m: 'fillRect', args: [0, 0, 4, 4] }
                ])
            }
        })
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '调色板' })] })
        useConfigStore().config.tagStyleChain = ['sb8']
        const tag = useSaveStore().save!.textTags![0]
        useRenderOptionsStore().exporting = true
        //先渲染一次积累录制请求（未命中当帧 default 兜底），flush 后到达
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tag)
        await flush()
        const { log, ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(log).toContainEqual({ kind: 'prop', name: 'fillStyle', value: '#333333' })
        const frame = receivedFrame as { exporting: boolean, palette: { bgColor: string } }
        expect(frame.exporting).toBe(true)
        expect(frame.palette.bgColor).toBe('#ffffff')
        useRenderOptionsStore().exporting = false
    })
})

function r2RectOf(id: number): number[] | undefined {
    return registeredRects().find(r => r.id === id)?.anchor
}

/**
 * 批次 D（2026-10-29）：recordTagStyleSamples 一次性样例录制（资源头像用）。
 * 会话用真实 prelude/epilogue + new Function 的本地工厂（同 tagStyleStore.test.ts），
 * 不经过注册表/缓存，用完即 terminate。
 */
function localSampleFactory(code: string, onFatal: (msg: string) => void): TagStyleSessionLike {
    const registered: Record<string, Record<string, (...args: unknown[]) => unknown>> = {}
    try {
        const full = buildSandboxTagStyleCode(code)
        const fn = new Function('register', 'call', `return (async function(){ ${full} })()`)
        const done = (fn as (r: (n: string, o: never) => void, c: () => Promise<never>) => Promise<void>)(
            (n, o) => { registered[n] = o }, () => Promise.reject(new Error('no apis')))
        done.catch(e => onFatal(e instanceof Error ? e.message : String(e)))
    } catch (e) {
        onFatal(e instanceof Error ? e.message : String(e))
    }
    return {
        async invoke(path: string, ...args: unknown[]) {
            const parts = path.split('.')
            let target: unknown = registered[parts[0]]
            for (let i = 1; i < parts.length; i++)
                target = (target as Record<string, unknown>)?.[parts[i]]
            if (typeof target !== 'function')
                throw new Error('未知路径: ' + path)
            return (target as (...a: unknown[]) => unknown)(...args)
        },
        terminate() { }
    }
}

describe('批次 D - recordTagStyleSamples（一次性样例录制）', () => {
    const frame = { exporting: false, palette: {} } as unknown as TagRenderFrameContext
    const infos: TagInfo[] = [
        { tag: mkTag(1, 0, 0, { text: '甲' }), active: false },
        { tag: mkTag(2, 10, 10, { text: '乙' }), active: false }
    ]
    const record = (code: string) =>
        recordTagStyleSamples(code, infos, frame, { sessionFactory: localSampleFactory })

    it('正常录制：返回每单元指令，不注册进样式注册表', async () => {
        const recs = await record(`
register('tagStyle', {
    id: 'sample-style',
    drawTag(info, ctx){ ctx.fillRect(info.tag.pos[0], info.tag.pos[1], 4, 4) }
})`)
        expect(recs.length).toBe(2)
        expect(recs[0]).toContainEqual({ op: 'call', m: 'fillRect', args: [0, 0, 4, 4] })
        expect(recs[1]).toContainEqual({ op: 'call', m: 'fillRect', args: [10, 10, 4, 4] })
        expect(getTagStyle('sample-style').id).toBe('default') // 不进注册表
    })

    it('单单元抛错归一为 defer 录制（回放方画 default）', async () => {
        const recs = await record(`
register('tagStyle', {
    id: 's2',
    drawTag(info, ctx){
        if(info.tag.id === 1) throw new Error('boom')
        ctx.fillRect(0, 0, 1, 1)
    }
})`)
        expect(isRecDeferRecording(recs[0])).toBe(true)
        expect(recs[1]).toContainEqual({ op: 'call', m: 'fillRect', args: [0, 0, 1, 1] })
    })

    it('显式 none / defer 标记保留（回放方分别跳过/画 default）', async () => {
        const recs = await record(`
register('tagStyle', {
    id: 's3',
    drawTag(info, ctx){
        if(info.tag.id === 1) return 'none'
        ctx.deferToDefault()
    }
})`)
        expect(isRecNoneRecording(recs[0])).toBe(true)
        expect(isRecDeferRecording(recs[1])).toBe(true)
    })

    it('脚本未注册 tagStyle（握手失败）：reject', async () => {
        await expect(record('var x = 1;')).rejects.toThrow()
    })

    it('脚本未提供字符串 id：reject', async () => {
        await expect(record(`register('tagStyle', { drawTag(){} })`)).rejects.toThrow()
    })
})

describe('样式参数（diy-style-params 批次 B：声明握手 + 决议值透传）', () => {
    it('握手：合法参数声明挂上 paramDecls；非法项 warn+丢弃；未声明为 undefined', async () => {
        const { style } = await createStyle('tp1', { meta: { id: 'x', params: [
            { name: 'pad', type: 'number', default: 4, min: 0, max: 40 },
            { name: '1bad', type: 'number', default: 1 },
            { name: 'mode', type: 'enum', default: 'a', options: [{ value: 'a' }, { value: 'b' }] }
        ] } })
        expect(style.paramDecls?.map(d => d.name)).toEqual(['pad', 'mode'])
        const bare = await createStyle('tp2', { meta: { id: 'y' } })
        expect(bare.style.paramDecls).toBeUndefined()
    })
    it('三层决议进 paramsList：单元覆盖 > config 全局值 > 声明默认；参数变化触发重录', async () => {
        const { calls } = await createStyle('tp3', {
            meta: { id: 'x', params: [
                { name: 'pad', type: 'number', default: 4, min: 0, max: 40 },
                { name: 'bold', type: 'boolean', default: false }
            ] },
            onDrawTags(infos){ return infos.map(() => customIntr(0, 0)) }
        })
        useSaveStore().save = createEmptySave({ textTags: [
            mkTag(1, 0, 0, { text: '甲' }),
            mkTag(2, 50, 0, { text: '乙', tagStyleParams: { pad: 9 } })
        ] })
        useConfigStore().config.tagStyleChain = ['tp3']
        useConfigStore().config.tagStyleParams['tp3'] = { pad: 10, bold: true }
        const tags = useSaveStore().save!.textTags!
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tags[0])
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tags[1])
        await flush()
        const dp = calls.filter(c => c.path === 'tagStyleHost.drawTags').at(-1)!
        //tag1 全局值；tag2 单元覆盖 pad、bold 落全局
        expect(dp.args[2]).toEqual([{ pad: 10, bold: true }, { pad: 9, bold: true }])
        //参数变化 → 外层链级签名 + 沙箱内部签名同时失配 → 重新请求录制
        useConfigStore().config.tagStyleParams['tp3'] = { pad: 12, bold: true }
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tags[0])
        await flush()
        const dp2 = calls.filter(c => c.path === 'tagStyleHost.drawTags').at(-1)!
        expect(dp2.args[2]).toEqual([{ pad: 12, bold: true }])
    })
    it('未声明参数：paramsList 恒 {}（行为与参数功能引入前一致）', async () => {
        const { calls } = await createStyle('tp4', {
            onDrawTags(infos){ return infos.map(() => customIntr(0, 0)) }
        })
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '甲' })] })
        useConfigStore().config.tagStyleChain = ['tp4']
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, useSaveStore().save!.textTags![0])
        await flush()
        const dp = calls.filter(c => c.path === 'tagStyleHost.drawTags').at(-1)!
        expect(dp.args[2]).toEqual([{}])
    })
})

describe('whenRecordingsSettled（导出前等待录制排空，对标 sandboxStaStyle.test.ts 同名组）', () => {
    const frame = (): TagRenderFrameContext => ({ exporting: false, palette: {} } as unknown as TagRenderFrameContext)
    const info = (): TagInfo => ({ tag: mkTag(1, 100, 100, { text: '甲' }), active: false })
    const drawTagsHandler = (path: string, args: unknown[]) => {
        if(path === 'tagStyleHost.drawTags'){
            const infos = args[0] as { tag: { pos: number[] } }[]
            return infos.map(i => customIntr(i.tag.pos[0], i.tag.pos[1]))
        }
        if(path === 'tagStyleHost.styleMetas')
            return (args[0] as unknown[]).map(() => ({}))
        throw new Error('unexpected: ' + path)
    }
    function makeSession(handler: (path: string, args: unknown[]) => unknown): TagStyleSessionLike {
        return {
            invoke(path: string, ...args: unknown[]){
                return Promise.resolve().then(() => handler(path, args))
            },
            terminate(){}
        }
    }
    function makeStyle(handler: (path: string, args: unknown[]) => unknown){
        const style = new SandboxedTagStyle('test-style', '测试样式', makeSession(handler), { onUpdate: () => {} })
        style.markReady()
        return style
    }
    /** 录制器里是否包含自定义录制的标志指令（fillStyle #123456） */
    const hasCustom = (rec: RecCanvasRecorder<TagPaint>) =>
        rec.instructions.some(i => i.op === 'set' && i.p === 'fillStyle' && i.v === '#123456')

    it('无录制工作时立即 resolve', async () => {
        const style = makeStyle(drawTagsHandler)
        expect(style.hasPendingRecordings()).toBe(false)
        await style.whenRecordingsSettled()
    })

    it('miss 积累后在批次到达时 resolve，之后同签名帧命中缓存', async () => {
        const style = makeStyle(drawTagsHandler)
        style.drawTag(info(), new RecCanvasRecorder<TagPaint>(), frame())
        expect(style.hasPendingRecordings()).toBe(true)
        let settled = false
        const p = style.whenRecordingsSettled().then(() => { settled = true })
        await flush()
        await p
        expect(settled).toBe(true)
        expect(style.hasPendingRecordings()).toBe(false)
        const rec = new RecCanvasRecorder<TagPaint>()
        style.drawTag(info(), rec, frame())
        expect(hasCustom(rec)).toBe(true)
    })

    it('invoke 失败（errored）时放行不悬挂，并清空待录', async () => {
        const style = makeStyle(() => { throw new Error('脚本炸了') })
        style.drawTag(info(), new RecCanvasRecorder<TagPaint>(), frame())
        expect(style.hasPendingRecordings()).toBe(true)
        let settled = false
        const p = style.whenRecordingsSettled().then(() => { settled = true })
        await flush()
        await p
        expect(settled).toBe(true)
        expect(style.state).toBe('errored')
        expect(style.hasPendingRecordings()).toBe(false)
    })

    it('exporting 属于帧签名：编辑器帧缓存对导出帧失效，settle 后导出帧命中自定义录制', async () => {
        const style = makeStyle(drawTagsHandler)
        //编辑器帧（exporting:false）填充缓存
        style.drawTag(info(), new RecCanvasRecorder<TagPaint>(), frame())
        await style.whenRecordingsSettled()
        const editRec = new RecCanvasRecorder<TagPaint>()
        style.drawTag(info(), editRec, frame())
        expect(hasCustom(editRec)).toBe(true)
        //导出帧（exporting:true）签名失配：当帧 default 兜底并积累新请求
        const exportFrame: TagRenderFrameContext = { ...frame(), exporting: true }
        const firstExportRec = new RecCanvasRecorder<TagPaint>()
        style.drawTag(info(), firstExportRec, exportFrame)
        expect(hasCustom(firstExportRec)).toBe(false)
        expect(style.hasPendingRecordings()).toBe(true)
        //预热后等待排空：正式导出渲染命中自定义录制
        await style.whenRecordingsSettled()
        const secondExportRec = new RecCanvasRecorder<TagPaint>()
        style.drawTag(info(), secondExportRec, exportFrame)
        expect(hasCustom(secondExportRec)).toBe(true)
    })

    it('getSandboxedTagStylesInChain：收集各级链引用的沙箱样式并集（级联，2026-11-29）', async () => {
        await createStyle('chain-sb1', {})
        await createStyle('chain-sb2', {})
        //并集语义不重演链解析终止：未注册 id 被注册表过滤，但其后的样式仍收集
        //（多余的等待只排空一次录制，无副作用）
        useConfigStore().config.tagStyleChain = ['chain-sb1', 'nonexistent', 'chain-sb2']
        expect(getSandboxedTagStylesInChain().map(s => s.id)).toEqual(['chain-sb1', 'chain-sb2'])
        //链上两个沙箱样式：都收集
        useConfigStore().config.tagStyleChain = ['chain-sb1', 'chain-sb2']
        expect(getSandboxedTagStylesInChain().map(s => s.id)).toEqual(['chain-sb1', 'chain-sb2'])
        //空链（生效样式 = defaultTagStyle）：零开销
        useConfigStore().config.tagStyleChain = []
        expect(getSandboxedTagStylesInChain()).toEqual([])
    })
})

describe('未命中陈旧回放（2026-12-07 闪烁修复，docs/diy/symmetry-sta-tag.md）', () => {
    /** 预热：首帧（default 兜底）+ 等录制到达，返回标签 */
    async function warm(key: string, onDrawTags?: (infos: unknown[]) => unknown[]){
        const opts = onDrawTags
            ? { onDrawTags }
            : { onDrawTags(infos: unknown[]){
                return infos.map(i => customIntr((i as { tag: { pos: number[] } }).tag.pos[0], (i as { tag: { pos: number[] } }).tag.pos[1]))
            } }
        await createStyle(key, opts)
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 100, 100, { text: '甲' })] })
        useConfigStore().config.tagStyleChain = [key]
        const tag = useSaveStore().save!.textTags![0]
        useTextTagCvsWorker().renderOneTextTag(createCtxRecorder().ctx, tag)
        await flush()
        return tag
    }
    const hasCustom = (log: LogEntry[]) =>
        log.some(e => e.kind === 'prop' && e.name === 'fillStyle' && e.value === '#123456')

    it('签名失配（改文字）→ 回放上一份自定义录制，不当帧闪默认样式', async () => {
        const tag = await warm('sr1')
        tag.text = '乙'
        const r = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r.ctx, tag)
        //陈旧回放：仍为上一次的自定义内容（修复前此处是 default 的 fillText '乙'）
        expect(hasCustom(r.log)).toBe(true)
        expect(fillTextSeq(r.log)).toEqual([])
    })
    it('pos 变化 → 陈旧录制经前缀 translate 平移后再回放（2026-12-08 前缀注入重写）', async () => {
        const tag = await warm('sr2')
        tag.pos = [200, 150]
        const r = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r.ctx, tag)
        expect(hasCustom(r.log)).toBe(true)
        //shiftRecInstructions 重写后：整体平移 = 回放开头注入 translate（原录制坐标不动）
        expect(r.log).toContainEqual({ kind: 'call', name: 'translateBy', args: [100, 50] })
        expect(r.log).toContainEqual({ kind: 'call', name: 'fillRect', args: [100, 100, 4, 4] })
    })
    it('上一份为 none（显式隐藏）→ 签名失配后保持隐藏，不回退默认', async () => {
        const tag = await warm('sr3', () => [[{ op: 'none' }]])
        tag.text = '乙'
        const r = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r.ctx, tag)
        //既不画默认（无 fillText），也不画旧内容（无 fillRect）
        expect(fillTextSeq(r.log)).toEqual([])
        expect(hasCustom(r.log)).toBe(false)
    })
    it('导出帧不做陈旧回放：维持当帧默认兜底（陈旧内容不可外流）', async () => {
        const tag = await warm('sr4')
        useRenderOptionsStore().exporting = true
        try{
            tag.text = '乙'
            const r = createCtxRecorder()
            useTextTagCvsWorker().renderOneTextTag(r.ctx, tag)
            expect(hasCustom(r.log)).toBe(false)
            expect(fillTextSeq(r.log)).toEqual(['乙'])
        }finally{
            useRenderOptionsStore().exporting = false
        }
    })
})
