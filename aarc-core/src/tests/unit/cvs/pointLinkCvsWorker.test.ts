// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createPoint, createLine, createEmptySave } from '../../helpers/saveFactory'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { usePointLinkCvsWorker } from 'aarc-core/models/cvs/workers/pointLinkCvsWorker'
import { useCvsBlocksControlStore } from 'aarc-core/models/cvs/common/cvs'
import { registerStaStyle, unregisterStaStyle } from 'aarc-core/models/cvs/staStyle/registry'
import { coordTwinShrink } from 'aarc-core/utils/coordUtils/coordMath'
import { autoDash } from 'aarc-core/utils/drawUtils/autoDash'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { ControlPointLinkType, ControlPointSta } from 'aarc-core/models/save'
import { StaLinkInfo } from 'aarc-core/models/cvs/staStyle/types'

/** 记录全部调用与属性设置的假 CvsContext（同 staStyleRender.test.ts 的思路） */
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
    //属性赋值也记录（回放器的 set 指令走属性而非方法）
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

function setupSaveWithLink(type: ControlPointLinkType){
    const save = createEmptySave({
        points: [
            { ...createPoint(1), pos: [100, 100] as [number, number], sta: ControlPointSta.sta },
            { ...createPoint(2), pos: [300, 100] as [number, number], sta: ControlPointSta.sta },
        ],
        lines: [createLine([1, 2])],
        pointLinks: [{ pts: [1, 2], type }]
    })
    const saveStore = useSaveStore()
    saveStore.save = save
    return saveStore
}
const strokesOf = (log: { m: string, args: unknown[] }[]) =>
    log.filter(e => e.m === 'stroke')
/** 段内属性设置值（回放器以 set 指令记录属性赋值） */
const setOf = (seg: { m: string, args: unknown[] }[], prop: string) =>
    seg.find(e => e.m === 'set' && e.args[0] === prop)?.args[1]
/** 提取第 n 次 stroke 前的 lineWidth/strokeStyle/moveTo/lineTo */
function strokeSegment(log: { m: string, args: unknown[] }[], n: number){
    const strokes = log.map((e, i) => ({ e, i })).filter(x => x.e.m === 'stroke')
    const end = strokes[n].i
    let start = 0
    if(n > 0)
        start = strokes[n - 1].i + 1
    return log.slice(start, end + 1)
}

