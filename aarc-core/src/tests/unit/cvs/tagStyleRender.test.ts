// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { LineType, TextTag } from 'aarc-core/models/save'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useTextTagRectStore } from 'aarc-core/models/stores/saveDerived/textTagRectStore'
import { useRenderOptionsStore } from 'aarc-core/models/stores/renderOptionsStore'
import { useColorProcStore } from 'aarc-core/models/stores/utils/colorProcStore'
import { useTextTagCvsWorker } from 'aarc-core/models/cvs/workers/textTagCvsWorker'
import { clearTagRecCache } from 'aarc-core/models/cvs/tagStyle/recCache'
import { getTagStyle, listTagStyles, registerTagStyle, unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { getActiveTagStyle } from 'aarc-core/models/cvs/tagStyle/chain'
import { defaultTagStyle } from 'aarc-core/models/cvs/tagStyle/defaultTagStyle'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createEmptySave, createLine } from '../../helpers/saveFactory'

/**
 * 文字标签绘制路径特征测试（docs/diy-tag-style/README.md §6 批次 A 的护栏，
 * 对标 staStyle 拆分时的 staStyleRender.test.ts，见 fb9798d0）：
 * 断言 worker → TagStyle → CvsContext 的调用序列与参数，锁定拆分前的行为——
 * 普通标签（配置/覆盖/carpet 白边/opacity/angle/icon 未加载）、forId 线路标签
 * （common 底色块+padding 描边/淡化白字/terrain 无底块/dropCap）、active 装饰、
 * 两趟渲染协议（sunken 过滤 + zIndex 组内排序）与 rect 登记（textTagRectStore）。
 *
 * 已知覆盖缺口：icon 已加载的绘制与布局（iconStore 的 data Map 未暴露，
 * node 环境也无法经 Image 加载），属拆分前的既有盲区，移植为逐行复制故风险可控。
 */

type LogEntry =
    | { kind: 'prop', name: string, value: unknown }
    | { kind: 'call', name: string, args: unknown[] }

