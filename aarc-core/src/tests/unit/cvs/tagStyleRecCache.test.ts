// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { LineType, TextTag } from 'aarc-core/models/save'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useTextTagCvsWorker } from 'aarc-core/models/cvs/workers/textTagCvsWorker'
import { registerTagStyle, unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { getActiveTagStyle } from 'aarc-core/models/cvs/tagStyle/chain'
import { clearTagRecCache } from 'aarc-core/models/cvs/tagStyle/recCache'
import { TagInfo, TagStyle } from 'aarc-core/models/cvs/tagStyle/types'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createEmptySave, createLine } from '../../helpers/saveFactory'

/**
 * tagStyle 批次 B（2026-10-29，docs/diy-tag-style/README.md §6 批次 B）：
 * per-tag 签名 + 录制缓存的行为测试。用进程内同步假样式（drawTag 计数探针）
 * 经 worker 渲染，断言：签名命中复用录制（drawTag 只调一次）；tag 外观字段 /
 * config 键 / forLine 线路颜色与名称 / iconId / 样式身份（id、recVersion）
 * 变化触发重录；active 标签当帧 default 兜底不进缓存；'none'/'default'/空录制/
 * 抛错的委托语义与缓存；切回 default 恢复直画。
 *
 * default 直画路径的像素级行为由 tagStyleRender.test.ts 锁定（批次 A），
 * 本文件只测缓存/签名语义。
 */

type LogEntry = { kind: 'prop', name: string, value: unknown } | { kind: 'call', name: string, args: unknown[] }

/** 与 tagStyleRender.test.ts 相同的确定性测量录制 ctx（回放含 save/restore 包裹） */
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

function mkTag(id: number, x: number, y: number, overrides?: Partial<TextTag>): TextTag {
    return { id, pos: [x, y], ...overrides }
}

/** 计数探针样式：drawTag 记录调用次数与收到的 info，画一个 fillText 标识 */
function makeProbeStyle(id: string, draw?: (info: TagInfo) => void){
    const calls: TagInfo[] = []
    const style: TagStyle = {
        id,
        displayName: id,
        drawTag(info, ctx){
            calls.push(info)
            draw?.(info)
            ctx.fillStyle = '#abcdef'
            ctx.fillText(`probe:${info.tag.text ?? ''}`, info.tag.pos[0], info.tag.pos[1])
        }
    }
    return { style, calls }
}

const registeredIds: string[] = []
function registerProbe(id: string, draw?: (info: TagInfo) => void){
    const probe = makeProbeStyle(id, draw)
    registerTagStyle(probe.style)
    registeredIds.push(id)
    return probe
}

/** 激活样式（批次 C 起：样式链为 config.tagStyleChain） */
function activate(...ids: string[]){
    useConfigStore().config.tagStyleChain = ids
}

beforeEach(() => {
    ensureDomStub()
    resetIdCounter()
    createTestPinia()
    clearTagRecCache()
})
afterEach(() => {
    useConfigStore().config.tagStyleChain = []
    for(const id of registeredIds.splice(0))
        unregisterTagStyle(id)
    clearTagRecCache()
})

describe('tagStyle 批次 B - 签名缓存命中与失效', () => {
    it('未设置激活样式时 getActiveTagStyle 为 default（直画，不进缓存路径）', () => {
        expect(getActiveTagStyle().id).toBe('default')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '直画' })] })
        const { log, ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        expect(fillTextSeq(log)).toEqual(['直画'])
    })
    it('签名不变时缓存命中：drawTag 只调一次，两次渲染回放一致', () => {
        const probe = registerProbe('p1')
        activate('p1')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 100, 100, { text: '缓存' })] })
        const tag = useSaveStore().save!.textTags![0]
        const r1 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r1.ctx, tag)
        const r2 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r2.ctx, tag)
        expect(probe.calls.length).toBe(1)
        expect(fillTextSeq(r1.log)).toEqual(['probe:缓存'])
        expect(fillTextSeq(r2.log)).toEqual(['probe:缓存'])
        expect(r2.log).toEqual(r1.log)
    })
    it('tag 外观字段（文本/位置/透明度）变化触发重录', () => {
        const probe = registerProbe('p2')
        activate('p2')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '甲' })] })
        const tag = useSaveStore().save!.textTags![0]
        const { ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(1)
        tag.text = '乙'
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(2)
        tag.pos = [50, 50]
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(3)
        tag.opacity = 0.5
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(4)
    })
    it('config 键变化触发重录', () => {
        const probe = registerProbe('p3')
        activate('p3')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '配置' })] })
        const tag = useSaveStore().save!.textTags![0]
        const { ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(1)
        useConfigStore().config.textTagFontSizeBase = 60
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(2)
    })
    it('forId 线路：颜色/线名/tagTextColor 变化触发重录', () => {
        const probe = registerProbe('p4')
        activate('p4')
        const line = createLine([], { color: '#ff0000', name: '线路甲' })
        useSaveStore().save = createEmptySave({ lines: [line], textTags: [mkTag(1, 0, 0, { forId: line.id })] })
        const tag = useSaveStore().save!.textTags![0]
        const { ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(1)
        expect(probe.calls[0].forLine?.lineId).toBe(line.id)
        expect(probe.calls[0].forLine?.color).toBe('#ff0000')
        line.color = '#00ff00'
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(2)
        line.name = '线路乙'
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(3)
        line.tagTextColor = '#0000ff'
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(4)
    })
    it('iconId 变化触发重录', () => {
        const probe = registerProbe('p5')
        activate('p5')
        useSaveStore().save = createEmptySave({
            textTags: [mkTag(1, 0, 0, { text: '图标', icon: 5 })],
            textTagIcons: [{ id: 5, url: '/a.svg' }, { id: 6, url: '/b.svg' }]
        })
        const tag = useSaveStore().save!.textTags![0]
        const { ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(1)
        expect(probe.calls[0].icon?.iconId).toBe(5)
        expect(probe.calls[0].icon?.ready).toBe(false) //node 环境图片不加载
        tag.icon = 6
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(2)
    })
    it('样式身份变化触发重录：切换样式 / recVersion 递增', () => {
        const probeA = registerProbe('pa')
        const probeB = registerProbe('pb')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '身份' })] })
        const tag = useSaveStore().save!.textTags![0]
        const { ctx } = createCtxRecorder()
        activate('pa')
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probeA.calls.length).toBe(1)
        activate('pb')
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probeB.calls.length).toBe(1)
        //recVersion 并入签名（沙箱样式录制到达 bump 的同机制）
        ;(probeB.style as { recVersion?: number }).recVersion = 1
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probeB.calls.length).toBe(2)
        //切回 pa：缓存已被 pb 覆盖，重录
        activate('pa')
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probeA.calls.length).toBe(2)
    })
    it('切回 default（置空激活 id / 注销激活样式）恢复直画', () => {
        const probe = registerProbe('p6')
        activate('p6')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '回来' })] })
        const tag = useSaveStore().save!.textTags![0]
        const r1 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r1.ctx, tag)
        expect(fillTextSeq(r1.log)).toEqual(['probe:回来'])
        activate()
        const r2 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r2.ctx, tag)
        expect(fillTextSeq(r2.log)).toEqual(['回来'])
        expect(probe.calls.length).toBe(1)
        //注销激活样式 → 回退 default
        activate('p6')
        unregisterTagStyle('p6')
        registeredIds.length = 0
        const r3 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r3.ctx, tag)
        expect(fillTextSeq(r3.log)).toEqual(['回来'])
    })
})

