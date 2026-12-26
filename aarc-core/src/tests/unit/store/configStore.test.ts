// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach } from 'vitest'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { useConfigStore, turn45Ratio, turn45RatioDefault, turn135RatioDefault } from 'aarc-core/models/stores/configStore'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { ControlPoint, ControlPointDir, LineType } from 'aarc-core/models/save'
import type { TurnRadiusContext } from 'aarc-core/utils/lineUtils/buildLinePathGeometry'
import { buildLinePathGeometry } from 'aarc-core/utils/lineUtils/buildLinePathGeometry'
import { formalize } from 'aarc-core/utils/lineUtils/formalize'
import { ArcPrimitive } from 'aarc-core/utils/lineUtils/linePathPrimitives'

describe('configStore - getTurnRadiusOf', () => {
  beforeEach(() => {
    createTestPinia()
  })

  it('90° inner 半径 = base + lineWidth*width/2', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    const expected = cs.config.lineTurnAreaRadius + cs.config.lineWidth / 2
    expect(cs.getTurnRadiusOf(line, '90')).toBeCloseTo(expected)
  })

  it('90° middle 半径等于 base（无 justify 偏移）', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    expect(cs.getTurnRadiusOf(line, '90', 'middle')).toBeCloseTo(cs.config.lineTurnAreaRadius)
  })

  it('45° 转角半径小于 90° 半径', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    const r90 = cs.getTurnRadiusOf(line, '90')
    const r45 = cs.getTurnRadiusOf(line, '45')
    expect(r45).toBeLessThan(r90)
  })

  it('135° 转角半径大于 90° 半径', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    const r90 = cs.getTurnRadiusOf(line, '90')
    const r135 = cs.getTurnRadiusOf(line, '135')
    expect(r135).toBeGreaterThan(r90)
  })

  it('平行转角返回与 90° 相同的基础半径', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    expect(cs.getTurnRadiusOf(line, 'parallel')).toBeCloseTo(
      cs.getTurnRadiusOf(line, '90')
    )
  })

  it('普通线路随 width 倍率放大基础半径', () => {
    const cs = useConfigStore()
    const lineWidth2 = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 2 }
    const lineWidth1 = { id: 2, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    expect(cs.getTurnRadiusOf(lineWidth2, '90', 'middle')).toBeCloseTo(
      cs.getTurnRadiusOf(lineWidth1, '90', 'middle') * 2
    )
  })

  it('地形线路的 base 不受 width 倍率影响，但 justifyBy 仍受影响', () => {
    const cs = useConfigStore()
    const terrainLine = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.terrain, width: 2 }
    // middle 模式下无 justifyBy，base 不变
    expect(cs.getTurnRadiusOf(terrainLine, '90', 'middle')).toBeCloseTo(cs.config.lineTurnAreaRadius)
  })

  it('传入 number 作为 width 倍率只影响 justifyBy，不影响 base', () => {
    const cs = useConfigStore()
    const r1 = cs.getTurnRadiusOf(1, '90', 'middle')
    const r2 = cs.getTurnRadiusOf(2, '90', 'middle')
    expect(r1).toBeCloseTo(r2)
    expect(r1).toBeCloseTo(cs.config.lineTurnAreaRadius)
  })

  it('不同 justify 模式产生预期大小关系', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    const inner = cs.getTurnRadiusOf(line, '90', 'inner')
    const middle = cs.getTurnRadiusOf(line, '90', 'middle')
    const outer = cs.getTurnRadiusOf(line, '90', 'outer')

    expect(inner).toBeGreaterThan(middle)
    expect(middle).toBeGreaterThan(outer)
  })

  it('outer 模式下半径不会为负数', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    expect(cs.getTurnRadiusOf(line, '135', 'outer')).toBeGreaterThanOrEqual(0)
  })

  it('非 45°/135° 的任意角度（以弧度传入）半径与 90° 保持一致', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    const r90 = cs.getTurnRadiusOf(line, '90', 'middle')
    expect(cs.getTurnRadiusOf(line, Math.PI / 3, 'middle')).toBeCloseTo(r90)
    expect(cs.getTurnRadiusOf(line, (2 * Math.PI) / 3, 'middle')).toBeCloseTo(r90)
  })

  it('45° 和 135°（弧度传入）仍保持原有缩放行为', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    const r90 = cs.getTurnRadiusOf(line, '90', 'middle')
    expect(cs.getTurnRadiusOf(line, Math.PI / 4, 'middle')).toBeCloseTo(r90 / turn45Ratio)
    expect(cs.getTurnRadiusOf(line, (3 * Math.PI) / 4, 'middle')).toBeCloseTo(r90 * turn45Ratio)
  })

  it('WayRel 45° 和 135° 仍保持原有缩放行为', () => {
    const cs = useConfigStore()
    const line = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    const r90 = cs.getTurnRadiusOf(line, '90', 'middle')
    expect(cs.getTurnRadiusOf(line, '45', 'middle')).toBeCloseTo(r90 / turn45Ratio)
    expect(cs.getTurnRadiusOf(line, '135', 'middle')).toBeCloseTo(r90 * turn45Ratio)
  })
})

