// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore"
import { useColorProcStore } from "aarc-core/models/stores/utils/colorProcStore"
import { TagPalette, TagPaintResolver } from "./types"

/**
 * TagPaint 解析器（回放/执行时把画笔解析为具体色值，docs/diy-tag-style/README.md §3.2）。
 * 字符串色值原样返回；TagColorRef 逐帧解析（录制不冻结，颜色/淡化变化无需重录）：
 * - line：getLineTagActualColor（含淡化）
 * - lineText：default 样式的文字色决议——淡化→白色，否则 tagTextColor ?? 反色二值
 * - palette：帧级 palette 的颜色键快照
 * 线路缺失（forId 孤儿/已删除）回退黑色。
 */

/** 逐帧构建解析器（palette 为当帧快照；线路状态逐次读取最新） */
export function createTagPaintResolver(palette: TagPalette): TagPaintResolver {
    const saveStore = useSaveStore()
    const lineStateStore = useLineStateStore()
    const colorProcStore = useColorProcStore()
    return (paint) => {
        if(typeof paint === 'string')
            return paint
        if(paint.$colorRef === 'palette'){
            const v = palette[paint.key]
            return typeof v === 'string' ? v : '#000000'
        }
        const line = saveStore.getLineById(paint.lineId)
        if(!line)
            return '#000000'
        const color = lineStateStore.getLineTagActualColor(line)
        if(paint.$colorRef === 'line')
            return color
        //lineText：与 defaultTagStyle 的文字色决议逐字对齐
        if(lineStateStore.isLineTagDownplayed(line.id))
            return 'white'
        return line.tagTextColor ?? colorProcStore.colorProcInvBinary.convert(color)
    }
}

/** 无 palette 场景的简易解析器（内置 default 路径只产字符串，理论上遇不到引用） */
export const resolveTagPaint: TagPaintResolver = (paint) => {
    if(typeof paint === 'string')
        return paint
    return '#000000'
}
