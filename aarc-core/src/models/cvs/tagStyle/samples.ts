// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { createPinia, getActivePinia, setActivePinia } from "pinia"
import { LineType, Save, TextTag } from "aarc-core/models/save"
import { ConfigInSave } from "aarc-core/models/config"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { CvsContext } from "../common/cvsContext"
import { RecCanvasExecutor } from "../recordCanvas/adapters"
import { defaultTagStyle } from "./defaultTagStyle"
import { resolveTagPaint } from "./paintResolver"
import { TagInfo, TagPalette, TagPaint, TagRenderFrameContext } from "./types"

/**
 * 文字标签样式共享样例库（2026-10-29，批次 E，docs/diy-tag-style/README.md §6）：
 * 样式 lab（headless 校验）、画廊页（人类目检）共用同一份样例数据与 paint
 * 解析器（对标 staStyle/samples.ts）。数据全部确定性（固定 palette/线路色/
 * 几何）：同一脚本每次产出相同结果，lab 断言可复现。
 *
 * palette 取值与 configStore 默认 config 逐键一致（defer 兜底渲染在临时 pinia
 * 默认 config 下进行，两处所见相同）。
 */

/** 固定 palette（= configStore 默认 config 的 textTag* 键快照） */
export const tagStyleSamplePalette: TagPalette = {
    bgColor: '#ffffff',
    lineWidth: 14,
    textTagFont: '',
    textTagFontStyle: '',
    textTagFontWeight: '',
    textTagFontSizeBase: 30,
    textTagFontColorHex: '#333333',
    textTagRowHeightBase: 34,
    textTagSubFont: '',
    textTagSubFontStyle: '',
    textTagSubFontWeight: '',
    textTagSubFontSizeBase: 16,
    textTagSubFontColorHex: '#999999',
    textTagSubRowHeightBase: 18,
    textTagPlain: {},
    textTagForLine: {},
    textTagForTerrain: {},
    textTagCarpet: true,
    textTagCarpetWidth: 1,
    textTagCarpetOpacity: 1,
    textTagForLineDropCap: true,
    textTagForLineDropCapDetect: 'classic'
}

/** 样例线路的基础色（line ref 解析目标，固定） */
export const tagStyleSampleLineColors: Record<number, string> = {
    1: '#3399FF',
    2: '#8D6E63',
    3: '#43A047'
}
/** 样例线路的标签文字色（lineText ref 解析目标，固定） */
export const tagStyleSampleLineTextColors: Record<number, string> = {
    1: '#FFFFFF',
    2: '#FFFFFF',
    3: '#FFD600'
}

/** 样例帧工厂：默认"非导出 + 固定 palette" */
export function sampleTagFrame(over?: Partial<TagRenderFrameContext>): TagRenderFrameContext {
    return { exporting: false, palette: tagStyleSamplePalette, ...over }
}

/** 帧场景：普通 / 导出 */
export const tagStyleSampleFrames = {
    normal: sampleTagFrame(),
    exporting: sampleTagFrame({ exporting: true })
}

/** 样例 paint 解析器：palette ref 取固定 palette；line/lineText ref 优先按场景
 * forLine 解析（当前实际色快照，含淡化灰），无场景信息时回退固定色表 */
export function resolveTagStyleSamplePaint(paint: TagPaint, info?: TagInfo): string {
    if (typeof paint === 'string')
        return paint
    const forLine = info?.forLine
    if (paint.$colorRef === 'line')
        return (forLine && forLine.lineId === paint.lineId ? forLine.color : undefined)
            ?? tagStyleSampleLineColors[paint.lineId] ?? '#999999'
    if (paint.$colorRef === 'lineText') {
        //与生产 lineText 决议对齐：淡化→白，否则 tagTextColor ?? 反色二值（色表即固定反色结果）
        if (forLine && forLine.lineId === paint.lineId) {
            if (forLine.downplayed)
                return '#FFFFFF'
            return forLine.tagTextColor ?? tagStyleSampleLineTextColors[paint.lineId] ?? '#FFFFFF'
        }
        return tagStyleSampleLineTextColors[paint.lineId] ?? '#FFFFFF'
    }
    return tagStyleSamplePalette[paint.key]
}

/** 绑定场景信息的解析器工厂（回放器按 (paint) => string 引用，避免逐调用点包 lambda 丢泛型） */
export function resolveTagStyleSamplePaintFor(info?: TagInfo): (paint: TagPaint) => string {
    return (paint) => resolveTagStyleSamplePaint(paint, info)
}

/** 样例标签工厂：默认"纯文本标签"，用 tagOver/extra 覆盖出各种场景 */
export function sampleTagInfo(id: number, tagOver?: Partial<TextTag>,
    extra?: { forLine?: TagInfo['forLine'], icon?: TagInfo['icon'], active?: boolean }): TagInfo {
    return {
        tag: { id, pos: [0, 0], ...tagOver },
        active: extra?.active ?? false,
        forLine: extra?.forLine,
        icon: extra?.icon
    }
}

/** 命名场景：lab 逐场景报错、画廊页/PNG 标注用；name 用英文（node 端缺 CJK 字体也能渲染） */
export interface TagStyleSampleScenario {
    name: string
    info: TagInfo
}

// ===== lab/画廊页样例集（位置拉开便于画廊排布）=====