describe('configStore - 45°/135° 全局倍率', () => {
  beforeEach(() => {
    createTestPinia()
  })

  const commonLine = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }

  it('默认保持原折算行为：45° 为原系数的倒数，135° 为原系数', () => {
    const cs = useConfigStore()
    expect(cs.config.lineTurn45Ratio).toBe(turn45RatioDefault)
    expect(cs.config.lineTurn135Ratio).toBe(turn135RatioDefault)
    expect(cs.getTurn45Ratio()).toBe(turn45RatioDefault)
    expect(cs.getTurn135Ratio()).toBe(turn135RatioDefault)
    const r90 = cs.getTurnRadiusOf(commonLine, '90', 'middle')
    expect(cs.getTurnRadiusOf(commonLine, '45', 'middle')).toBeCloseTo(r90 / turn45Ratio)
    expect(cs.getTurnRadiusOf(commonLine, '135', 'middle')).toBeCloseTo(r90 * turn45Ratio)
  })

  it('两个倍率独立生效，互不影响', () => {
    const cs = useConfigStore()
    const r90 = cs.getTurnRadiusOf(commonLine, '90', 'middle')
    const r45Before = cs.getTurnRadiusOf(commonLine, '45', 'middle')
    cs.config.lineTurn135Ratio = 2
    expect(cs.getTurnRadiusOf(commonLine, '135', 'middle')).toBeCloseTo(r90 * 2)
    expect(cs.getTurnRadiusOf(commonLine, Math.PI * 3 / 4, 'middle')).toBeCloseTo(r90 * 2)
    expect(cs.getTurnRadiusOf(commonLine, '45', 'middle')).toBeCloseTo(r45Before)
    cs.config.lineTurn45Ratio = 0.5
    expect(cs.getTurnRadiusOf(commonLine, '45', 'middle')).toBeCloseTo(r90 * 0.5)
    expect(cs.getTurnRadiusOf(commonLine, Math.PI / 4, 'middle')).toBeCloseTo(r90 * 0.5)
    expect(cs.getTurnRadiusOf(commonLine, '135', 'middle')).toBeCloseTo(r90 * 2)
  })

  it('importConfig 清洗非法倍率（0/负数/NaN/字符串）回退默认，合法值保留', () => {
    const cs = useConfigStore()
    for(const bad of [0, -1, NaN, 'abc']){
      cs.importConfig({ lineTurn45Ratio: bad } as any)
      expect(cs.config.lineTurn45Ratio).toBe(turn45RatioDefault)
      cs.importConfig({ lineTurn135Ratio: bad } as any)
      expect(cs.config.lineTurn135Ratio).toBe(turn135RatioDefault)
    }
    cs.importConfig({ lineTurn45Ratio: 0.5, lineTurn135Ratio: 2.5 } as any)
    expect(cs.config.lineTurn45Ratio).toBe(0.5)
    expect(cs.config.lineTurn135Ratio).toBe(2.5)
  })

  it('readConfigFromSave 清洗存档里的非法倍率', () => {
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    saveStore.save = {
      idIncre: 1000, points: [], lines: [], textTags: [],
      cvsSize: [1000, 1000], meta: { textTagIconsVersion: 1 },
      config: { lineTurn45Ratio: 0, lineTurn135Ratio: NaN }
    } as any
    cs.readConfigFromSave()
    expect(cs.config.lineTurn45Ratio).toBe(turn45RatioDefault)
    expect(cs.config.lineTurn135Ratio).toBe(turn135RatioDefault)
  })

  it('旁路写入的非法值（绕过清洗）在计算时回退默认', () => {
    const cs = useConfigStore()
    cs.config.lineTurn45Ratio = 0 as any
    cs.config.lineTurn135Ratio = NaN as any
    expect(cs.getTurn45Ratio()).toBe(turn45RatioDefault)
    expect(cs.getTurn135Ratio()).toBe(turn135RatioDefault)
    const r = cs.getTurnRadiusOf(commonLine, '135', 'middle')
    expect(Number.isFinite(r)).toBe(true)
  })

  it('按点配置仍覆盖全局倍率（最终绘制值，不随倍率变化）', () => {
    const cs = useConfigStore()
    const saveStore = useSaveStore()
    saveStore.save = {
      idIncre: 1000,
      points: [{ id: 11, pos: [0, 0] as [number, number], dir: ControlPointDir.vertical, sta: 0,
        turnRadiusPerLine: { 1: { corner: 50 } } }],
      lines: [], textTags: [], cvsSize: [1000, 1000],
      meta: { textTagIconsVersion: 1 }, config: {}
    } as any
    cs.config.lineTurn45Ratio = 0.1
    cs.config.lineTurn135Ratio = 3
    const r = cs.getTurnRadiusOfCtx({
      line: commonLine, relOrTheta: '135',
      prevPt: [0, 0], nowPt: [10, 0], nextPt: [10, 10],
      prevDist: 10, nextDist: 10, ctlPtId: 11,
    }).radius
    expect(r).toBeCloseTo(50)
  })
})

