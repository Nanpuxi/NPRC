// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { Save } from 'aarc-core/models/save'

describe('normalizeSave', () => {
  it('空对象应创建全新存档', () => {
    const result = normalizeSave({}) as Save
    expect(result.idIncre).toBeGreaterThanOrEqual(1)
    expect(result.points).toEqual([])
    expect(result.lines).toEqual([])
    expect(result.textTags).toBeInstanceOf(Array)
    expect(result.textTags.length).toBeGreaterThan(0)
    expect(result.cvsSize[0]).toBeGreaterThanOrEqual(100)
    expect(result.cvsSize[1]).toBeGreaterThanOrEqual(100)
    expect(result.config).toBeInstanceOf(Object)
    expect(result.meta).toBeInstanceOf(Object)
    expect(result.lineStyles).toBeInstanceOf(Array)
    expect(result.lineStyles!.length).toBeGreaterThanOrEqual(2)
    expect(result.patterns).toBeInstanceOf(Array)
    expect(result.patterns!.length).toBeGreaterThanOrEqual(1)
  })

  it('null 应创建全新存档', () => {
    const result = normalizeSave(null) as Save
    expect(result.points).toEqual([])
    expect(result.lines).toEqual([])
  })

  it('非对象应创建全新存档', () => {
    const result = normalizeSave('string') as Save
    expect(result.points).toEqual([])
    expect(result.lines).toEqual([])
  })

  it('已有基础属性的存档应保留数据并补充缺失属性', () => {
    const existing = {
      idIncre: 5,
      points: [{ id: 1, pos: [0, 0], dir: 0, sta: 0 }],
      lines: [{ id: 2, pts: [1], name: 'test', nameSub: '', color: '#fff', type: 0 }],
      cvsSize: [200, 200],
      textTags: [],
      config: {},
      meta: {}
    }
    const result = normalizeSave(existing) as Save
    // existing.idIncre=5 大于 ensureValidIdIncre 计算的 shouldBe=3，不会被修改
    // upgradeTextTagIcons 调用 2 次 getNewId()，5 + 2 = 7
    expect(result.idIncre).toBe(7)
    expect(result.points.length).toBe(1)
    expect(result.lines.length).toBe(1)
    expect(result.cvsSize).toEqual([200, 200])
  })

  it('应删除 points 中的 key 属性', () => {
    const existing = {
      idIncre: 2,
      points: [{ id: 1, pos: [0, 0], dir: 0, sta: 0, key: 'should-be-removed' }],
      lines: [],
      cvsSize: [200, 200],
      textTags: [],
      config: {},
      meta: {}
    }
    const result = normalizeSave(existing) as Save
    expect('key' in result.points[0]).toBe(false)
  })

  it('idIncre 小于实际最大 id+1 时应自动修复', () => {
    const existing = {
      idIncre: 1,
      points: [{ id: 10, pos: [0, 0], dir: 0, sta: 0 }],
      lines: [],
      cvsSize: [200, 200],
      textTags: [],
      config: {},
      meta: {}
    }
    const result = normalizeSave(existing) as Save
    // ensureValidIdIncre 修复为 11，然后 upgradeTextTagIcons 调用两次 getNewId()，变为 13
    expect(result.idIncre).toBe(13)
  })

  it('cvsSize 小于最小值时应被限制', () => {
    const existing = {
      idIncre: 2,
      points: [],
      lines: [],
      cvsSize: [50, 50],
      textTags: [],
      config: {},
      meta: {}
    }
    const result = normalizeSave(existing) as Save
    expect(result.cvsSize[0]).toBe(100)
    expect(result.cvsSize[1]).toBe(100)
  })

  it('selectionGroups 不是数组时应被丢弃', () => {
    const existing = {
      idIncre: 2,
      points: [],
      lines: [],
      cvsSize: [200, 200],
      textTags: [],
      config: {},
      meta: {},
      selectionGroups: 'not-an-array'
    }
    const result = normalizeSave(existing) as Save
    expect(result.selectionGroups).toBeUndefined()
  })

  it('selectionGroups 应过滤不存在的id并组内去重', () => {
    const existing = {
      idIncre: 10,
      points: [{ id: 1, pos: [0, 0], dir: 0, sta: 0 }],
      lines: [],
      cvsSize: [200, 200],
      textTags: [{ id: 2, pos: [0, 0] }],
      config: {},
      meta: {},
      selectionGroups: [
        { id: 3, ptIds: [1, 1, 999], tagIds: [2, 998] }
      ]
    }
    const result = normalizeSave(existing) as Save
    expect(result.selectionGroups!.length).toBe(1)
    expect(result.selectionGroups![0].ptIds).toEqual([1])
    expect(result.selectionGroups![0].tagIds).toEqual([2])
  })

  it('selectionGroups 应删除空组和缺合法id的组', () => {
    const existing = {
      idIncre: 10,
      points: [{ id: 1, pos: [0, 0], dir: 0, sta: 0 }],
      lines: [],
      cvsSize: [200, 200],
      textTags: [],
      config: {},
      meta: {},
      selectionGroups: [
        { id: 3, ptIds: [], tagIds: [] },
        { ptIds: [1], tagIds: [] },
        { id: 4, ptIds: [999], tagIds: [] },
        { id: 5, name: 'ok', ptIds: [1], tagIds: [] }
      ]
    }
    const result = normalizeSave(existing) as Save
    expect(result.selectionGroups!.length).toBe(1)
    expect(result.selectionGroups![0]).toEqual({ id: 5, name: 'ok', ptIds: [1], tagIds: [] })
  })

  it('按线路配置应清扫已不存在线路的条目，合法条目保留，空记录置回 undefined', () => {
    const existing = {
      idIncre: 10,
      points: [
        { id: 1, pos: [0, 0], dir: 0, sta: 0,
          turnRadiusPerLine: { 100: { corner: 50 }, 200: { segHead: 20 } },
          runningDirPerLine: { 100: 1, 200: 2 },
          staNumberPerLine: { 100: '01', 200: '02' },
          staNumberSkipPerLine: { 100: true, 200: true } },
        { id: 2, pos: [0, 0], dir: 0, sta: 0,
          turnRadiusPerLine: { 999: { corner: 10 } },
          runningDirPerLine: { 999: 1 },
          staNumberPerLine: { 999: '09' },
          staNumberSkipPerLine: { 999: true } },
      ],
      lines: [{ id: 100, pts: [1, 2], name: '', nameSub: '', color: '', type: 0 }],
      cvsSize: [200, 200],
      textTags: [],
      config: {},
      meta: {},
    }
    const result = normalizeSave(existing) as Save
    expect(result.points[0].turnRadiusPerLine).toEqual({ 100: { corner: 50 } })
    expect(result.points[1].turnRadiusPerLine).toBeUndefined()
    expect(result.points[0].runningDirPerLine).toEqual({ 100: 1 })
    expect(result.points[1].runningDirPerLine).toBeUndefined()
    expect(result.points[0].staNumberPerLine).toEqual({ 100: '01' })
    expect(result.points[1].staNumberPerLine).toBeUndefined()
    expect(result.points[0].staNumberSkipPerLine).toEqual({ 100: true })
    expect(result.points[1].staNumberSkipPerLine).toBeUndefined()
  })
})
