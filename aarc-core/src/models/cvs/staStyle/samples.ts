// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { ControlPointDir, ControlPointLinkType, ControlPointSta, LineType } from "aarc-core/models/save"
import {
    StaClusterInfo, StaLinkInfo, StaPaint, StaPalette, StaPointInfo,
    StaRelatedLineInfo, StaRenderFrameContext
} from "./types"

/**
 * 车站样式共享样例库（2026-10-24，docs/diy-sta-style/ai-authoring.md 第一步）：
 * preview.ts（UserFile 缩略图）、样式 lab（headless 校验）、画廊页（人类目检）
 * 共用同一份样例数据与 paint 解析器，避免多份 mock 各自漂移。
 * 数据全部确定性（固定 palette/线路色/几何）：同一脚本每次产出相同结果，
 * 缩略图 md5 稳定（不产生垃圾文件），lab 断言可复现。
 */

/** 固定 palette（含默认配置色值与原写死的魔数） */
export const staStyleSamplePalette: StaPalette = {
    bg: '#ffffff',
    mark: '#999999',
    markActive: '#000000',
    staFill: '#ffffff',
    exchange: '#999999',
    linkMark: '#cccccc',
    staSize: 10,
    staLineWidth: 4,
    bareSize: 12,
    bareLineWidth: 3,
    lineWidth: 14,
    nameFont: { fontSize: 26, font: '', weight: '', style: '', color: '#000000' },
    nameSubFont: { fontSize: 18, font: '', weight: '', style: '', color: '#888888' }
}

/** 样例线路的基础色（line ref 解析目标，固定） */
export const staStyleSampleLineColors: Record<number, string> = {
    1: '#3399FF',
    2: '#E8503F',
    3: '#43A047',
    4: '#F9A825'
}

/** 样例线路：1=主线蓝 / 2=主线红 / 3=支线绿(parent=1) / 4=锁定黄 */
export function sampleLineInfo(lineId: number, over?: Partial<StaRelatedLineInfo>): StaRelatedLineInfo {
    const base: StaRelatedLineInfo = {
        id: lineId,
        type: LineType.common,
        locked: false,
        color: { base: staStyleSampleLineColors[lineId], ref: { $colorRef: 'line', lineId } }
    }
    if (lineId === 3)
        base.parent = 1
    if (lineId === 4)
        base.locked = true
    return { ...base, ...over }
}

/** 样例点工厂：默认"线路 1 上的普通竖向车站"，用 over 覆盖出各种场景 */
export function samplePointInfo(id: number, over?: Partial<StaPointInfo>): StaPointInfo {
    return {
        id,
        pos: [0, 0],
        dir: ControlPointDir.vertical,
        free: false,
        sta: ControlPointSta.sta,
        size: 1,
        relatedLines: [sampleLineInfo(1)],
        active: false,
        ...over
    }
}

/** 样例团工厂：默认"两点换乘团（六边形轮廓）"，用 over 覆盖出各种场景 */
export function sampleClusterInfo(over?: Partial<StaClusterInfo>): StaClusterInfo {
    return {
        pts: [samplePointInfo(2, { pos: [11, -5] }), samplePointInfo(3, { pos: [11, 5], relatedLines: [sampleLineInfo(2)] })],
        outline: [[3, -9], [19, -9], [22, 0], [19, 9], [3, 9], [0, 0]],
        maxStaSize: 1,
        isFromLink: false,
        bbox: [0, -9, 22, 9],
        ill: false,
        ...over
    }
}

/** 样例链接工厂：默认"两车站间的粗换乘通道"，用 over 覆盖出各种场景 */
export function sampleLinkInfo(over?: Partial<StaLinkInfo>): StaLinkInfo {
    return {
        endIds: [1, 2],
        pts: [[-20, 0], [20, 0]],
        type: ControlPointLinkType.fat,
        sizeRatio: 1,
        staEnds: [true, true],
        endSizes: [1, 1],
        active: false,
        ...over
    }
}

/** 样例帧工厂：默认"非导出、非透明模式 + 固定 palette" */
export function sampleFrame(over?: Partial<StaRenderFrameContext>): StaRenderFrameContext {
    return { exporting: false, transparentMode: false, palette: staStyleSamplePalette, ...over }
}

/** 样例 paint 解析器：line ref 取固定基础色，palette ref 取固定 palette（无淡化） */
export function resolveStaStyleSamplePaint(paint: StaPaint): string {
    if (typeof paint === 'string')
        return paint
    if (paint.$colorRef === 'line')
        return staStyleSampleLineColors[paint.lineId] ?? staStyleSamplePalette.mark
    return staStyleSamplePalette[paint.key]
}