describe('configStore - getTurnRadiusOfCtx 按点转角半径', () => {
  beforeEach(() => {
    createTestPinia()
  })

  const commonLine = { id: 1, pts: [], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }

  function mkCtx(overrides: Partial<TurnRadiusContext> = {}): TurnRadiusContext {
    return {
      line: commonLine,
      relOrTheta: '90',
      prevPt: [0, 0], nowPt: [10, 0], nextPt: [10, 10],
      prevDist: 10, nextDist: 10,
      ...overrides,
    }
  }

  function seedPts(...pts: Partial<ControlPoint>[]) {
    const saveStore = useSaveStore()
    saveStore.save = {
      idIncre: 1000,
      points: pts.map((p, i) => ({ id: p.id ?? i + 1, pos: [0, 0] as [number, number],
        dir: ControlPointDir.vertical, sta: 0, ...p })),
      lines: [], textTags: [], cvsSize: [1000, 1000],
      meta: { textTagIconsVersion: 1 }, config: {}
    } as any
  }

  function radiusOf(cs: ReturnType<typeof useConfigStore>, overrides: Partial<TurnRadiusContext> = {}) {
    return cs.getTurnRadiusOfCtx(mkCtx(overrides)).radius
  }

  it('点位未配置时回退全局，与 getTurnRadiusOf 一致', () => {
    const cs = useConfigStore()
    seedPts({ id: 11 })
    expect(radiusOf(cs, { ctlPtId: 11 }))
      .toBeCloseTo(cs.getTurnRadiusOf(commonLine, '90'))
    expect(cs.getTurnRadiusOfCtx(mkCtx({ ctlPtId: 11 })).clampToHalfSeg).toBe(true)
  })

  it('本点配置即最终绘制值，不再叠加 justify 偏移', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { corner: 50 } } })
    expect(radiusOf(cs, { ctlPtId: 11 })).toBeCloseTo(50)
    expect(cs.getTurnRadiusOfCtx(mkCtx({ ctlPtId: 11 })).clampToHalfSeg).toBe(false)
  })

  it('按点配置不再乘线宽倍率', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { corner: 50 } } })
    const wideLine = { ...commonLine, width: 2 }
    expect(radiusOf(cs, { line: wideLine, ctlPtId: 11 })).toBeCloseTo(50)
  })

  it('按点配置不再做 45° 折算', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { corner: 50 } } })
    expect(radiusOf(cs, { relOrTheta: '45', ctlPtId: 11 })).toBeCloseTo(50)
  })

  it('自由点任意角度（弧度）按点配置原样生效', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { corner: 50 } }, free: true })
    expect(radiusOf(cs, { relOrTheta: 3 * Math.PI / 4, ctlPtId: 11 })).toBeCloseTo(50)
  })

  it('段首“下一点”配置命中单侧', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { segHead: 40 } } }, { id: 12 })
    expect(radiusOf(cs, { nearHeadPtId: 11 })).toBeCloseTo(40)
  })

  it('段尾“上一点”配置命中单侧', () => {
    const cs = useConfigStore()
    seedPts({ id: 11 }, { id: 12, turnRadiusPerLine: { 1: { segTail: 40 } } })
    expect(radiusOf(cs, { nearTailPtId: 12 })).toBeCloseTo(40)
  })

  it('段首与段尾同时命中同一拐点时取较小值', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { segHead: 40 } } },
      { id: 12, turnRadiusPerLine: { 1: { segTail: 25 } } })
    expect(radiusOf(cs, { nearHeadPtId: 11, nearTailPtId: 12 })).toBeCloseTo(25)
  })

  it('配置 0 即直角：最终值就是 0（不再叠加 justify 偏移）', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { corner: 0 } } })
    expect(radiusOf(cs, { ctlPtId: 11 })).toBeCloseTo(0)
  })

  it('控制点 id 悬空时回退全局', () => {
    const cs = useConfigStore()
    seedPts({ id: 11 })
    expect(radiusOf(cs, { ctlPtId: 999 }))
      .toBeCloseTo(cs.getTurnRadiusOf(commonLine, '90'))
  })

  it('同一控制点的“本点”与“段首”配置互不干扰', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { corner: 60, segHead: 20 } } })
    // 段首衍生点只命中 segHead
    expect(radiusOf(cs, { nearHeadPtId: 11 })).toBeCloseTo(20)
    // 控制点顶点只命中 corner
    expect(radiusOf(cs, { ctlPtId: 11 })).toBeCloseTo(60)
  })

  it('配置只作用于对应线路：其他线路的同名拐角回退全局（含保护钳制）', () => {
    const cs = useConfigStore()
    seedPts({ id: 11, turnRadiusPerLine: { 1: { corner: 50 } } })
    const line2 = { ...commonLine, id: 2 }
    // 线路 2 的同名顶点拐角：未配置 → 回退全局
    expect(radiusOf(cs, { line: line2, ctlPtId: 11 }))
      .toBeCloseTo(cs.getTurnRadiusOf(line2, '90'))
    expect(cs.getTurnRadiusOfCtx(mkCtx({ line: line2, ctlPtId: 11 })).clampToHalfSeg).toBe(true)
    // 线路 1 仍命中按点配置
    expect(radiusOf(cs, { ctlPtId: 11 })).toBeCloseTo(50)
    expect(cs.getTurnRadiusOfCtx(mkCtx({ ctlPtId: 11 })).clampToHalfSeg).toBe(false)
  })

  it('端到端：formalize 衍生拐点的几何随段尾“上一点”配置变化', () => {
    const cs = useConfigStore()
    // vertical A(0,0) -> incline B(80,40)：段内插入一个衍生拐点 M
    const line = { id: 1, pts: [1, 2], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    function buildFormalPts(segTail?: number) {
      const a: ControlPoint = { id: 1, pos: [0, 0], dir: ControlPointDir.vertical, sta: 0 }
      const b: ControlPoint = { id: 2, pos: [80, 40], dir: ControlPointDir.incline, sta: 0,
        turnRadiusPerLine: segTail === undefined ? undefined : { 1: { segTail } } }
      useSaveStore().save = {
        idIncre: 1000, points: [a, b], lines: [line], textTags: [],
        cvsSize: [1000, 1000], meta: { textTagIconsVersion: 1 }, config: {}
      } as any
      return formalize([a, b])
    }
    const arcOf = (fpts: ReturnType<typeof formalize>) =>
      buildLinePathGeometry(fpts, line, cs.getTurnRadiusOfCtx).find(p => p.kind === 'arc') as ArcPrimitive

    const defaultArc = arcOf(buildFormalPts())
    // 配置 5 → 最终半径 5；全局默认（基值 37 经 justify 折算）更大。
    // 弧的实际圆半径经角度/几何折算（且短线段会被半长钳制），这里断言相对关系即可
    const cfgArc = arcOf(buildFormalPts(5))
    expect(cfgArc.r).toBeGreaterThan(0)
    expect(cfgArc.r).toBeLessThan(defaultArc.r)
  })

  it('端到端：按点配置过大半径绕过半段长保护钳制', () => {
    const cs = useConfigStore()
    // 自由点 90° 拐角 A(0,0) -> B(50,0) -> C(50,50)：两段长 50，半长 25
    const line = { id: 1, pts: [1, 2, 3], name: '', nameSub: '', color: '', type: LineType.common, width: 1 }
    function buildArc(corner?: number) {
      const mk = (id: number, pos: [number, number]): ControlPoint =>
        ({ id, pos, dir: ControlPointDir.vertical, sta: 0, free: true,
          turnRadiusPerLine: id === 2 ? { 1: { corner } } : undefined })
      const pts = [mk(1, [0, 0]), mk(2, [50, 0]), mk(3, [50, 50])]
      useSaveStore().save = {
        idIncre: 1000, points: pts,
        lines: [line], textTags: [],
        cvsSize: [1000, 1000], meta: { textTagIconsVersion: 1 }, config: {}
      } as any
      const fpts = formalize(pts)
      return buildLinePathGeometry(fpts, line, cs.getTurnRadiusOfCtx).find(p => p.kind === 'arc') as ArcPrimitive
    }
    // 全局默认：半径远大于 25 时被钳制在半段长
    expect(buildArc().r).toBeCloseTo(25)
    // 按点配置 1000：绕过钳制，最终半径就是配置值本身
    expect(buildArc(1000).r).toBeCloseTo(1000)
  })
})

