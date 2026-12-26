// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { LineType, TextTag } from 'aarc-core/models/save'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { getTagStyle, registerTagStyle, unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { defaultTagStyle } from 'aarc-core/models/cvs/tagStyle/defaultTagStyle'
import { getActiveTagStyle, getSandboxedTagStylesInChain } from 'aarc-core/models/cvs/tagStyle/chain'
import {
    cascadeEntriesForTag, clearTagCascadeMemo, getTagStyleEntriesForTag,
    getTagStyleForTag, mergeLeveledTagStyleParams, resolveTagCascadeOwners
} from 'aarc-core/models/cvs/tagStyle/cascade'
import { describeTagStyleCascade, tagStyleClaimNotesForTag, tagStyleLeveledParamDecls, tagStyleParamFallbacksOf } from 'aarc-core/models/cvs/tagStyle/cascadeDescribe'
import {
    SandboxedTagStyle, TagStyleSessionLike, createSandboxedTagStyle
} from 'aarc-core/models/cvs/tagStyle/sandboxHost'
import { RecCanvasRecorder } from 'aarc-core/models/cvs/recordCanvas/adapters'
import { collectTagInfo, getTagPalette } from 'aarc-core/models/cvs/tagStyle/collect'
import { resolveStyleParams, StyleParamDecl } from 'aarc-core/models/cvs/recordCanvas/params'
import { TagPaint, TagRenderFrameContext, TagStyle } from 'aarc-core/models/cvs/tagStyle/types'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createEmptySave, createLine } from '../../helpers/saveFactory'

/**
 * 文字标签样式级联测试（2026-11-29，docs/diy-tag-style/README.md "级联"小节，
 * 仿 staStyleLeveledChain.test.ts）：标签级联 = 本标签链（2026-12-07 标签级链）
 * → forId 归属线路链 → 归属线路组链（含默认分组）→ 全局链；仅 forId 标签参与
 * 线/组级；支线跟随主线（标签级链不受此规则影响）；无 scope/传染/优先级。
 * 覆盖：级别顺序、跨级去重、显式 'default' 级联截断（2026-12-08）、未注册 id
 * 本级截断、归属解析（支线/悬空组/默认分组）、memo 失效、沙箱样式 defer 沿级联
 * 下传、导出沙箱样式并集、级联预览
 */

const registered: string[] = []
interface MkPlainStyleOpts {
    params?: { name: string, defaultValue: number | boolean | string }[]
}
function mkPlainStyle(id: string, marker: string, opts?: MkPlainStyleOpts): TagStyle {
    registered.push(id)
    const style: TagStyle = {
        id, displayName: id,
        paramDecls: opts?.params?.map((p): StyleParamDecl => {
            if(typeof p.defaultValue === 'boolean')
                return { name: p.name, type: 'boolean', default: p.defaultValue }
            if(typeof p.defaultValue === 'number')
                return { name: p.name, type: 'number', default: p.defaultValue }
            return { name: p.name, type: 'string', default: String(p.defaultValue) }
        }),
        drawTag(info, ctx){
            ctx.fillStyle = marker
            ctx.fillRect(info.tag.pos[0], info.tag.pos[1], 2, 2)
        },
        meta(){ return {} }
    }
    registerTagStyle(style)
    return style
}

/** 自定义录制的标志指令（与 default 兜底内容明显不同） */
const customIntr = (x: number, y: number) => [
    { op: 'set', p: 'fillStyle', v: '#123456' },
    { op: 'call', m: 'fillRect', args: [x, y, 4, 4] }
]
interface FakeSessionOpts {
    /** styleMeta 握手返回的参数声明（沙箱样式 paramDecls 来源） */
    declParams?: unknown[]
    /** drawTags 处理器：入参为 stripped infos 与决议参数表，返回每单元录制 */
    onDrawTags?: (infos: unknown[], paramsList?: unknown[]) => unknown[]
}
function makeFakeSessionFactory(opts: FakeSessionOpts){
    const factory = (_code: string, _onFatal: (m: string) => void, _timeout: number): TagStyleSessionLike => ({
        invoke(path: string, ...args: unknown[]){
            return Promise.resolve().then(() => {
                if(path === 'tagStyleHost.styleMeta')
                    return { id: 'fake', displayName: 'Fake', params: opts.declParams }
                if(path === 'tagStyleHost.drawTags')
                    return opts.onDrawTags?.(args[0] as unknown[], args[2] as unknown[])
                        ?? (args[0] as unknown[]).map(() => [{ op: 'defer' }])
                if(path === 'tagStyleHost.styleMetas')
                    return (args[0] as unknown[]).map(() => ({}))
                throw new Error(`未知调用: ${path}`)
            })
        },
        terminate(){}
    })
    return factory
}
const createdStyles: SandboxedTagStyle[] = []
async function createSandboxStyle(registerKey: string, opts: FakeSessionOpts){
    const style = await createSandboxedTagStyle('// user code', registerKey, {
        sessionFactory: makeFakeSessionFactory(opts),
        onUpdate: () => {}
    })
    createdStyles.push(style)
    return style
}