describe('pointLinkCvsWorker - renderAllLinks（样式化重构，2026-10-23）', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
        createTestPinia()
        //使 blockTotalBoundary 覆盖整个画布，链接不会被 omit 判定驱逐
        useCvsBlocksControlStore().blocksControl = [{
            idx: 0, widthRatio: 1, heightRatio: 1, leftRatio: 0, topRatio: 0,
            canvasWidth: 1000, canvasHeight: 1000, key: 1
        }]
    })

    it('fat 链接：三槽宽度公式与颜色（对照旧 renderLink 行为）', () => {
        setupSaveWithLink(ControlPointLinkType.fat)
        const cs = useConfigStore().config
        const worker = usePointLinkCvsWorker()
        const carpet = makeLogCtx()
        worker.renderAllLinks(carpet.ctx, 'carpet')
        const body = makeLogCtx()
        worker.renderAllLinks(body.ctx, 'body')
        const core = makeLogCtx()
        worker.renderAllLinks(core.ctx, 'core')

        const cSeg = strokeSegment(carpet.log, 0)
        expect(setOf(cSeg, 'lineWidth')).toBe((cs.ptStaLineWidth * 3.5 + cs.ptStaLineWidth) * 1)
        expect(setOf(cSeg, 'strokeStyle')).toBe(cs.bgColor)
        expect(cSeg.find(e => e.m === 'moveTo')?.args).toEqual([100, 100])
        expect(cSeg.find(e => e.m === 'lineTo')?.args).toEqual([300, 100])

        const bSeg = strokeSegment(body.log, 0)
        expect(setOf(bSeg, 'lineWidth')).toBe(cs.ptStaLineWidth * 3.5)
        expect(setOf(bSeg, 'strokeStyle')).toBe(cs.ptStaExchangeLineColor)

        const kSeg = strokeSegment(core.log, 0)
        expect(setOf(kSeg, 'lineWidth')).toBe((cs.ptStaLineWidth * 3.5 - 2 * cs.ptStaLineWidth) * 1)
        expect(setOf(kSeg, 'strokeStyle')).toBe(cs.ptStaFillColor)
    })

    it('thin 链接：carpet 圆头白底、body 细线 exchange、core 不画', () => {
        setupSaveWithLink(ControlPointLinkType.thin)
        const cs = useConfigStore().config
        const worker = usePointLinkCvsWorker()
        const carpet = makeLogCtx()
        worker.renderAllLinks(carpet.ctx, 'carpet')
        const body = makeLogCtx()
        worker.renderAllLinks(body.ctx, 'body')
        const core = makeLogCtx()
        worker.renderAllLinks(core.ctx, 'core')

        const cSeg = strokeSegment(carpet.log, 0)
        expect(setOf(cSeg, 'lineWidth')).toBe(cs.ptStaLineWidth * 2)
        expect(setOf(cSeg, 'strokeStyle')).toBe(cs.bgColor)
        expect(cSeg.find(e => e.m === 'setLineDash')).toBeUndefined()
        const bSeg = strokeSegment(body.log, 0)
        expect(setOf(bSeg, 'lineWidth')).toBe(cs.ptStaLineWidth)
        expect(setOf(bSeg, 'strokeStyle')).toBe(cs.ptStaExchangeLineColor)
        expect(strokesOf(core.log)).toHaveLength(0)
    })

    it('dot 链接：sta 端点收缩 + autoDash 虚线（手算对照）', () => {
        setupSaveWithLink(ControlPointLinkType.dot)
        const cs = useConfigStore().config
        const worker = usePointLinkCvsWorker()
        const body = makeLogCtx()
        worker.renderAllLinks(body.ctx, 'body')

        const lineWidth = cs.ptStaLineWidth
        const carpetLineWidth = lineWidth * 2
        const shrinkUnit = cs.ptStaSize + cs.ptStaLineWidth * 0.5
        //两端均 sta 且 size=1：收缩 = 1 * shrinkUnit + carpetLineWidth/2
        const pt0Pos = coordTwinShrink([300, 100], [100, 100], shrinkUnit + carpetLineWidth * 0.5)
        const pt1Pos = coordTwinShrink([100, 100], [300, 100], shrinkUnit + carpetLineWidth * 0.5)
        const seg = strokeSegment(body.log, 0)
        expect(seg.find(e => e.m === 'moveTo')?.args).toEqual(pt0Pos)
        expect(seg.find(e => e.m === 'lineTo')?.args).toEqual(pt1Pos)
        expect(setOf(seg, 'lineWidth')).toBe(lineWidth)
        expect(setOf(seg, 'strokeStyle')).toBe(cs.ptStaExchangeLineColor)
        expect(seg.find(e => e.m === 'setLineDash')?.args[0]).toEqual(autoDash(pt0Pos, pt1Pos, lineWidth, lineWidth * 2))
    })

    it('自定义样式 drawLink 收到 type/pts/sizeRatio/staEnds/endSizes；未画槽委托 default', () => {
        setupSaveWithLink(ControlPointLinkType.fat)
        const cs = useConfigStore().config
        const received: StaLinkInfo[] = []
        registerStaStyle({
            id: 'test-link-style',
            displayName: '测试链接样式',
            drawPoint(){},
            drawCluster(){},
            drawLink(info, layers){
                received.push(info)
                //只自绘 body；carpet/core 留空 = 委托 default
                layers.body.strokeStyle = '#445566'
                layers.body.lineWidth = 7
                layers.body.beginPath()
                layers.body.moveTo(info.pts[0][0], info.pts[0][1])
                layers.body.lineTo(info.pts[1][0], info.pts[1][1])
                layers.body.stroke()
            },
            meta(){ return {} }
        })
        useConfigStore().config.staStyleChain = ['test-link-style']
        try{
            const worker = usePointLinkCvsWorker()
            const carpet = makeLogCtx()
            worker.renderAllLinks(carpet.ctx, 'carpet')
            const body = makeLogCtx()
            worker.renderAllLinks(body.ctx, 'body')
            const core = makeLogCtx()
            worker.renderAllLinks(core.ctx, 'core')

            expect(received).toHaveLength(1)
            expect(received[0].type).toBe(ControlPointLinkType.fat)
            expect(received[0].pts).toEqual([[100, 100], [300, 100]])
            expect(received[0].sizeRatio).toBe(1)
            expect(received[0].staEnds).toEqual([true, true])
            expect(received[0].endIds).toEqual([1, 2])
            //body 用自定义内容
            const bSeg = strokeSegment(body.log, 0)
            expect(setOf(bSeg, 'strokeStyle')).toBe('#445566')
            expect(setOf(bSeg, 'lineWidth')).toBe(7)
            //carpet/core 委托 default（fat 默认内容）
            const cSeg = strokeSegment(carpet.log, 0)
            expect(setOf(cSeg, 'strokeStyle')).toBe(cs.bgColor)
            const kSeg = strokeSegment(core.log, 0)
            expect(setOf(kSeg, 'strokeStyle')).toBe(cs.ptStaFillColor)
        }finally{
            unregisterStaStyle('test-link-style')
        }
    })

    it('失效链接（端点缺失/同一点）跳过；链接删除后不再渲染', () => {
        const saveStore = setupSaveWithLink(ControlPointLinkType.fat)
        const worker = usePointLinkCvsWorker()
        //同点链接 + 缺失端点链接
        saveStore.save!.pointLinks!.push({ pts: [1, 1], type: ControlPointLinkType.thin })
        saveStore.save!.pointLinks!.push({ pts: [1, 999], type: ControlPointLinkType.thin })
        const body = makeLogCtx()
        worker.renderAllLinks(body.ctx, 'body')
        expect(strokesOf(body.log)).toHaveLength(1) //只有 fat 一条
        //删除 fat 链接 → 无渲染
        saveStore.save!.pointLinks = saveStore.save!.pointLinks!.filter(l => l.type === ControlPointLinkType.fat)
        saveStore.save!.pointLinks = []
        const body2 = makeLogCtx()
        worker.renderAllLinks(body2.ctx, 'body')
        expect(strokesOf(body2.log)).toHaveLength(0)
    })
})