describe('configStore - 文本标签倍率清洗', () => {
  beforeEach(() => {
    createTestPinia()
  })

  it('空串/NaN/负数/0 字号清洗为未设置，合法字符串值转为数字', () => {
    const cs = useConfigStore()
    cs.importConfig({
      textTagForLine: {
        fontSize: '',
        subFontSize: 0,
        padding: -1,
        width: NaN
      }
    } as any)
    expect(cs.config.textTagForLine.fontSize).toBeUndefined()
    expect(cs.config.textTagForLine.subFontSize).toBeUndefined()
    expect(cs.config.textTagForLine.padding).toBeUndefined()
    expect(cs.config.textTagForLine.width).toBeUndefined()

    cs.importConfig({ textTagForLine: { fontSize: '1.25' } } as any)
    expect(cs.config.textTagForLine.fontSize).toBe(1.25)
  })

  it('width 与 padding 的 0 是合法值，予以保留', () => {
    const cs = useConfigStore()
    cs.importConfig({ textTagForLine: { width: 0, padding: 0, fontSize: '0' } } as any)
    expect(cs.config.textTagForLine.width).toBe(0)
    expect(cs.config.textTagForLine.padding).toBe(0)
    expect(cs.config.textTagForLine.fontSize).toBeUndefined()
  })

  it('三组标签都会被清洗', () => {
    const cs = useConfigStore()
    cs.importConfig({
      textTagPlain: { fontSize: '' },
      textTagForLine: { subFontSize: '' },
      textTagForTerrain: { fontSize: 'x' }
    } as any)
    expect(cs.config.textTagPlain.fontSize).toBeUndefined()
    expect(cs.config.textTagForLine.subFontSize).toBeUndefined()
    expect(cs.config.textTagForTerrain.fontSize).toBeUndefined()
  })
})