function mkTag(id: number, overrides?: Partial<TextTag>): TextTag {
    return { id, pos: [id * 10, id * 10], ...overrides }
}

function setupSave(overrides?: Parameters<typeof createEmptySave>[0]){
    const save = createEmptySave({
        meta: { textTagIconsVersion: 1 },
        ...overrides
    })
    useSaveStore().save = save
    return save
}
const lineOf = (id: number) => useSaveStore().save!.lines.find(l => l.id === id)!

const frame = (): TagRenderFrameContext => ({
    exporting: false,
    palette: getTagPalette()
})
/** 同步绘制一条标签；沙箱录制未命中时当帧委托 deferTarget（级联下传语义），
 *  返回绘制返回值与录制指令（defer 的沿链传递须经一轮异步补录后再画才可见） */
function drawTagSync(t: TextTag, style: TagStyle){
    const rec = new RecCanvasRecorder<TagPaint>()
    const ret = style.drawTag(collectTagInfo(t, false), rec, frame())
    return { ret, instructions: rec.instructions }
}
const hasCustomMark = (instructions: unknown[]) =>
    JSON.stringify(instructions).includes('#123456')
const flush = async () => { await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0)) }

beforeEach(() => {
    ensureDomStub()
    resetIdCounter()
    createTestPinia()
})
afterEach(() => {
    const cfg = useConfigStore().config
    cfg.tagStyleChain = []
    cfg.lineGroupDefault = {}
    while(registered.length)
        unregisterTagStyle(registered.pop()!)
    for(const s of createdStyles.splice(0)){
        unregisterTagStyle(s.id)
        s.dispose()
    }
    clearTagCascadeMemo()
})