export const tagStyleSampleScenarios: TagStyleSampleScenario[] = [
    { name: 'base', info: sampleTagInfo(1, { pos: [0, 0], text: '示例站' }) },
    { name: 'main-sub', info: sampleTagInfo(2, { pos: [150, 0], text: '示例站', textS: 'Example' }) },
    { name: 'op-override', info: sampleTagInfo(3, { pos: [300, 0], text: '示例站', textS: 'Example',
        textOp: { size: 2, color: '#C2185B', weight: 'bold' },
        textSOp: { size: 1, color: '#00796B' } }) },
    { name: 'anchored', info: sampleTagInfo(4, { pos: [450, 0], text: '示例站', textS: 'Example',
        anchorX: -1, anchorY: -1 }) },
    { name: 'rotated', info: sampleTagInfo(5, { pos: [600, 0], text: '示例站', textS: 'Example',
        angle: 0.5 }) },
    { name: 'translucent', info: sampleTagInfo(6, { pos: [750, 0], text: '示例站', textS: 'Example',
        opacity: 0.5 }) },
    { name: 'carpet-off', info: sampleTagInfo(7, { pos: [900, 0], text: '示例站', textS: 'Example',
        carpet: false }) },
    { name: 'width-wrap', info: sampleTagInfo(8, { pos: [1050, 0], text: '一段比较长的文本用来演示换行',
        width: 90 }) },
    { name: 'forline-common', info: sampleTagInfo(9, { pos: [0, 120], forId: 1 },
        { forLine: { lineId: 1, lineType: LineType.common, color: tagStyleSampleLineColors[1],
            downplayed: false, name: '示例线', nameSub: 'Example Line' } }) },
    { name: 'forline-text', info: sampleTagInfo(10, { pos: [200, 120], forId: 1, text: '自定义文本', textS: 'Custom' },
        { forLine: { lineId: 1, lineType: LineType.common, color: tagStyleSampleLineColors[1],
            downplayed: false, name: '示例线', nameSub: 'Example Line' } }) },
    { name: 'forline-terrain', info: sampleTagInfo(11, { pos: [400, 120], forId: 2 },
        { forLine: { lineId: 2, lineType: LineType.terrain, color: tagStyleSampleLineColors[2],
            downplayed: false, name: '示例地形', nameSub: 'Terrain' } }) },
    { name: 'forline-downplayed', info: sampleTagInfo(12, { pos: [600, 120], forId: 1 },
        { forLine: { lineId: 1, lineType: LineType.common, color: '#CCCCCC',
            downplayed: true, name: '示例线', nameSub: 'Example Line' } }) },
    { name: 'forline-textcolor', info: sampleTagInfo(13, { pos: [800, 120], forId: 3 },
        { forLine: { lineId: 3, lineType: LineType.common, color: tagStyleSampleLineColors[3],
            downplayed: false, tagTextColor: '#FFD600', name: '示例线B', nameSub: 'Line B' } }) },
    { name: 'icon-pending', info: sampleTagInfo(14, { pos: [1000, 120], text: '示例站', icon: 1 },
        { icon: { iconId: 1, width: 50, ready: false } }) },
    { name: 'active', info: sampleTagInfo(15, { pos: [1150, 120], text: '示例站', textS: 'Example' },
        { active: true }) }  // active：编辑器内宿主兜底不调用脚本，lab 仍直接调用（预期差异）
]
export const tagStyleSampleInfos: TagInfo[] = tagStyleSampleScenarios.map(s => s.info)

// ===== defer 兜底渲染（画廊/lab 用；defaultTagStyle 依赖 raw 逃生门，无法离线录制）=====

/**
 * 样例宿主环境：临时 pinia + 合成存档（样例线路 1 普通蓝 / 2 地形 / 3 普通绿带
 * tagTextColor），供 defer 单元以 default 样式当帧绘制（= 编辑器实际所见）。
 * 已知差异：forline-downplayed 场景的线路在合成存档中并非淡化态，defer 兜底
 * 显示非淡化 default（仅影响画廊展示，不影响 lab 校验）。
 */
export function runWithTagStyleSampleStores<T>(fn: () => T): T {
    const prev = getActivePinia()
    setActivePinia(createPinia())
    try {
        const saveStore = useSaveStore()
        saveStore.save = {
            idIncre: 100,
            points: [],
            lines: [
                { id: 1, pts: [], name: '示例线', nameSub: 'Example Line',
                    color: tagStyleSampleLineColors[1], type: LineType.common },
                { id: 2, pts: [], name: '示例地形', nameSub: 'Terrain',
                    color: tagStyleSampleLineColors[2], type: LineType.terrain },
                { id: 3, pts: [], name: '示例线B', nameSub: 'Line B',
                    color: tagStyleSampleLineColors[3], type: LineType.common,
                    tagTextColor: '#FFD600' }
            ],
            textTags: [],
            cvsSize: [0, 0],
            config: {} as ConfigInSave,
            meta: {}
        } as Save
        return fn()
    } finally {
        if (prev)
            setActivePinia(prev)
    }
}

/** defer 单元兜底：以 default 样式当帧直画（临时 pinia 样例宿主环境） */
export function drawTagSampleFallback(info: TagInfo, cvs: CvsContext) {
    runWithTagStyleSampleStores(() => {
        defaultTagStyle.drawTag(info, new RecCanvasExecutor(cvs, resolveTagPaint), sampleTagFrame())
    })
}
