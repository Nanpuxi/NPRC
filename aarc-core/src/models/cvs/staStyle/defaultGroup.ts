// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { LineGroup, LineType } from "aarc-core/models/save"
import { DefaultLineGroupStyle } from "aarc-core/models/config"

/**
 * 默认分组（未指派线路组的线路所属）的组级样式包装（2026-11-11）：
 * 设置存于 Config.lineGroupDefault（defaultGroup.ts 之外的唯一事实来源），
 * 本模块把它 duck 成 LineGroup——归属竞争（owner.ts）、级联预览（cascadeDescribe）、
 * 链/参数编辑器（StaStyleChainEditor / StaStyleUnitParamsEditor）因此零特殊
 * 分支复用组级管线。duck 出的 id 恒为 0（真实组 id 取自 idIncre，从 1 起，不冲突），
 * 且不进 save.lineGroups——不参与排序/侧栏分组筛选/导出分组选择。
 *
 * 字段读写经 getter/setter 委托给设置对象，并按设置对象身份缓存一个包装：
 * 级联 memo（owner.ts 逐点签名、cascadeRuntime 引用比对）依赖"同一设置对象
 * 永远得到同一包装、且包装字段引用随设置对象当前值走"，此处两者都满足
 * （设置对象整体替换时配置读档会重建，旧包装随 WeakMap 键回收）。
 */

export const DEFAULT_LINE_GROUP_ID = 0

const wrapperCache = new WeakMap<DefaultLineGroupStyle, LineGroup>()

/** Config.lineGroupDefault → LineGroup 包装；设置对象缺省（undefined）时返回 undefined */
export function defaultLineGroupOf(style: DefaultLineGroupStyle | undefined): LineGroup | undefined {
    if(!style)
        return undefined
    let w = wrapperCache.get(style)
    if(!w){
        w = {
            id: DEFAULT_LINE_GROUP_ID,
            name: '默认分组',
            lineType: LineType.common,
        }
        for(const k of ['staStyleChain', 'staStyleChainScopes', 'staStyleChainSpread',
            'staStylePriority', 'staStyleParams', 'tagStyleChain', 'tagStyleParams'] as const){
            Object.defineProperty(w, k, {
                enumerable: true,
                configurable: true,
                get: () => style[k],
                set: (v) => { (style as Record<string, unknown>)[k] = v },
            })
        }
        wrapperCache.set(style, w)
    }
    return w
}