describe('标签级联：级别顺序与归属', () => {
    it('forId 标签：线路链 > 组链 > 全局链逐级命中；无 forId 只走全局链', () => {
        mkPlainStyle('l1', '#aa0000')
        mkPlainStyle('g1', '#bb0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({
            lines: [
                createLine([], { id: 11, group: 1, tagStyleChain: ['l1'] }),
                createLine([], { id: 12, group: 1 })
            ],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, tagStyleChain: ['g1'] }]
        })
        useConfigStore().config.tagStyleChain = ['gl']
        const forLineTag = mkTag(1, { forId: 11 })
        const plainTag = mkTag(2)
        expect(getTagStyleForTag(forLineTag).id).toBe('chain:l1|g1|gl')
        //线路无链 → 组级
        expect(getTagStyleForTag(mkTag(3, { forId: 12 })).id).toBe('chain:g1|gl')
        //无 forId：只走全局链
        expect(getTagStyleForTag(plainTag).id).toBe(getActiveTagStyle().id)
    })

    it('全部缺省 = default（直画路径）；未设置层的链字段不产出条目', () => {
        setupSave({ lines: [createLine([], { id: 11 })] })
        expect(getTagStyleForTag(mkTag(1, { forId: 11 }))).toBe(defaultTagStyle)
        expect(getTagStyleForTag(mkTag(2))).toBe(defaultTagStyle)
    })

    it('跨级去重：同 key 只保留最高级的一次', () => {
        mkPlainStyle('x', '#aa0000')
        mkPlainStyle('l1', '#bb0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({
            lines: [createLine([], { id: 11, group: 1, tagStyleChain: ['x', 'l1'] })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, tagStyleChain: ['x'] }]
        })
        useConfigStore().config.tagStyleChain = ['x', 'gl']
        const entries = cascadeEntriesForTag(mkTag(1, { forId: 11 }))
        expect(entries.map(e => e.key)).toEqual(['x', 'l1', 'gl'])
        expect(getTagStyleForTag(mkTag(1, { forId: 11 })).id).toBe('chain:x|l1|gl')
    })

    it("显式 'default' 截断整条级联：更低级不再拼接；未注册 id 只截断本级", () => {
        mkPlainStyle('x', '#aa0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({ lines: [createLine([], { id: 11, tagStyleChain: ['x', 'default', 'y'] })] })
        useConfigStore().config.tagStyleChain = ['gl']
        //线路级链含显式 default：级联到此为止，全局 gl 不参与（其后的 y 亦忽略）
        expect(cascadeEntriesForTag(mkTag(1, { forId: 11 })).map(e => e.key)).toEqual(['x'])
        //未注册 id：只截断本级（容错降级），级联继续
        lineOf(11).tagStyleChain = ['nope', 'x']
        clearTagCascadeMemo()
        expect(cascadeEntriesForTag(mkTag(1, { forId: 11 })).map(e => e.key)).toEqual(['gl'])
    })

    it("显式 'default' 级联截断：线路级截断组/全局；['default'] 单独成链 = 强制内置默认", () => {
        mkPlainStyle('t1', '#aa0000')
        mkPlainStyle('g1', '#bb0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({
            lines: [createLine([], { id: 11, group: 1, tagStyleChain: ['default'] })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, tagStyleChain: ['g1'] }]
        })
        useConfigStore().config.tagStyleChain = ['gl']
        //线路级 ['default']：组/全局全被截断，无更高级条目 → 内置默认兜底
        expect(getTagStyleForTag(mkTag(1, { forId: 11 }))).toBe(defaultTagStyle)
        //更高级（标签级）条目不受截断影响
        expect(getTagStyleForTag(mkTag(2, { forId: 11, tagStyleChain: ['t1'] })).id).toBe('t1')
    })

    it('支线 forId 跟随主线：支线自己的链不生效，链与组都按主线解析', () => {
        mkPlainStyle('main', '#aa0000')
        mkPlainStyle('branch', '#bb0000')
        mkPlainStyle('gmain', '#cc0000')
        setupSave({
            lines: [
                createLine([], { id: 11, group: 1, tagStyleChain: ['main'] }),
                createLine([], { id: 12, parent: 11, tagStyleChain: ['branch'] })
            ],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, tagStyleChain: ['gmain'] }]
        })
        useConfigStore().config.tagStyleChain = []
        const tag = mkTag(1, { forId: 12 })
        //归属线路 = 族主线 11（支线 12 被替换），组也取主线 11 的组
        expect(resolveTagCascadeOwners(tag).line?.id).toBe(11)
        expect(resolveTagCascadeOwners(tag).group?.id).toBe(1)
        expect(getTagStyleForTag(tag).id).toBe('chain:main|gmain')
    })

    it('未指派组的线路：默认分组（config.lineGroupDefault.tagStyleChain）殿后参与', () => {
        mkPlainStyle('gd', '#aa0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({ lines: [createLine([], { id: 11 })] })
        useConfigStore().config.tagStyleChain = ['gl']
        useConfigStore().config.lineGroupDefault = { tagStyleChain: ['gd'] }
        expect(getTagStyleForTag(mkTag(1, { forId: 11 })).id).toBe('chain:gd|gl')
        //lineGroupDefault 未设置 → 无组级
        useConfigStore().config.lineGroupDefault = {}
        clearTagCascadeMemo()
        expect(getTagStyleForTag(mkTag(1, { forId: 11 })).id).toBe('gl')
    })

    it('悬空 group（组不存在）不贡献组级；forId 指向不存在的线路 = 无级联', () => {
        mkPlainStyle('gl', '#cc0000')
        setupSave({ lines: [createLine([], { id: 11, group: 99 })] })
        useConfigStore().config.tagStyleChain = ['gl']
        expect(cascadeEntriesForTag(mkTag(1, { forId: 11 })).map(e => e.key)).toEqual(['gl'])
        expect(resolveTagCascadeOwners(mkTag(2, { forId: 999 })).line).toBeUndefined()
    })
})

