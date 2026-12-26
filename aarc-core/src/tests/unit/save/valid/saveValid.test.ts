// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { ensureValidCvsSize, minCvsSide } from 'aarc-core/models/save/valid/cvsSize'
import { ensureValidIdIncre } from 'aarc-core/models/save/valid/idIncre'
import { Save } from 'aarc-core/models/save'

describe('ensureValidCvsSize', () => {
  it('尺寸正常时不应修改', () => {
    const save = { cvsSize: [500, 600] } as Save
    ensureValidCvsSize(save)
    expect(save.cvsSize).toEqual([500, 600])
  })

  it('宽度小于最小值时应被限制', () => {
    const save = { cvsSize: [50, 600] } as Save
    ensureValidCvsSize(save)
    expect(save.cvsSize[0]).toBe(minCvsSide)
    expect(save.cvsSize[1]).toBe(600)
  })

  it('高度小于最小值时应被限制', () => {
    const save = { cvsSize: [500, 50] } as Save
    ensureValidCvsSize(save)
    expect(save.cvsSize[0]).toBe(500)
    expect(save.cvsSize[1]).toBe(minCvsSide)
  })

  it('宽高都小于最小值时都应被限制', () => {
    const save = { cvsSize: [10, 20] } as Save
    ensureValidCvsSize(save)
    expect(save.cvsSize[0]).toBe(minCvsSide)
    expect(save.cvsSize[1]).toBe(minCvsSide)
  })
})

describe('ensureValidIdIncre', () => {
  it('idIncre 正确时不应修改', () => {
    const save = {
      idIncre: 5,
      points: [{ id: 1 }, { id: 3 }],
      lines: [{ id: 2 }]
    } as any
    ensureValidIdIncre(save)
    expect(save.idIncre).toBe(5)
  })

  it('idIncre 小于最大 id+1 时应修复', () => {
    const save = {
      idIncre: 2,
      points: [{ id: 1 }, { id: 10 }],
      lines: [{ id: 5 }]
    } as any
    ensureValidIdIncre(save)
    expect(save.idIncre).toBe(11)
  })

  it('空数组时应保持 idIncre 不变', () => {
    const save = {
      idIncre: 1,
      points: [],
      lines: []
    } as any
    ensureValidIdIncre(save)
    expect(save.idIncre).toBe(1)
  })

  it('idIncre 为 0 且没有元素时应设为 1', () => {
    const save = {
      idIncre: 0,
      points: [],
      lines: []
    } as any
    ensureValidIdIncre(save)
    expect(save.idIncre).toBe(1)
  })

  it('应遍历所有数组类型的属性查找最大 id', () => {
    const save = {
      idIncre: 1,
      points: [{ id: 1 }],
      lines: [{ id: 2 }],
      textTags: [{ id: 100 }],
      lineStyles: [{ id: 50 }]
    } as any
    ensureValidIdIncre(save)
    expect(save.idIncre).toBe(101)
  })
})
