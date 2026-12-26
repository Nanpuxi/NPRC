// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { collectPointInfo } from 'aarc-core/models/cvs/staStyle/collect'
import { recordStaStyleSamples } from 'aarc-core/models/cvs/staStyle/sandboxHost'
import { getStaStyleAvatarScene } from 'aarc-core/models/cvs/staStyle/avatar'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { Coord } from 'aarc-core/models/coord'
import { Save } from 'aarc-core/models/save'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createPoint, createLine, createEmptySave } from '../../helpers/saveFactory'
import { localSessionFactory } from '../../lab/staStyleLabDriver'

/**
 * collect.ts 惰性字段（relatedLines[].tangent / nameNormal）的跨 pinia 求值回归
 * （changelog 2026-10-28 条）：
 * getter 闭包捕获收集时刻的 store 实例——info 脱离收集 pinia 后被求值
 * （资源头像场景：临时 pinia 收集、宿主 pinia 录制）仍按收集时的存档计算；
 * 修复前 getter 在求值时才 useXxxStore()，按宿主 pinia 静默得 undefined。
 */

/** 在新建 pinia 中装载存档并设为 active，返回该 pinia */
function piniaWithSave(save: Save) {
    const pinia = createPinia()
    setActivePinia(pinia)
    const saveStore = useSaveStore()
    saveStore.save = save
    useConfigStore().readConfigFromSave()
    saveStore.ensureLinesOrdered()
    return pinia
}

/** 存档 A：水平直线 [1,2]，pt2 带站名位置（正下方） */
function mkSaveA(): Save {
    return createEmptySave({
        points: [
            { ...createPoint(1), pos: [0, 0] as Coord },
            { ...createPoint(2), pos: [100, 0] as Coord, nameP: [0, 5] as Coord }
        ],
        lines: [createLine([1, 2], { id: 1 })]
    })
}

/** 存档 B：同线路 id=1 但几何不同（竖直线、y 与 A 错开——避免 B 的邻点坐标
 *  与 A 的点位置恰好在同一水平线上而巧合算出相同方向），用于验证不串宿主数据 */
function mkSaveB(): Save {
    return createEmptySave({
        points: [
            { ...createPoint(1), pos: [0, 50] as Coord },
            { ...createPoint(2), pos: [0, 150] as Coord }
        ],
        lines: [createLine([1, 2], { id: 1 })]
    })
}

describe('collectPointInfo 惰性字段跨 pinia 求值', () => {
    beforeEach(() => {
        ensureDomStub()
        resetIdCounter()
    })

    it('同 pinia 即时求值（编辑器路径）：端点缺侧、中间方向正确', () => {
        piniaWithSave(mkSaveA())
        const saveStore = useSaveStore()
        const info1 = collectPointInfo(saveStore.getPtById(1)!)
        const t1 = info1.relatedLines[0].tangent
        expect(t1?.prev).toBeUndefined()
        expect(t1?.next?.[0]).toBeCloseTo(1)
        expect(t1?.next?.[1]).toBeCloseTo(0)
        const info2 = collectPointInfo(saveStore.getPtById(2)!)
        const t2 = info2.relatedLines[0].tangent
        expect(t2?.next).toBeUndefined()
        expect(t2?.prev?.[0]).toBeCloseTo(-1)
        expect(t2?.prev?.[1]).toBeCloseTo(0)
        //站名法向：nameP [0,5] 归一化 [0,1]，吸附到垂直于线路的候选中点积最大者
        expect(info2.nameNormal?.[0]).toBeCloseTo(0)
        expect(info2.nameNormal?.[1]).toBeCloseTo(1)
    })

    it('脱离收集 pinia 后（宿主为空 pinia）仍按收集时的存档求值', () => {
        piniaWithSave(mkSaveA())
        const info = collectPointInfo(useSaveStore().getPtById(2)!)
        //切到空 pinia（模拟头像流程：临时 pinia 收集后切回宿主，宿主未装载存档）
        setActivePinia(createPinia())
        const t = info.relatedLines[0].tangent
        expect(t?.prev?.[0]).toBeCloseTo(-1)
        expect(t?.prev?.[1]).toBeCloseTo(0)
        expect(info.nameNormal?.[0]).toBeCloseTo(0)
        expect(info.nameNormal?.[1]).toBeCloseTo(1)
    })

    it('宿主 pinia 装载了同 id 线路的不同存档时，仍按收集时的几何求值', () => {
        piniaWithSave(mkSaveA())
        const info = collectPointInfo(useSaveStore().getPtById(2)!)
        //宿主 pinia 里 line 1 是竖直线：若误用宿主数据，prev 会是 [0,-1]
        piniaWithSave(mkSaveB())
        const t = info.relatedLines[0].tangent
        expect(t?.prev?.[0]).toBeCloseTo(-1)
        expect(t?.prev?.[1]).toBeCloseTo(0)
    })

    it('头像流程集成：临时 pinia 收集 + 宿主空 pinia 录制，tangent 依赖型样式仍可认领', async () => {
        //宿主 pinia：不装载任何存档（画廊页资源头像模式的宿主状态）
        setActivePinia(createPinia())
        const scene = getStaStyleAvatarScene()
        //只认"有切线 next"的点的探针样式：tangent 失效则全部 defer→default 替换
        const code = `
register('staStyle', {
    id: 'lazy-tangent-probe',
    displayName: 'lazy-tangent-probe',
    drawPoint: function (info, ctx) {
        var l = info.relatedLines && info.relatedLines[0]
        var t = l && l.tangent
        if (!t || !t.next) return
        ctx.strokeStyle = '#ff0000'
        ctx.beginPath()
        ctx.moveTo(info.pos[0], info.pos[1])
        ctx.lineTo(info.pos[0] + t.next[0] * 10, info.pos[1] + t.next[1] * 10)
        ctx.stroke()
    },
    drawCluster: function () {}
})
`
        const rec = await recordStaStyleSamples(
            code, scene.points.map(u => u.info), [], scene.frame,
            { sessionFactory: localSessionFactory })
        //至少有一个点产出自定义内容（lineTo），且坐标必须是按收集时存档算出的
        //有限值；修复前 tangent 按宿主空存档求值（undefined/NaN），要么全部
        // defer→default 替换（无 lineTo），要么录出非法坐标
        const lineToOps = rec.points.flat().filter(op => op.op === 'call' && op.m === 'lineTo')
        expect(lineToOps.length).toBeGreaterThan(0)
        for (const op of lineToOps) {
            const args = (op as { args: number[] }).args
            for (const v of args)
                expect(Number.isFinite(v)).toBe(true)
        }
    })
})
