// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { extractSpanFormalPts } from 'aarc-core/utils/lineUtils/extractSpanFormalPts'
import { FormalPt } from 'aarc-core/models/coord'
import { FlatSpan } from 'aarc-core/models/stores/saveDerived/slice/lineSpanStore'

describe('extractSpanFormalPts', () => {
  function makeFp(afterIdxEqv: number): FormalPt {
    return { pos: [afterIdxEqv * 10, afterIdxEqv * 10], afterIdxEqv }
  }

  it('单 span 覆盖整条线路时应返回所有点', () => {
    // pts=[A,B,C], formalPts=[A, itp1, itp2, B, itp3, C]
    // afterIdxEqv: [0, 0, 0, 1, 1, 2]
    const allFormalPts: FormalPt[] = [
      makeFp(0), makeFp(0), makeFp(0),  // A + 2 itp
      makeFp(1), makeFp(1),             // B + 1 itp
      makeFp(2)                          // C
    ]
    const span: FlatSpan = { fromIdx: 0, toIdx: 2, fromPt: 10, toPt: 30 }

    const result = extractSpanFormalPts(allFormalPts, span)

    expect(result.length).toBe(6)
    expect(result[0].afterIdxEqv).toBe(0)
    expect(result[result.length - 1].afterIdxEqv).toBe(2)
  })

  it('截取前半段 span', () => {
    // pts=[A,B,C], formalPts=[A, itp1, itp2, B, itp3, C]
    const allFormalPts: FormalPt[] = [
      makeFp(0), makeFp(0), makeFp(0),
      makeFp(1), makeFp(1),
      makeFp(2)
    ]
    // span A→B: fromIdx=0, toIdx=1
    const span: FlatSpan = { fromIdx: 0, toIdx: 1, fromPt: 10, toPt: 20 }

    const result = extractSpanFormalPts(allFormalPts, span)

    expect(result.length).toBe(4)
    expect(result[0].afterIdxEqv).toBe(0)
    expect(result[result.length - 1].afterIdxEqv).toBe(1)
  })

  it('截取后半段 span', () => {
    // pts=[A,B,C], formalPts=[A, itp1, itp2, B, itp3, C]
    const allFormalPts: FormalPt[] = [
      makeFp(0), makeFp(0), makeFp(0),
      makeFp(1), makeFp(1),
      makeFp(2)
    ]
    // span B→C: fromIdx=1, toIdx=2
    const span: FlatSpan = { fromIdx: 1, toIdx: 2, fromPt: 20, toPt: 30 }

    const result = extractSpanFormalPts(allFormalPts, span)

    expect(result.length).toBe(3)
    expect(result[0].afterIdxEqv).toBe(1)
    expect(result[result.length - 1].afterIdxEqv).toBe(2)
  })

  it('多个 span 时中间段截取', () => {
    // pts=[A,B,C,D], 对应 formalSegs[0](A→B), [1](B→C), [2](C→D)
    // formalPts 生成顺序：
    // A(0), seg[0].itp(0), B(1), seg[1].itp(1), seg[1].itp(1), C(2), seg[2].itp(2), D(3)
    // afterIdxEqv: [0, 0, 1, 1, 1, 2, 2, 3]
    const allFormalPts: FormalPt[] = [
      makeFp(0), makeFp(0),
      makeFp(1),
      makeFp(1), makeFp(1),
      makeFp(2),
      makeFp(2),
      makeFp(3)
    ]
    // span B→C: fromIdx=1, toIdx=2
    // 应包含 [B(1), itp(1), itp(1), C(2)]
    const span: FlatSpan = { fromIdx: 1, toIdx: 2, fromPt: 20, toPt: 30 }

    const result = extractSpanFormalPts(allFormalPts, span)

    expect(result.length).toBe(4)
    expect(result[0].afterIdxEqv).toBe(1)
    expect(result[result.length - 1].afterIdxEqv).toBe(2)
  })

  it('空 formalPts 应返回空数组', () => {
    const span: FlatSpan = { fromIdx: 0, toIdx: 1, fromPt: 10, toPt: 20 }
    const result = extractSpanFormalPts([], span)
    expect(result).toEqual([])
  })

  it('fromIdx > toIdx 应返回空数组', () => {
    const allFormalPts: FormalPt[] = [makeFp(0), makeFp(1)]
    const span: FlatSpan = { fromIdx: 1, toIdx: 0, fromPt: 20, toPt: 10 }
    const result = extractSpanFormalPts(allFormalPts, span)
    expect(result).toEqual([])
  })

  it('fromIdx === toIdx 时应返回单个点', () => {
    // pts=[A,B,C], span B→B（零长度）
    const allFormalPts: FormalPt[] = [
      makeFp(0), makeFp(0), makeFp(0),
      makeFp(1),
      makeFp(2), makeFp(2),
      makeFp(3)
    ]
    const span: FlatSpan = { fromIdx: 1, toIdx: 1, fromPt: 20, toPt: 20 }
    const result = extractSpanFormalPts(allFormalPts, span)

    expect(result.length).toBe(1)
    expect(result[0].afterIdxEqv).toBe(1)
  })

  it('formalPts 中不存在对应 fromIdx 时应返回空数组', () => {
    const allFormalPts: FormalPt[] = [makeFp(0), makeFp(0), makeFp(1)]
    const span: FlatSpan = { fromIdx: 5, toIdx: 1, fromPt: 50, toPt: 20 }
    const result = extractSpanFormalPts(allFormalPts, span)
    expect(result).toEqual([])
  })

  it('formalPts 中不存在对应 toIdx 时应返回空数组', () => {
    const allFormalPts: FormalPt[] = [makeFp(0), makeFp(0), makeFp(1)]
    const span: FlatSpan = { fromIdx: 0, toIdx: 5, fromPt: 10, toPt: 50 }
    const result = extractSpanFormalPts(allFormalPts, span)
    expect(result).toEqual([])
  })

  it('无插值点（direct seg）的 formalPts 也能正确截取', () => {
    // 自由点相邻区间可能出现：A(0), B(1), C(2)，没有 itp
    const allFormalPts: FormalPt[] = [
      makeFp(0),
      makeFp(1),
      makeFp(2)
    ]
    const span: FlatSpan = { fromIdx: 0, toIdx: 2, fromPt: 10, toPt: 30 }
    const result = extractSpanFormalPts(allFormalPts, span)

    expect(result.length).toBe(3)
    expect(result.map(x => x.afterIdxEqv)).toEqual([0, 1, 2])
  })

  it('多个连续 span 截取后不会互相越界', () => {
    // pts=[A,B,C,D], 对应 afterIdxEqv: [0,0,1,1,1,2,2,3]
    // span A→B 和 B→C 连续截取
    const allFormalPts: FormalPt[] = [
      makeFp(0), makeFp(0),
      makeFp(1),
      makeFp(1), makeFp(1),
      makeFp(2),
      makeFp(2),
      makeFp(3)
    ]
    const spanAB: FlatSpan = { fromIdx: 0, toIdx: 1, fromPt: 10, toPt: 20 }
    const spanBC: FlatSpan = { fromIdx: 1, toIdx: 2, fromPt: 20, toPt: 30 }

    const resAB = extractSpanFormalPts(allFormalPts, spanAB)
    const resBC = extractSpanFormalPts(allFormalPts, spanBC)

    expect(resAB.map(x => x.afterIdxEqv)).toEqual([0, 0, 1])
    expect(resBC.map(x => x.afterIdxEqv)).toEqual([1, 1, 1, 2])
  })
})