/** 命名场景：lab 逐场景报错、画廊页/PNG 标注用；name 用英文（node 端缺 CJK 字体也能渲染） */
export interface StaStyleSampleScenario<T> {
    name: string
    info: T
}

// ===== 缩略图样例（preview.ts 用；取值必须与历史一致，否则既有缩略图语义变化）=====

export const previewSamplePoints: StaPointInfo[] = [samplePointInfo(1, { pos: [-13, 0] })]
export const previewSampleClusters: StaClusterInfo[] = [sampleClusterInfo()]

// ===== lab/画廊页样例集（点/团/链接全覆盖；位置拉开便于画廊排布）=====

/** 点场景：dir / free / sta / size / active / 无线路 / 多线 / 支线 / 锁定 / 切线 / 站名 */
export const staStyleSamplePointScenarios: StaStyleSampleScenario<StaPointInfo>[] = [
    { name: 'base', info: samplePointInfo(1) },                                                   // 基准
    { name: 'dir-incline', info: samplePointInfo(2, { pos: [30, 0], dir: ControlPointDir.incline }) }, // 斜向
    { name: 'free', info: samplePointInfo(3, { pos: [60, 0], free: true }) },                     // free 点
    { name: 'sta-plain', info: samplePointInfo(4, { pos: [90, 0], sta: ControlPointSta.plain }) }, // 非车站
    { name: 'size-2.5', info: samplePointInfo(5, { pos: [120, 0], size: 2.5 }) },                 // 大尺寸
    { name: 'active', info: samplePointInfo(6, { pos: [150, 0], active: true }) },                // active（编辑器内宿主兜底，lab 仍直接调用脚本）
    { name: 'no-line', info: samplePointInfo(7, { pos: [180, 0], relatedLines: [] }) },           // 无线路
    { name: 'multi-line', info: samplePointInfo(8, { pos: [210, 0], relatedLines: [sampleLineInfo(1), sampleLineInfo(2)] }) }, // 多线换乘
    { name: 'branch-line', info: samplePointInfo(9, { pos: [240, 0], relatedLines: [sampleLineInfo(3)] }) }, // 支线（parent=1）
    { name: 'locked-line', info: samplePointInfo(10, { pos: [270, 0], relatedLines: [sampleLineInfo(4)] }) }, // 锁定线路
    { name: 'tangent', info: samplePointInfo(11, {                                                // 有切线
        pos: [300, 0],
        relatedLines: [sampleLineInfo(1, { tangent: { prev: [-1, 0], next: [0.7071, 0.7071] } })]
    }) },
    { name: 'with-name', info: samplePointInfo(12, {                                              // 有站名
        pos: [330, 0], name: '示例站', nameS: 'Example', nameP: [1, 1], nameNormal: [0, 1]
    }) }
]
export const staStyleSamplePoints: StaPointInfo[] = staStyleSamplePointScenarios.map(s => s.info)

/** 团场景：普通 / ill 退化 / isFromLink（含 linkMark 槽） */
export const staStyleSampleClusterScenarios: StaStyleSampleScenario<StaClusterInfo>[] = [
    { name: 'normal', info: sampleClusterInfo() },
    { name: 'ill', info: sampleClusterInfo({
        pts: [samplePointInfo(1)],
        outline: [[0, 0]],
        bbox: [0, 0, 0, 0],
        ill: true
    }) },
    { name: 'from-link', info: sampleClusterInfo({ isFromLink: true }) }
]
export const staStyleSampleClusters: StaClusterInfo[] = staStyleSampleClusterScenarios.map(s => s.info)

/** 链接场景：fat / thin / dot / dotCover / cluster / active 端点 */
export const staStyleSampleLinkScenarios: StaStyleSampleScenario<StaLinkInfo>[] = [
    { name: 'fat', info: sampleLinkInfo() },
    { name: 'thin', info: sampleLinkInfo({ endIds: [3, 4], type: ControlPointLinkType.thin }) },
    { name: 'dot', info: sampleLinkInfo({ endIds: [5, 6], type: ControlPointLinkType.dot, staEnds: [true, false] }) },
    { name: 'dot-cover', info: sampleLinkInfo({ endIds: [7, 8], type: ControlPointLinkType.dotCover }) },
    { name: 'cluster', info: sampleLinkInfo({ endIds: [9, 10], type: ControlPointLinkType.cluster }) },
    { name: 'active-end', info: sampleLinkInfo({ endIds: [11, 12], type: ControlPointLinkType.fat, active: true }) }
]
export const staStyleSampleLinks: StaLinkInfo[] = staStyleSampleLinkScenarios.map(s => s.info)

/** 帧场景：普通 / 透明模式 / 导出 */
export const staStyleSampleFrames = {
    normal: sampleFrame(),
    transparent: sampleFrame({ transparentMode: true }),
    exporting: sampleFrame({ exporting: true })
}