describe('tagStyle 批次 B - active 与委托语义', () => {
    it('active 标签：当帧 default 兜底（含装饰），不调用样式、不进缓存', () => {
        const probe = registerProbe('p7')
        activate('p7')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 100, 100, { text: '激活' })] })
        const tag = useSaveStore().save!.textTags![0]
        const { log, ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag, true)
        expect(probe.calls.length).toBe(0)
        expect(fillTextSeq(log)).toEqual(['激活'])
        //active 装饰（黑框 + 锚点十字）由 default 画出
        expect(log.some(e => e.kind === 'prop' && e.name === 'lineWidth' && e.value === 7)).toBe(true)
        //随后非 active 渲染仍走样式（active 没污染缓存）
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(1)
    })
    it("return 'none'：显式隐藏（什么都不画）并缓存", () => {
        const probe = registerProbe('p8', () => {})
        probe.style.drawTag = () => 'none'
        activate('p8')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '隐藏' })] })
        const tag = useSaveStore().save!.textTags![0]
        const r1 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r1.ctx, tag)
        expect(r1.log.filter(e => e.kind === 'call')).toEqual([])
        const r2 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r2.ctx, tag)
        expect(r2.log.filter(e => e.kind === 'call')).toEqual([])
        expect(probe.calls.length).toBe(0) //drawTag 被整体替换，不计数
    })
    it("return 'default' / 空录制：委托 default 补画并缓存（样式不再重复调用）", () => {
        const probe = registerProbe('p9')
        probe.style.drawTag = () => 'default'
        activate('p9')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '委托' })] })
        const tag = useSaveStore().save!.textTags![0]
        const r1 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r1.ctx, tag)
        expect(fillTextSeq(r1.log)).toEqual(['委托'])
        const r2 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r2.ctx, tag)
        expect(fillTextSeq(r2.log)).toEqual(['委托'])
        //空录制等价委托
        const probe2 = registerProbe('p10')
        probe2.style.drawTag = () => {}
        activate('p10')
        const r3 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r3.ctx, tag)
        expect(fillTextSeq(r3.log)).toEqual(['委托'])
        expect(probe2.calls.length).toBe(0)
    })
    it('样式抛错：当帧 default 兜底并缓存 defer（不再重复抛错）', () => {
        const probe = registerProbe('p11')
        let calls = 0
        probe.style.drawTag = () => { calls++; throw new Error('boom') }
        activate('p11')
        useSaveStore().save = createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '兜底' })] })
        const tag = useSaveStore().save!.textTags![0]
        const r1 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r1.ctx, tag)
        expect(fillTextSeq(r1.log)).toEqual(['兜底'])
        const r2 = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(r2.ctx, tag)
        expect(fillTextSeq(r2.log)).toEqual(['兜底'])
        expect(calls).toBe(1)
    })
    it('地形线路标签同样走缓存（线型分支进签名）', () => {
        const probe = registerProbe('p12')
        activate('p12')
        const line = createLine([], { color: '#ff0000', type: LineType.terrain })
        useSaveStore().save = createEmptySave({ lines: [line], textTags: [mkTag(1, 0, 0, { forId: line.id, text: '地形' })] })
        const tag = useSaveStore().save!.textTags![0]
        const { ctx } = createCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(1)
        expect(probe.calls[0].forLine?.lineType).toBe(LineType.terrain)
        line.type = LineType.common
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(probe.calls.length).toBe(2)
    })
})