describe('标签级链（TextTag.tagStyleChain，2026-12-07）', () => {
    it('标签级链最优先：压过线/组/全局；无 forId 标签同样生效', () => {
        mkPlainStyle('t1', '#aa0000')
        mkPlainStyle('l1', '#bb0000')
        mkPlainStyle('g1', '#cc0000')
        mkPlainStyle('gl', '#dd0000')
        setupSave({
            lines: [createLine([], { id: 11, group: 1, tagStyleChain: ['l1'] })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, tagStyleChain: ['g1'] }]
        })
        useConfigStore().config.tagStyleChain = ['gl']
        const tag = mkTag(1, { forId: 11, tagStyleChain: ['t1'] })
        expect(getTagStyleForTag(tag).id).toBe('chain:t1|l1|g1|gl')
        //无 forId：本标签链 > 全局链
        expect(getTagStyleForTag(mkTag(2, { tagStyleChain: ['t1'] })).id).toBe('chain:t1|gl')
    })

    it('跨级去重：标签级与下级同 key 只保留标签级的一次', () => {
        mkPlainStyle('x', '#aa0000')
        mkPlainStyle('t1', '#bb0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({ lines: [createLine([], { id: 11, tagStyleChain: ['x'] })] })
        useConfigStore().config.tagStyleChain = ['x', 'gl']
        const entries = cascadeEntriesForTag(mkTag(1, { forId: 11, tagStyleChain: ['x', 't1'] }))
        expect(entries.map(e => `${e.key}@${e.level}`)).toEqual(['x@4', 't1@4', 'gl@1'])
    })

    it("标签级 'default' 截断整条级联（回落内置默认）；未注册 id 只截断标签级", () => {
        mkPlainStyle('t1', '#aa0000')
        mkPlainStyle('l1', '#bb0000')
        setupSave({ lines: [createLine([], { id: 11, tagStyleChain: ['l1'] })] })
        useConfigStore().config.tagStyleChain = []
        //标签级链含显式 default：线路级不再拼接 → 内置默认
        expect(cascadeEntriesForTag(mkTag(1, { forId: 11, tagStyleChain: ['default', 't1'] }))).toEqual([])
        expect(getTagStyleForTag(mkTag(1, { forId: 11, tagStyleChain: ['default', 't1'] }))).toBe(defaultTagStyle)
        //default 之前的标签级条目保留，其后（含线路级）全部截断
        expect(cascadeEntriesForTag(mkTag(3, { forId: 11, tagStyleChain: ['t1', 'default'] }))
            .map(e => e.key)).toEqual(['t1'])
        //未注册 id：只截断标签级，线路级不受影响
        expect(cascadeEntriesForTag(mkTag(2, { forId: 11, tagStyleChain: ['nope', 't1'] }))
            .map(e => e.key)).toEqual(['l1'])
    })

    it('标签级 defer 顺延给下级（支线跟随主线不影响标签级链）', async () => {
        const sbDefer = await createSandboxStyle('sb-tag-defer', { onDrawTags: () => [[{ op: 'defer' }]] })
        const sbLine = await createSandboxStyle('sb-tag-line', { onDrawTags: () => [customIntr(0, 0)] })
        setupSave({
            lines: [
                createLine([], { id: 11, tagStyleChain: [sbLine.id] }),
                createLine([], { id: 12, parent: 11 })
            ]
        })
        useConfigStore().config.tagStyleChain = []
        //forId 指向支线：线级归属换为族主线（支线的链不生效），标签级链仍生效
        const tag = mkTag(1, { forId: 12, text: '线路标签', tagStyleChain: [sbDefer.id] })
        expect(hasCustomMark(drawTagSync(tag, getTagStyleForTag(tag)).instructions)).toBe(false)
        await flush()
        //标签级 defer → 沿级联下传给主线链，主线链内容接棒
        expect(hasCustomMark(drawTagSync(tag, getTagStyleForTag(tag)).instructions)).toBe(true)
    })

    it('memo：标签级链换引用/变长度即重算', () => {
        mkPlainStyle('t1', '#aa0000')
        mkPlainStyle('t2', '#bb0000')
        setupSave({ lines: [createLine([], { id: 11 })] })
        useConfigStore().config.tagStyleChain = []
        const tag = mkTag(1, { forId: 11, tagStyleChain: ['t1'] })
        const first = getTagStyleEntriesForTag(tag)
        expect(getTagStyleEntriesForTag(tag)).toBe(first)
        //换引用 → 重算
        tag.tagStyleChain = ['t2']
        expect(getTagStyleEntriesForTag(tag)).not.toBe(first)
        expect(getTagStyleEntriesForTag(tag).map(e => e.key)).toEqual(['t2'])
        //同引用变长度 → 重算（与线/组级同一失效约定）
        const arr = ['t1']
        tag.tagStyleChain = arr
        const before = getTagStyleEntriesForTag(tag)
        arr.push('t2')
        expect(getTagStyleEntriesForTag(tag)).not.toBe(before)
        expect(getTagStyleEntriesForTag(tag).map(e => e.key)).toEqual(['t1', 't2'])
    })

    it('导出沙箱样式并集含标签级链', async () => {
        const sbTag = await createSandboxStyle('sb-tag-only', {})
        setupSave({ lines: [] })
        useConfigStore().config.tagStyleChain = []
        useSaveStore().save!.textTags = [mkTag(1, { tagStyleChain: [sbTag.id] })]
        expect(getSandboxedTagStylesInChain().map(s => s.id)).toEqual([sbTag.id])
    })
})