/** 确定性文本测量：宽 = 字数 × 10，上/下升部固定（基线修正 fix = 3） */
function createTagCtxRecorder(){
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
        scaleAround(...args: number[]){ log.push({ kind: 'call', name: 'scaleAround', args }) },
        measureText(text: string){
            return { width: text.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }
        },
        //非 svgcanvas（无 getSerializedSvg）：基线修正分支生效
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
const P = (name: string, value: unknown): LogEntry => ({ kind: 'prop', name, value })
const C = (name: string, ...args: unknown[]): LogEntry => ({ kind: 'call', name, args })
const fillTextSeq = (log: LogEntry[]) =>
    log.filter(e => e.kind === 'call' && e.name === 'fillText').map(e => (e as { args: unknown[] }).args[0] as string)

function mkTag(id: number, x: number, y: number, overrides?: Partial<TextTag>): TextTag {
    return { id, pos: [x, y], ...overrides }
}

function setup(save: ReturnType<typeof createEmptySave>){
    useSaveStore().save = save
}

/** 收集 textTagRectStore 全部登记（渲染副作用契约：命中测试/框选依赖） */
function registeredRects(){
    const res: { id: number, anchor: number[], seq: number }[] = []
    useTextTagRectStore().enumerateTextTagRects((id, v) => {
        res.push({ id, anchor: [...v.anchor], seq: v.seq })
    })
    return res
}

/** 读取单个标签登记的命中四边形（hitQuad 断言用） */
function registeredQuad(id: number){
    let quad: number[][] | undefined
    useTextTagRectStore().enumerateTextTagRects((i, v) => {
        if(i === id) quad = v.quad.map(p => [...p])
    })
    return quad
}

beforeEach(() => {
    ensureDomStub()
    resetIdCounter()
    createTestPinia()
    clearTagRecCache()
})

describe('tagStyle 批次 A - 注册表（批次 A 恒为 default）', () => {
    it('getActiveTagStyle 恒为内置 default；未知 id 回退 default', () => {
        expect(getActiveTagStyle().id).toBe('default')
        expect(getTagStyle('not-exists').id).toBe('default')
        expect(listTagStyles().map(s => s.id)).toEqual(['default'])
    })
    it('注册/注销自定义样式；拒绝与 default 相同的 id', () => {
        registerTagStyle({ id: 'x', displayName: 'X', drawTag(){} })
        expect(getTagStyle('x').displayName).toBe('X')
        registerTagStyle({ id: 'default', displayName: '伪默认', drawTag(){} })
        expect(getTagStyle('default')).toBe(defaultTagStyle)
        unregisterTagStyle('x')
        expect(getTagStyle('x').id).toBe('default')
        unregisterTagStyle('default') //default 不可注销
        expect(getTagStyle('default')).toBe(defaultTagStyle)
    })
})

describe('tagStyle 批次 A - 普通标签（renderPlain 移植）', () => {
    it('主/副文本按 config 默认字体与颜色绘制；rect 登记（锚点 = pos）', () => {
        setup(createEmptySave({ textTags: [mkTag(1, 100, 100, { text: '你好', textS: 'Hello' })] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        //主文本：30 字号（textTagFontSizeBase × 1）、#333；副文本：16 字号、#999
        expect(log).toContainEqual(P('font', expect.objectContaining({ fontSize: 30, rowHeight: 34 })))
        expect(log).toContainEqual(P('fillStyle', '#333333'))
        expect(log).toContainEqual(P('font', expect.objectContaining({ fontSize: 16, rowHeight: 18 })))
        expect(log).toContainEqual(P('fillStyle', '#999999'))
        expect(fillTextSeq(log)).toEqual(['你好', 'Hello'])
        expect(registeredRects()).toEqual([{ id: 1, anchor: [100, 100], seq: expect.any(Number) }])
    })
    it('textOp/textSOp 覆盖：颜色与字号倍率优先于 config', () => {
        setup(createEmptySave({ textTags: [mkTag(1, 0, 0, {
            text: '主', textS: '副',
            textOp: { size: 2, color: '#123456' },
            textSOp: { size: 0.5, color: '#654321' }
        })] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        expect(log).toContainEqual(P('font', expect.objectContaining({ fontSize: 60 })))   //30×2
        expect(log).toContainEqual(P('font', expect.objectContaining({ fontSize: 8 })))    //16×0.5
        expect(log).toContainEqual(P('fillStyle', '#123456'))
        expect(log).toContainEqual(P('fillStyle', '#654321'))
        expect(log).not.toContainEqual(P('fillStyle', '#333333'))
    })
    it('carpet 白边：strokeText 先于 fillText，bgColor + 宽度 fontSizeBase×倍率/4', () => {
        setup(createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '白边' })] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        const strokeIdx = log.findIndex(e => e.kind === 'call' && e.name === 'strokeText')
        const fillIdx = log.findIndex(e => e.kind === 'call' && e.name === 'fillText')
        expect(strokeIdx).toBeGreaterThanOrEqual(0)
        expect(fillIdx).toBeGreaterThan(strokeIdx)
        expect(log).toContainEqual(P('strokeStyle', '#ffffff')) //config.bgColor
        expect(log).toContainEqual(P('lineWidth', 7.5))         //30×1/4×carpetWidth(1)
    })
    it('carpet 关闭（t.carpet=false）时不画白边', () => {
        setup(createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '无白边', carpet: false })] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        expect(log.some(e => e.kind === 'call' && e.name === 'strokeText')).toBe(false)
    })
    it('opacity：绘制期间 globalAlpha 设为标签透明度，结束后还原', () => {
        setup(createEmptySave({ textTags: [mkTag(1, 0, 0, { text: '半透明', opacity: 0.5 })] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        const alphaEntries = log.filter(e => e.kind === 'prop' && e.name === 'globalAlpha')
        expect(alphaEntries[0]).toEqual(P('globalAlpha', 0.5))
        expect(alphaEntries[alphaEntries.length - 1]).toEqual(P('globalAlpha', 1))
    })
    it('angle：文字整体绕 pos 旋转（save → rotateAround → 绘制 → restore）', () => {
        setup(createEmptySave({ textTags: [mkTag(1, 100, 200, { text: '旋转', angle: 0.5 })] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        const saveIdx = log.findIndex(e => e.kind === 'call' && e.name === 'save')
        const rotIdx = log.findIndex(e => e.kind === 'call' && e.name === 'rotateAround')
        const fillIdx = log.findIndex(e => e.kind === 'call' && e.name === 'fillText')
        const restoreIdx = log.findIndex(e => e.kind === 'call' && e.name === 'restore')
        expect(rotIdx).toBeGreaterThan(saveIdx)
        expect(fillIdx).toBeGreaterThan(rotIdx)
        expect(restoreIdx).toBeGreaterThan(fillIdx)
        expect(log).toContainEqual(C('rotateAround', 100, 200, 0.5))
    })
    it('icon 声明但未加载：不画 icon，文本照常（未就绪跳过语义）', () => {
        setup(createEmptySave({
            textTags: [mkTag(1, 0, 0, { text: '带图标', icon: 5 })],
            textTagIcons: [{ id: 5, url: '/icons/a/train.svg', width: 40 }]
        }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        expect(log.some(e => e.kind === 'call' && e.name === 'drawImage')).toBe(false)
        expect(fillTextSeq(log)).toEqual(['带图标'])
    })
    it('纯 icon 标签在 icon 未加载时画"空文本标签"兜底文本', () => {
        setup(createEmptySave({
            textTags: [mkTag(1, 0, 0, { icon: 5 })],
            textTagIcons: [{ id: 5, url: '/icons/a/train.svg' }]
        }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, useSaveStore().save!.textTags![0])
        expect(fillTextSeq(log)).toEqual(['空文本标签', 'Empty TextTag']) //主/副兜底文本
    })
})

describe('tagStyle 批次 A - forId 线路标签', () => {
    it('common 线路：底色块（fill）+ padding 描边（stroke）先于文字；颜色取线路色', () => {
        const line = createLine([], { color: '#ff0000' })
        const tag = mkTag(1, 100, 100, { forId: line.id, text: '测试主线', textS: 'Sub' })
        setup(createEmptySave({ lines: [line], textTags: [tag] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        //底色块与 padding 描边用线路色（lineWidth(14) × padding(1) = 14）
        expect(log).toContainEqual(P('fillStyle', '#ff0000'))
        expect(log).toContainEqual(P('strokeStyle', '#ff0000'))
        expect(log).toContainEqual(P('lineWidth', 14))
        expect(log).toContainEqual(P('lineJoin', 'round'))
        const fillIdx = log.findIndex(e => e.kind === 'call' && e.name === 'fill')
        const strokeIdx = log.findIndex(e => e.kind === 'call' && e.name === 'stroke')
        const textIdx = log.findIndex(e => e.kind === 'call' && e.name === 'fillText')
        expect(fillIdx).toBeGreaterThanOrEqual(0)
        expect(strokeIdx).toBeGreaterThan(fillIdx)
        expect(textIdx).toBeGreaterThan(strokeIdx)
        expect(fillTextSeq(log)).toEqual(['测试主线', 'Sub'])
        //文字颜色：无 tagTextColor 时取线路色的反色二值
        const inv = useColorProcStore().colorProcInvBinary.convert('#ff0000')
        expect(log).toContainEqual(P('fillStyle', inv))
        //rect 登记 = 底色块外扩 padding/2
        expect(registeredRects()).toEqual([{ id: 1, anchor: [100, 100], seq: expect.any(Number) }])
    })
    it('common 线路：line.tagTextColor 优先于反色二值', () => {
        const line = createLine([], { color: '#ff0000', tagTextColor: '#00ff00' })
        const tag = mkTag(1, 0, 0, { forId: line.id, text: '线路' })
        setup(createEmptySave({ lines: [line], textTags: [tag] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(log).toContainEqual(P('fillStyle', '#00ff00'))
    })
    it('common 线路：淡化（强调）时底色为淡化色、文字强制白色', () => {
        const lineA = createLine([], { color: '#ff0000' })
        const lineB = createLine([], { color: '#00ff00' }) //被强调的线路（spread 颜色不同，A 不牵连）
        const tag = mkTag(1, 0, 0, { forId: lineA.id, text: '线路' })
        setup(createEmptySave({ lines: [lineA, lineB], textTags: [tag] }))
        const ro = useRenderOptionsStore()
        ro.accentuationEnabled = true
        ro.accentuationLineIds = [lineB.id] //accentuationConfig.enabledPreview 缺省 true
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        const gray = useColorProcStore().colorProcDownplay.convert('#ff0000')
        expect(log).toContainEqual(P('fillStyle', gray))
        expect(log).toContainEqual(P('fillStyle', 'white'))
    })
    it('common 线路：tag 文本缺省时回退线路名', () => {
        const line = createLine([], { color: '#ff0000', name: '线路甲', nameSub: 'Line A' })
        const tag = mkTag(1, 0, 0, { forId: line.id })
        setup(createEmptySave({ lines: [line], textTags: [tag] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(fillTextSeq(log)).toEqual(['线路甲', 'Line A'])
    })
    it('common 线路：dropCap 命中（"1号线"+副文本）时线号大字靠左绘制', () => {
        const line = createLine([], { color: '#ff0000' })
        const tag = mkTag(1, 0, 0, { forId: line.id, text: '1号线', textS: 'Line 1' })
        setup(createEmptySave({ lines: [line], textTags: [tag] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        //config 缺省 textTagForLineDropCap=true + classic 检测："1"匹配
        expect(log).toContainEqual(P('textAlign', 'left')) //dropCap 固定靠左
        //大字字号 = 主 36 + 副 19.2 + 行距差 (40.8-36)+(21.6-19.2)=7.2 → 62.4
        expect(log).toContainEqual(P('font', expect.objectContaining({ fontSize: 62.4 })))
        expect(fillTextSeq(log)).toEqual(['1', '号线', 'Line 1'])
    })
    it('terrain 线路：无底色块（无 fill），文字描边用线路色、填充用 terrain 转换色', () => {
        const line = createLine([], { color: '#ff0000', type: LineType.terrain })
        const tag = mkTag(1, 0, 0, { forId: line.id, text: '地形' })
        setup(createEmptySave({ lines: [line], textTags: [tag] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(log.some(e => e.kind === 'call' && e.name === 'fill')).toBe(false)
        expect(log).toContainEqual(P('strokeStyle', '#ff0000'))   //白边等价物：terrain 描边
        expect(log).toContainEqual(P('lineWidth', 9))             //30×1.2/4
        const terrainText = useColorProcStore().colorProcTerrainTag.convert('#ff0000')
        expect(log).toContainEqual(P('fillStyle', terrainText))
        expect(log.some(e => e.kind === 'call' && e.name === 'strokeText')).toBe(true)
        expect(fillTextSeq(log)).toEqual(['地形'])
    })
    it('forId 指向不存在的线路：不画任何内容、不登记 rect', () => {
        const tag = mkTag(1, 0, 0, { forId: 999, text: '孤儿' })
        setup(createEmptySave({ textTags: [tag] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(log.some(e => e.kind === 'call')).toBe(false)
        expect(registeredRects()).toEqual([])
    })
})

describe('tagStyle 批次 A - active 装饰（strokeRect 参数 → info.active）', () => {
    it('active=true 时追加黑框（quad 描边）与锚点十字（白底黑芯）', () => {
        const tag = mkTag(1, 100, 100, { text: '激活' })
        setup(createEmptySave({ textTags: [tag] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag, true)
        //装饰在正文之后，期间 globalAlpha 强制 1
        const textIdx = log.findIndex(e => e.kind === 'call' && e.name === 'fillText')
        const boxIdx = log.findIndex(e => e.kind === 'prop' && e.name === 'strokeStyle' && e.value === 'black')
        expect(boxIdx).toBeGreaterThan(textIdx)
        expect(log).toContainEqual(P('lineWidth', 1.5))
        //锚点十字：白 7 宽底 + 黑 2 宽芯（drawCross repetitions）
        expect(log).toContainEqual(P('lineCap', 'round'))
        expect(log).toContainEqual(P('lineWidth', 7))
        expect(log).toContainEqual(P('strokeStyle', 'white'))
        expect(log).toContainEqual(P('lineWidth', 2))
    })
    it('active=false（缺省）不画装饰', () => {
        const tag = mkTag(1, 100, 100, { text: '普通' })
        setup(createEmptySave({ textTags: [tag] }))
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag)
        expect(log.some(e => e.kind === 'prop' && e.name === 'lineWidth' && e.value === 7)).toBe(false)
    })
})

describe('tagStyle 批次 A - 两趟渲染协议（worker 保留 sunken 过滤 + zIndex 排序）', () => {
    it('sunken/notSunken 分趟；组内按 zIndex 稳定排序（渲染先后 = rect seq）', () => {
        const t1 = mkTag(1, 0, 0, { text: 'A', zIndex: 2 })
        const t2 = mkTag(2, 0, 0, { text: 'B', sunken: true })
        const t3 = mkTag(3, 0, 0, { text: 'C', zIndex: 1 })
        setup(createEmptySave({ textTags: [t1, t2, t3] }))
        const worker = useTextTagCvsWorker()
        const notSunken = createTagCtxRecorder()
        worker.renderAllTextTags(notSunken.ctx, 'notSunken')
        expect(fillTextSeq(notSunken.log)).toEqual(['C', 'A']) //zIndex 1 先于 2
        const rects = registeredRects()
        expect(rects.find(r => r.id === 3)!.seq).toBeLessThan(rects.find(r => r.id === 1)!.seq)
        expect(rects.some(r => r.id === 2)).toBe(false)
        const sunken = createTagCtxRecorder()
        worker.renderAllTextTags(sunken.ctx, 'sunken')
        expect(fillTextSeq(sunken.log)).toEqual(['B'])
    })
})

describe('tagStyle - active 路径（最近录制 + pos 平移重放，recCache.renderActiveWithStyle）', () => {
    it('active：平移重放最近录制（不重录），rect 按 meta.hitRect 登记，装饰套同一四边形', () => {
        const tag = mkTag(11, 100, 100, { text: '胶囊' })
        setup(createEmptySave({ textTags: [tag] }))
        registerTagStyle({
            id: 'act-replay', displayName: 'A',
            drawTag(info, ctx){
                const [x, y] = info.tag.pos
                ctx.fillRect(x - 20, y - 10, 40, 20)
            },
            meta(){ return { hitRect: { dx: -25, dy: -15, w: 50, h: 30 } } }
        })
        useConfigStore().config.tagStyleChain = ['act-replay']
        // 先非 active 渲染，写入录制（基准 pos = [100,100]）
        const first = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(first.ctx, tag)
        expect(first.log).toContainEqual(C('fillRect', 80, 90, 40, 20))
        // 移动标签后 active 渲染：脚本不得重录（fillRect 仍是旧基准坐标），
        // 由 translateBy 平移 (50,30) 承接位移
        tag.pos = [150, 130]
        const second = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(second.ctx, tag, true)
        expect(second.log).toContainEqual(C('translateBy', 50, 30))
        expect(second.log).toContainEqual(C('fillRect', 80, 90, 40, 20))
        // rect 登记 = meta.hitRect 绕当前 pos（而非 default 公式重测）
        expect(registeredRects().find(r => r.id === 11))
            .toEqual({ id: 11, anchor: [150, 130], seq: expect.any(Number) })
        // 激活装饰：黑框（strokeStyle black）+ 锚点十字（白 7 宽底）
        expect(second.log).toContainEqual(P('strokeStyle', 'black'))
        expect(second.log).toContainEqual(P('lineWidth', 7))
    })
    it('active：拖动中 pos 连续变化时逐帧平移（anchor 跟随当前 pos）', () => {
        const tag = mkTag(12, 0, 0, { text: '拖' })
        setup(createEmptySave({ textTags: [tag] }))
        registerTagStyle({
            id: 'act-drag', displayName: 'B',
            drawTag(info, ctx){ ctx.fillRect(info.tag.pos[0], info.tag.pos[1], 5, 5) },
            meta(){ return { hitRect: { dx: 0, dy: 0, w: 5, h: 5 } } }
        })
        useConfigStore().config.tagStyleChain = ['act-drag']
        useTextTagCvsWorker().renderOneTextTag(createTagCtxRecorder().ctx, tag)
        for(const [x, y] of [[10, 0], [10, 40], [-20, 40]] as [number, number][]){
            tag.pos = [x, y]
            const r = createTagCtxRecorder()
            useTextTagCvsWorker().renderOneTextTag(r.ctx, tag, true)
            expect(r.log).toContainEqual(C('translateBy', x - 0, y - 0))
            expect(registeredRects().find(rr => rr.id === 12)!.anchor).toEqual([x, y])
        }
    })
    it('active：无缓存（从未非 active 渲染）→ default 兜底 + 装饰', () => {
        const tag = mkTag(13, 100, 100, { text: '兜底' })
        setup(createEmptySave({ textTags: [tag] }))
        registerTagStyle({
            id: 'act-fallback', displayName: 'C',
            drawTag(_info, ctx){ ctx.fillRect(0, 0, 1, 1) }
        })
        useConfigStore().config.tagStyleChain = ['act-fallback']
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag, true)
        expect(fillTextSeq(log)).toContain('兜底')   // default 内容
        expect(log).toContainEqual(P('lineWidth', 7)) // 激活装饰
        expect(log.some(e => e.kind === 'call' && e.name === 'fillRect')).toBe(false) // 脚本未执行
    })
    it('active：最近录制为 defer（委托）→ default 兜底 + 装饰', () => {
        const tag = mkTag(14, 100, 100, { text: '委托' })
        setup(createEmptySave({ textTags: [tag] }))
        registerTagStyle({ id: 'act-defer', displayName: 'D', drawTag(){ return 'default' } })
        useConfigStore().config.tagStyleChain = ['act-defer']
        useTextTagCvsWorker().renderOneTextTag(createTagCtxRecorder().ctx, tag) // 录制 defer
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag, true)
        expect(fillTextSeq(log)).toContain('委托')
        expect(log).toContainEqual(P('lineWidth', 7))
    })
    it('active：最近录制为 none（显式隐藏）→ 不画内容，只画锚点十字', () => {
        const tag = mkTag(15, 100, 100, { text: '隐藏' })
        setup(createEmptySave({ textTags: [tag] }))
        registerTagStyle({ id: 'act-none', displayName: 'E', drawTag(){ return 'none' } })
        useConfigStore().config.tagStyleChain = ['act-none']
        useTextTagCvsWorker().renderOneTextTag(createTagCtxRecorder().ctx, tag) // 录制 none
        const { log, ctx } = createTagCtxRecorder()
        useTextTagCvsWorker().renderOneTextTag(ctx, tag, true)
        expect(log.some(e => e.kind === 'call' && (e.name === 'fillText' || e.name === 'fillRect')))
            .toBe(false)
        expect(log).toContainEqual(P('lineWidth', 7)) // 仅锚点十字
    })
})

describe('tagStyle - meta.hitQuad 命中四边形（2026-12-08，docs/diy/record-transform.md §2.4）', () => {
    it('登记：四点 + pos 直传（tag 带 angle 也不再折算），anchor = pos', () => {
        const tag = mkTag(21, 100, 100, { text: '斜', angle: 0.5 })
        setup(createEmptySave({ textTags: [tag] }))
        registerTagStyle({
            id: 'hq-reg', displayName: 'Q1',
            drawTag(info, ctx){ ctx.fillRect(info.tag.pos[0], info.tag.pos[1], 4, 4) },
            meta(){ return { hitQuad: [[-10, -5], [30, -5], [30, 5], [-10, 5]] } }
        })
        useConfigStore().config.tagStyleChain = ['hq-reg']
        useTextTagCvsWorker().renderOneTextTag(createTagCtxRecorder().ctx, tag)
        expect(registeredQuad(21)).toEqual([[90, 95], [130, 95], [130, 105], [90, 105]])
        expect(registeredRects().find(r => r.id === 21)!.anchor).toEqual([100, 100])
    })
    it('优先级：hitQuad 与 hitRect 同给时 hitQuad 生效；结构非法的 hitQuad 落到 hitRect', () => {
        const t1 = mkTag(22, 0, 0, { text: '优' })
        const t2 = mkTag(23, 50, 50, { text: '坏' })
        setup(createEmptySave({ textTags: [t1, t2] }))
        registerTagStyle({
            id: 'hq-pri', displayName: 'Q2',
            drawTag(info, ctx){ ctx.fillRect(info.tag.pos[0], info.tag.pos[1], 4, 4) },
            meta(){ return { hitRect: { dx: 0, dy: 0, w: 5, h: 5 }, hitQuad: [[0, 0], [7, 0], [7, 7], [0, 7]] } }
        })
        registerTagStyle({
            id: 'hq-bad', displayName: 'Q3',
            drawTag(info, ctx){ ctx.fillRect(info.tag.pos[0], info.tag.pos[1], 4, 4) },
            //3 点 + 非有限数：非法，忽略 hitQuad 走 hitRect
            meta(){ return { hitRect: { dx: 0, dy: 0, w: 5, h: 5 }, hitQuad: [[0, 0], [NaN, 0], [0, 5]] as never } }
        })
        useConfigStore().config.tagStyleChain = ['hq-pri']
        useTextTagCvsWorker().renderOneTextTag(createTagCtxRecorder().ctx, t1)
        expect(registeredQuad(22)).toEqual([[0, 0], [7, 0], [7, 7], [0, 7]])
        useConfigStore().config.tagStyleChain = ['hq-bad']
        useTextTagCvsWorker().renderOneTextTag(createTagCtxRecorder().ctx, t2)
        //hitRect 路径：矩形 [50,50]-[55,55] 按 pos/angle(0) 折算为四边形
        expect(registeredQuad(23)).toEqual([[50, 50], [55, 50], [55, 55], [50, 55]])
    })
    it('active 平移重放：hitQuad 随当前 pos 登记（拖动中命中框跟随）', () => {
        const tag = mkTag(24, 100, 100, { text: '拖' })
        setup(createEmptySave({ textTags: [tag] }))
        registerTagStyle({
            id: 'hq-drag', displayName: 'Q4',
            drawTag(info, ctx){ ctx.fillRect(info.tag.pos[0], info.tag.pos[1], 4, 4) },
            meta(){ return { hitQuad: [[-2, -2], [6, -2], [6, 6], [-2, 6]] } }
        })
        useConfigStore().config.tagStyleChain = ['hq-drag']
        useTextTagCvsWorker().renderOneTextTag(createTagCtxRecorder().ctx, tag)
        tag.pos = [150, 130]
        useTextTagCvsWorker().renderOneTextTag(createTagCtxRecorder().ctx, tag, true)
        expect(registeredQuad(24)).toEqual([[148, 128], [156, 128], [156, 136], [148, 136]])
        expect(registeredRects().find(r => r.id === 24)!.anchor).toEqual([150, 130])
    })
})
