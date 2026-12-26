// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { healDanglingLinePts } from 'aarc-core/models/save/valid/linePts'
import { ControlPoint, Line, Save } from 'aarc-core/models/save'

function pt(id: number): ControlPoint {
    return { id, pos: [0, 0], dir: 0, sta: 0 } as ControlPoint
}
function line(id: number, pts: number[]): Line {
    return { id, pts, name: '', nameSub: '', color: '#000', type: 0 } as Line
}
function createSave(points: ControlPoint[], lines: Line[]): Save {
    return {
        idIncre: 1,
        points,
        lines,
        textTags: [],
        cvsSize: [1000, 1000],
        config: {},
        meta: {}
    } as Save
}

describe('healDanglingLinePts', () => {
    it('无悬空id时不改动数据、返回空', () => {
        const save = createSave([pt(1), pt(2), pt(3)], [line(10, [1, 2, 3])])
        const healed = healDanglingLinePts(save)
        expect(healed).toHaveLength(0)
        expect(save.lines[0].pts).toEqual([1, 2, 3])
    })

    it('清理悬空id：保序保留有效id，返回清理记录', () => {
        const save = createSave([pt(1), pt(3)], [line(10, [1, 2, 3, 4])])
        const healed = healDanglingLinePts(save)
        expect(healed).toEqual([{ lineId: 10, removedIds: [2, 4] }])
        expect(save.lines[0].pts).toEqual([1, 3])
    })

    it('尾部悬空id被清理后span索引恢复与解析后点数组一致', () => {
        // 复现"整线不可见但可点击"现场：pts有37个id，末尾若干悬空，
        // flattenLine按原始数组切span（toIdx=36），formalize按解析后数组产出
        // afterIdxEqv（最大34）→ extractSpanFormalPts找不到36 → span全被跳过
        const save = createSave([pt(1), pt(2), pt(3)], [line(10, [1, 2, 3, 99])])
        healDanglingLinePts(save)
        expect(save.lines[0].pts).toEqual([1, 2, 3])
    })

    it('全部悬空的线pts被清空（线本身保留，由pointlessLineScan等既有流程处理）', () => {
        const save = createSave([], [line(10, [1, 2])])
        const healed = healDanglingLinePts(save)
        expect(healed).toEqual([{ lineId: 10, removedIds: [1, 2] }])
        expect(save.lines[0].pts).toEqual([])
        expect(save.lines).toHaveLength(1)
    })

    it('多条线只清理受影响的', () => {
        const save = createSave(
            [pt(1), pt(2), pt(3)],
            [line(10, [1, 2, 3]), line(11, [2, 99, 3])]
        )
        const healed = healDanglingLinePts(save)
        expect(healed).toEqual([{ lineId: 11, removedIds: [99] }])
        expect(save.lines[0].pts).toEqual([1, 2, 3])
        expect(save.lines[1].pts).toEqual([2, 3])
    })

    it('幂等：二次调用返回空', () => {
        const save = createSave([pt(1)], [line(10, [1, 99])])
        healDanglingLinePts(save)
        const second = healDanglingLinePts(save)
        expect(second).toHaveLength(0)
        expect(save.lines[0].pts).toEqual([1])
    })
})