describe('标签级联：沙箱样式 defer 沿级联下传', () => {
    it('线路级 defer → 组级接棒；none 截断整条级联', async () => {
        const sbDefer = await createSandboxStyle('sb-defer', { onDrawTags: () => [[{ op: 'defer' }]] })
        const sbGroup = await createSandboxStyle('sb-group', { onDrawTags: () => [customIntr(0, 0)] })
        const sbNone = await createSandboxStyle('sb-none', { onDrawTags: () => [[{ op: 'none' }]] })
        setupSave({
            lines: [createLine([], { id: 11, group: 1 })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common }]
        })
        useConfigStore().config.tagStyleChain = []
        const tag = mkTag(1, { forId: 11, text: '线路标签' })
        lineOf(11).tagStyleChain = [sbDefer.id]
        useSaveStore().save!.lineGroups![0].tagStyleChain = [sbGroup.id]
        clearTagCascadeMemo()
        //第一帧：两级沙箱均未命中，同步兜底不画；积累录制请求后等待到达
        expect(hasCustomMark(drawTagSync(tag, getTagStyleForTag(tag)).instructions)).toBe(false)
        await flush()
        //录制到达后：线路级为 defer → 沿级联下传给组级，组级内容接棒
        expect(hasCustomMark(drawTagSync(tag, getTagStyleForTag(tag)).instructions)).toBe(true)
        //线路级改为 none：显式画空并截断（组级不再接棒）
        lineOf(11).tagStyleChain = [sbNone.id]
        clearTagCascadeMemo()
        drawTagSync(tag, getTagStyleForTag(tag))
        await flush()
        const noneDraw = drawTagSync(tag, getTagStyleForTag(tag))
        expect(noneDraw.ret).toBe('none')
        expect(hasCustomMark(noneDraw.instructions)).toBe(false)
    })

    it('导出沙箱样式并集：全局 ∪ 线/组/默认分组链（注册表过滤去重）', async () => {
        const sbGlobal = await createSandboxStyle('sb-global', {})
        const sbLine = await createSandboxStyle('sb-line', {})
        const sbGroup = await createSandboxStyle('sb-group', {})
        const sbDefault = await createSandboxStyle('sb-default', {})
        setupSave({
            lines: [createLine([], { id: 11, group: 1, tagStyleChain: [sbLine.id, 'nope'] })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, tagStyleChain: [sbGroup.id] }]
        })
        useConfigStore().config.tagStyleChain = [sbGlobal.id]
        useConfigStore().config.lineGroupDefault = { tagStyleChain: [sbDefault.id] }
        const ids = getSandboxedTagStylesInChain().map(s => s.id).sort()
        expect(ids).toEqual([sbDefault.id, sbGlobal.id, sbGroup.id, sbLine.id].sort())
    })
})

