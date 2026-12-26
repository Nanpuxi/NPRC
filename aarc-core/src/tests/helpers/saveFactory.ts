// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Line, Save, StyleSlice, TimeSlice, LineStyle, LineTimeInfo, ControlPoint, ControlPointDir, ControlPointSta } from 'aarc-core/models/save'
import { configDefault } from 'aarc-core/models/stores/configStore'
import rfdc from 'rfdc'

const deepClone = rfdc()

let idCounter = 1

export function resetIdCounter() {
  idCounter = 1
}

export function nextId(): number {
  return idCounter++
}

export function createPoint(id: number, name?: string): ControlPoint {
  return {
    id,
    pos: [id * 10, id * 10],
    dir: ControlPointDir.vertical,
    sta: ControlPointSta.sta,
    name
  }
}

export function createLine(pts: number[], overrides?: Partial<Line>): Line {
  return {
    id: nextId(),
    pts,
    name: '测试线路',
    nameSub: '',
    color: '#ff0000',
    type: 0 as const,
    ...overrides
  }
}

export function createStyleSlice(overrides: Partial<StyleSlice> & { line: number; fromPt: number; toPt: number; style: number }): StyleSlice {
  return {
    id: nextId(),
    ...overrides
  }
}

export function createTimeSlice(overrides: Partial<TimeSlice> & { line: number; fromPt: number; toPt: number; time: LineTimeInfo }): TimeSlice {
  return {
    id: nextId(),
    ...overrides
  }
}

export function createLineStyle(id: number, name?: string): LineStyle {
  return {
    id,
    name: name || `样式${id}`,
    layers: [{ color: '#000000' }]
  }
}

export function createEmptySave(overrides?: Partial<Save>): Save {
  return {
    idIncre: 1000,
    points: [],
    lines: [],
    textTags: [],
    cvsSize: [1000, 1000],
    config: deepClone(configDefault),
    meta: {},
    ...overrides
  }
}