describe('configStore - 拼音转换预设', () => {
  beforeEach(() => {
    createTestPinia()
  })

  function saveWithConfig(config: any) {
    return {
      idIncre: 1000,
      points: [],
      lines: [],
      textTags: [],
      cvsSize: [1000, 1000],
      meta: { textTagIconsVersion: 1 },
      config
    }
  }

  it('老存档没有 pinyinConvertPresets 键时补齐为空数组', () => {
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    saveStore.save = saveWithConfig({ pinyinConvert: { caseType: 1 } }) as any
    cs.readConfigFromSave()
    expect(cs.config.pinyinConvertPresets).toEqual([])
    expect(cs.config.pinyinConvert.caseType).toBe(1)
  })

  it('读入时清洗非法项，并保证每项有可就地编辑的 convert 对象', () => {
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    saveStore.save = saveWithConfig({
      pinyinConvertPresets: [
        { name: '粤语', convert: { variantType: 1 } },
        { convert: { caseType: 2 } },
        null,
        { name: '缺convert' }
      ]
    }) as any
    cs.readConfigFromSave()
    expect(cs.config.pinyinConvertPresets).toEqual([
      { name: '粤语', convert: { variantType: 1, spaceBetweenMixed: true } },
      { name: '缺convert', convert: { spaceBetweenMixed: true } }
    ])
  })

  it('非数组的 pinyinConvertPresets 回退为空数组', () => {
    const cs = useConfigStore()
    cs.importConfig({ pinyinConvertPresets: { name: '粤语' } } as any)
    expect(cs.config.pinyinConvertPresets).toEqual([])
  })

  it('importConfig 带入的预设数组不被裁掉', () => {
    const cs = useConfigStore()
    cs.importConfig({
      pinyinConvertPresets: [{ name: '粤语', convert: { variantType: 1 } }]
    } as any)
    expect(cs.config.pinyinConvertPresets).toHaveLength(1)
    expect(cs.config.pinyinConvertPresets[0].convert.variantType).toBe(1)
  })
})