describe('标签级联：memo 与失效', () => {
    it('同输入复用同一决议产物；换引用/改归属后重算；clear 清空', () => {
        mkPlainStyle('l1', '#aa0000')
        mkPlainStyle('l2', '#bb0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({ lines: [createLine([], { id: 11, tagStyleChain: ['l1'] })] })
        useConfigStore().config.tagStyleChain = ['gl']
        const tag = mkTag(1, { forId: 11 })
        const first = getTagStyleEntriesForTag(tag)
        expect(getTagStyleEntriesForTag(tag)).toBe(first)
        //换引用修改线链 → 重算
        lineOf(11).tagStyleChain = ['l2']
        const second = getTagStyleEntriesForTag(tag)
        expect(second).not.toBe(first)
        expect(second.map(e => e.key)).toEqual(['l2', 'gl'])
        //改全局链（换引用）→ 重算
        useConfigStore().config.tagStyleChain = []
        expect(getTagStyleEntriesForTag(tag).map(e => e.key)).toEqual(['l2'])
        //clear 后重算（条目内容相同但产物全新）
        const before = getTagStyleEntriesForTag(tag)
        clearTagCascadeMemo()
        expect(getTagStyleEntriesForTag(tag)).not.toBe(before)
        expect(getTagStyleEntriesForTag(tag).map(e => e.key)).toEqual(['l2'])
    })

    it('标签对象身份隔离：同 id 不同对象互不串台', () => {
        mkPlainStyle('gl', '#cc0000')
        setupSave({ lines: [createLine([], { id: 11 })] })
        useConfigStore().config.tagStyleChain = ['gl']
        const a = getTagStyleEntriesForTag(mkTag(1, { forId: 11 }))
        const b = getTagStyleEntriesForTag(mkTag(1))
        expect(a.map(e => e.key)).toEqual(['gl'])
        expect(b.map(e => e.key)).toEqual(['gl'])
        expect(a).not.toBe(b)
    })
})

describe('标签参数分层（2026-11-29，仿 staStyle 批次 A2）', () => {
    it('预合并逐键覆盖：标签 ?? 线 ?? 组；全缺省短路返回标签原引用', () => {
        setupSave({
            lines: [createLine([], { id: 11, group: 1 })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common }]
        })
        const group = useSaveStore().save!.lineGroups![0]
        const tag = mkTag(1, { forId: 11 })
        //全缺省：返回标签原引用（零开销短路）
        expect(mergeLeveledTagStyleParams(tag)).toBeUndefined()
        //组/线/标签逐键覆盖
        group.tagStyleParams = { a: 1, b: 1 }
        lineOf(11).tagStyleParams = { b: 2, c: 2 }
        tag.tagStyleParams = { c: 3 }
        expect(mergeLeveledTagStyleParams(tag)).toEqual({ a: 1, b: 2, c: 3 })
        //仅标签层：原引用保持
        group.tagStyleParams = undefined
        lineOf(11).tagStyleParams = undefined
        expect(mergeLeveledTagStyleParams(tag)).toBe(tag.tagStyleParams)
    })

    it('决议集成：(标签 ?? 线 ?? 组) ?? 全局 ?? 声明默认；不设链的线路参数仍生效（正交）', () => {
        mkPlainStyle('gl', '#cc0000', { params: [{ name: 'size', defaultValue: 10 }] })
        setupSave({
            lines: [
                //线路 12 不设链、不设组——参数仍应生效（链与参数正交）
                createLine([], { id: 12, tagStyleParams: { size: 20 } }),
                createLine([], { id: 13, group: 1 })
            ],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, tagStyleParams: { size: 15 } }]
        })
        useConfigStore().config.tagStyleParams = { gl: { size: 5 } }
        const decls = getTagStyle('gl').paramDecls!
        const resolveOf = (tag: TextTag) =>
            resolveStyleParams(decls, useConfigStore().config.tagStyleParams['gl'],
                mergeLeveledTagStyleParams(tag))['size']
        //不设链的线路参数覆盖全局
        expect(resolveOf(mkTag(1, { forId: 12 }))).toBe(20)
        //组参数：线路无参数时组级生效
        expect(resolveOf(mkTag(2, { forId: 13 }))).toBe(15)
        //标签覆盖压过线/组/全局
        expect(resolveOf(mkTag(3, { forId: 12, tagStyleParams: { size: 30 } }))).toBe(30)
        //无 forId 标签：全局值
        expect(resolveOf(mkTag(4))).toBe(5)
    })

    it('预合并不做 memo：原地改值当帧可见（参数编辑器的写入模式）', () => {
        setupSave({ lines: [createLine([], { id: 11 })] })
        lineOf(11).tagStyleParams = { size: 10 }
        const tag = mkTag(1, { forId: 11 })
        expect(mergeLeveledTagStyleParams(tag)).toEqual({ size: 10 })
        //原地改值（不换引用）：下次取用即新值
        lineOf(11).tagStyleParams!['size'] = 11
        expect(mergeLeveledTagStyleParams(tag)).toEqual({ size: 11 })
    })

    it('线/组级参数经 collect 预合并进 info.styleParams，实际到达沙箱脚本（2026-12-09 修复）', async () => {
        let received: unknown
        const sb = await createSandboxStyle('sb-leveled', {
            declParams: [{ name: 'size', type: 'number', default: 10 }],
            onDrawTags: (_infos, paramsList) => {
                received = paramsList?.[0]
                return [customIntr(0, 0)]
            }
        })
        setupSave({
            lines: [createLine([], { id: 11, group: 1, tagStyleParams: { size: 20 } })],
            lineGroups: [{ id: 1, name: 'g1', lineType: LineType.common, tagStyleParams: { size: 15 } }]
        })
        useConfigStore().config.tagStyleChain = [sb.id]
        const tag = mkTag(1, { forId: 11, text: '线路标签' })
        //collect 预合并：组 15 ← 线 20（标签未设）
        expect(collectTagInfo(tag, false).styleParams).toEqual({ size: 20 })
        drawTagSync(tag, getTagStyleForTag(tag))
        await flush()
        //修复前脚本只收到标签级（空）→ 声明默认 10；修复后线级 20 实际到达
        expect(received).toEqual({ size: 20 })
        //标签级覆盖最高优先
        tag.tagStyleParams = { size: 30 }
        drawTagSync(tag, getTagStyleForTag(tag))
        await flush()
        expect(received).toEqual({ size: 30 })
        //探针新鲜度随线级参数变化（撤掉标签级覆盖，线级值才可见）：
        //换线参数 → 判定中；重录到达 → 恢复认领且新值到达脚本
        tag.tagStyleParams = undefined
        drawTagSync(tag, getTagStyleForTag(tag))
        await flush()
        expect(received).toEqual({ size: 20 })
        expect(tagStyleClaimNotesForTag(tag)[sb.id]?.claim).toBe('claiming')
        lineOf(11).tagStyleParams = { size: 25 }
        expect(tagStyleClaimNotesForTag(tag)[sb.id]?.claim).toBe('pending')
        drawTagSync(tag, getTagStyleForTag(tag))
        await flush()
        expect(tagStyleClaimNotesForTag(tag)[sb.id]?.claim).toBe('claiming')
        expect(received).toEqual({ size: 25 })
    })

    it('fallback 决议：下层单元值 ?? 全局 ?? 声明默认（tagStyleParamFallbacksOf）', () => {
        mkPlainStyle('x', '#aa0000', { params: [{ name: 'size', defaultValue: 10 }] })
        useConfigStore().config.tagStyleParams = { x: { size: 5 } }
        const rows = tagStyleLeveledParamDecls([['x']])
        expect(rows.map(r => r.styleId)).toEqual(['x'])
        //有下层值：下层压全局
        expect(tagStyleParamFallbacksOf(rows, { size: 15 })).toEqual({ size: 15 })
        //无下层值：全局
        expect(tagStyleParamFallbacksOf(rows, undefined)).toEqual({ size: 5 })
        //全局无值：声明默认
        useConfigStore().config.tagStyleParams = {}
        expect(tagStyleParamFallbacksOf(rows, undefined)).toEqual({ size: 10 })
    })

    it('声明并集：default 截断级联（更低层不参与）、未注册 id 只截断本层，同名合并链序优先', () => {
        mkPlainStyle('a', '#aa0000', { params: [{ name: 'size', defaultValue: 1 }, { name: 'onlyA', defaultValue: 1 }] })
        mkPlainStyle('b', '#bb0000', { params: [{ name: 'sizeB', defaultValue: 2 }] })
        mkPlainStyle('c', '#cc0000', { params: [{ name: 'onlyC', defaultValue: 3 }] })
        //第二层 'default' 截断级联：c（default 之后）与第三层均不入并集；'size' 同名合并链序优先（a 先）
        const rows = tagStyleLeveledParamDecls([['a'], ['b', 'default', 'c'], ['c']])
        expect(rows.map(r => `${r.styleId}:${r.decl.name}`)).toEqual(['a:size', 'a:onlyA', 'b:sizeB'])
        //未注册 id 只截断本层，下一层照常参与
        const rows2 = tagStyleLeveledParamDecls([['missing', 'a'], ['c']])
        expect(rows2.map(r => r.decl.name)).toEqual(['onlyC'])
    })
})

describe('标签级联预览（describeTagStyleCascade）', () => {
    it('线路目标：本线路 → 所属线路组 → 全局；支线附跟随主线提示', () => {
        mkPlainStyle('l1', '#aa0000')
        setupSave({
            lines: [
                createLine([], { id: 11, name: '1号线', group: 1, tagStyleChain: ['l1'] }),
                createLine([], { id: 12, parent: 11, name: '1-1支线' })
            ],
            lineGroups: [{ id: 1, name: '市区组', lineType: LineType.common }]
        })
        useConfigStore().config.tagStyleChain = []
        const main = describeTagStyleCascade({ kind: 'line', line: lineOf(11) })
        expect(main.levels.map(l => l.level)).toEqual(['line', 'group', 'global'])
        expect(main.levels[0].set).toBe(true)
        expect(main.levels[0].items[0]).toMatchObject({ key: 'l1', name: 'l1', loaded: true })
        expect(main.levels[1].ownerName).toBe('市区组')
        expect(main.levels[2].set).toBe(false)
        const branch = describeTagStyleCascade({ kind: 'line', line: lineOf(12) })
        expect(branch.levels[0].note).toContain('支线')
        expect(branch.levels[0].note).toContain('1号线')
    })

    it('标签目标：本标签 → 所属线路 → 所属线路组 → 全局；支线标签附跟随主线提示', () => {
        mkPlainStyle('t1', '#aa0000')
        setupSave({
            lines: [
                createLine([], { id: 11, name: '1号线', group: 1 }),
                createLine([], { id: 12, parent: 11, name: '1-1支线' })
            ],
            lineGroups: [{ id: 1, name: '市区组', lineType: LineType.common }]
        })
        useConfigStore().config.tagStyleChain = []
        const tag = mkTag(1, { forId: 12, tagStyleChain: ['t1'] })
        const preview = describeTagStyleCascade({ kind: 'tag', tag })
        expect(preview.levels.map(l => l.level)).toEqual(['tag', 'line', 'group', 'global'])
        expect(preview.levels[0].set).toBe(true)
        expect(preview.levels[0].items[0]).toMatchObject({ key: 't1', loaded: true })
        expect(preview.levels[1].ownerName).toBe('1号线')
        expect(preview.levels[1].note).toContain('支线')
        expect(preview.levels[2].ownerName).toBe('市区组')
        //无 forId：本标签 → 全局
        const plain = describeTagStyleCascade({ kind: 'tag', tag: mkTag(2) })
        expect(plain.levels.map(l => l.level)).toEqual(['tag', 'global'])
    })

    it('组目标：本线路组 → 全局；未加载 id 标注未加载名', () => {
        setupSave({
            lines: [],
            lineGroups: [{ id: 1, name: '市区组', lineType: LineType.common, tagStyleChain: ['res:42'] }]
        })
        const preview = describeTagStyleCascade({ kind: 'group', group: useSaveStore().save!.lineGroups![0] })
        expect(preview.levels.map(l => l.level)).toEqual(['group', 'global'])
        expect(preview.levels[0].items[0]).toMatchObject({ key: 'res:42', name: '样式#42', loaded: false })
    })

    it("显式 'default' 截断标注：截断层 cutsBelow、其后各级 cutOff、default 之后的条目 ignored", () => {
        mkPlainStyle('t1', '#aa0000')
        mkPlainStyle('gl', '#cc0000')
        setupSave({ lines: [createLine([], { id: 11, tagStyleChain: ['t1', 'default', 'res:9'] })] })
        useConfigStore().config.tagStyleChain = ['gl']
        const preview = describeTagStyleCascade({ kind: 'line', line: lineOf(11) })
        const [line, group, global] = preview.levels
        expect(line.cutsBelow).toBe(true)
        expect(line.cutOff).toBeUndefined()
        //default 之后的条目解析时忽略
        expect(line.items.map(i => [i.key, !!i.ignored])).toEqual([
            ['t1', false], ['default', false], ['res:9', true]
        ])
        expect(group.cutOff).toBe(true)
        expect(global.cutOff).toBe(true)
        //无截断时各级不带标注
        lineOf(11).tagStyleChain = ['t1']
        const plain = describeTagStyleCascade({ kind: 'line', line: lineOf(11) })
        expect(plain.levels.every(l => !l.cutsBelow && !l.cutOff)).toBe(true)
    })
})
