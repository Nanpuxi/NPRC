// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { TextTag } from "aarc-core/models/save"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useLineStateStore } from "aarc-core/models/stores/saveDerived/state/lineStateStore"
import { useIconStore } from "aarc-core/models/stores/iconStore"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { stripStyleParamValues, StyleParamValues } from "../recordCanvas/params"
import { mergeLeveledTagStyleParams } from "./owner"
import { TagForLineContext, TagIconContext, TagInfo, TagPalette, TagRenderFrameContext, TagStyle } from "./types"

/**
 * TagInfo 收集与录制签名（docs/diy-tag-style/README.md §3.1/§3.5，批次 B）。
 *
 * 签名原则（staStyle 的教训）：必须覆盖样式可能消费的全部输入，宁全勿缺——
 * tag 数量少，签名成本低。签名内容：
 * - tag 全部外观字段（stripTagInfo 逐字段拷贝；sunken/zIndex 是 worker 的
 *   过滤/排序输入、不影响单条录制内容，不进签名；pinyinConvertPreset 只服务
 *   编辑时的转换写入，不参与渲染，不进签名；tagStyleParams 是样式参数的
 *   单元级原始覆盖，进签名，2026-11）
 * - forLine 上下文（lineId/线型分支 + 烘焙颜色/淡化态/tagTextColor/线路名
 *   回退文本；批次 C 沙箱化后颜色改走 TagColorRef 引用、移出签名）
 * - icon 上下文（iconId/钳制宽度/就绪态/原始尺寸：加载完成后下次渲染签名
 *   失配自动重录，与直绘时代同语义）
 * - 相关 config 键（getTagPalette 帧级 palette，即 default 样式消费的全部
 *   textTag* 键 + bgColor/lineWidth）与 frame.exporting
 * - 样式身份（style.id + recVersion：切换样式/沙箱录制到达均触发重录）
 *
 * active 不进签名：active 标签当帧取最近录制 + pos 平移重放、不读不写签名
 * 缓存（见 recCache.renderActiveWithStyle）。
 */

/** 收集单条标签的渲染输入（仅非 default 样式的缓存路径调用；default 直画零开销） */
export function collectTagInfo(t: TextTag, active: boolean): TagInfo {
    const saveStore = useSaveStore()
    const info: TagInfo = { tag: t, active }
    // 样式参数单元级预合并（2026-12-09 修复，对标 staStyle collectPointInfo）：
    // 标签 ?? 归属线路 ?? 归属线路组；外层签名与沙箱内部决议共用本字段，
    // 线/组级参数由此实际到达沙箱脚本（此前仅外层签名可见，脚本拿不到值）
    const mergedParams = mergeLeveledTagStyleParams(t)
    if(mergedParams)
        info.styleParams = mergedParams
    if(t.forId){
        const line = saveStore.getLineById(t.forId)
        if(line){
            const lineStateStore = useLineStateStore()
            const forLine: TagForLineContext = {
                lineId: line.id,
                lineType: line.type,
                color: lineStateStore.getLineTagActualColor(line),
                downplayed: lineStateStore.isLineTagDownplayed(line.id),
                tagTextColor: line.tagTextColor,
                name: line.name,
                nameSub: line.nameSub
            }
            info.forLine = forLine
        }
    }
    if(t.icon !== undefined){
        const icon = saveStore.save?.textTagIcons?.find(x => x.id === t.icon)
        if(icon){
            const idata = useIconStore().getDataByIconId(icon.id)
            let width = t.iconWidth ?? icon.width ?? 50
            if(width < 10)
                width = 10
            const ready = idata?.status === 'loaded' && !!idata.naturalWidth && !!idata.naturalHeight
            const iconCtx: TagIconContext = { iconId: icon.id, width, ready }
            if(ready){
                iconCtx.naturalWidth = idata!.naturalWidth
                iconCtx.naturalHeight = idata!.naturalHeight
            }
            info.icon = iconCtx
        }
    }
    return info
}

/**
 * 转成可结构化克隆的纯数据（经 postMessage 送入沙箱，响应式 Proxy 无法克隆；
 * 对标 staStyle/sandboxHost.ts stripPointInfo）：逐字段拷贝摊平。
 * 形状与宿主侧 TagInfo 一致（tag/active/forLine/icon），沙箱脚本与进程内
 * 样式面对同一输入结构
 */
export function stripTagInfo(info: TagInfo){
    const t = info.tag
    return {
        tag: {
            id: t.id,
            pos: [t.pos[0], t.pos[1]],
            forId: t.forId,
            text: t.text,
            textS: t.textS,
            textOp: t.textOp ? { ...t.textOp } : undefined,
            textSOp: t.textSOp ? { ...t.textSOp } : undefined,
            padding: t.padding,
            textAlign: t.textAlign,
            width: t.width,
            anchorX: t.anchorX,
            anchorY: t.anchorY,
            dropCap: t.dropCap,
            dropCapLength: t.dropCapLength,
            icon: t.icon,
            iconWidth: t.iconWidth,
            opacity: t.opacity,
            angle: t.angle,
            carpet: t.carpet,
            carpetWidth: t.carpetWidth,
            carpetOpacity: t.carpetOpacity,
            // 样式参数单元级原始覆盖（2026-11，diy-style-params）：进签名，
            // 变化自动失效重录；脚本收到的决议值经 drawTag 的 params 参数传入
            tagStyleParams: stripStyleParamValues(t.tagStyleParams)
        },
        active: info.active,
        // 单元级预合并参数（标签 ?? 线 ?? 组）：进签名，线/组级参数变化自动失效重录
        styleParams: info.styleParams ? stripStyleParamValues(info.styleParams) : undefined,
        forLine: info.forLine ? { ...info.forLine } : undefined,
        icon: info.icon ? { ...info.icon } : undefined
    }
}

/**
 * 帧级 palette：tag 渲染相关的 config 键快照（对账 defaultTagStyle 消费清单）。
 * 对象键（textTagPlain/textTagForLine/textTagForTerrain）必须浅拷贝成纯数据——
 * config 是响应式对象，直接引用会把 Proxy 带进 frame，postMessage 结构化克隆失败。
 * 浅拷贝依赖 TextTagPerTypeGlobalConfig 保持扁平（约束写在该类型定义处）；
 * 若它新增嵌套字段，这里必须改深拷贝
 */
export function getTagPalette(): TagPalette {
    const c = useConfigStore().config
    return {
        bgColor: c.bgColor,
        lineWidth: c.lineWidth,
        textTagFont: c.textTagFont,
        textTagFontStyle: c.textTagFontStyle,
        textTagFontWeight: c.textTagFontWeight,
        textTagFontSizeBase: c.textTagFontSizeBase,
        textTagFontColorHex: c.textTagFontColorHex,
        textTagRowHeightBase: c.textTagRowHeightBase,
        textTagSubFont: c.textTagSubFont,
        textTagSubFontStyle: c.textTagSubFontStyle,
        textTagSubFontWeight: c.textTagSubFontWeight,
        textTagSubFontSizeBase: c.textTagSubFontSizeBase,
        textTagSubFontColorHex: c.textTagSubFontColorHex,
        textTagSubRowHeightBase: c.textTagSubRowHeightBase,
        textTagPlain: { ...c.textTagPlain },
        textTagForLine: { ...c.textTagForLine },
        textTagForTerrain: { ...c.textTagForTerrain },
        textTagCarpet: c.textTagCarpet,
        textTagCarpetWidth: c.textTagCarpetWidth,
        textTagCarpetOpacity: c.textTagCarpetOpacity,
        textTagForLineDropCap: c.textTagForLineDropCap,
        textTagForLineDropCapDetect: c.textTagForLineDropCapDetect
    }
}

/**
 * per-tag 录制签名：签名一致 = 录制可复用；任一输入变化 = 重录。
 * 组成：stripped info（tag 外观 + forLine/icon 上下文）+ palette（config 键）
 * + frame.exporting + 样式身份（id + recVersion）
 * + 链各级样式的决议参数（2026-11，diy-style-params：参数是录制输入，
 *   任一子样式的参数变化都须重录；chain.ts 的 resolveTagChainParams 计算）
 */
export function tagStamp(info: TagInfo, style: TagStyle, frame: TagRenderFrameContext, params: StyleParamValues[]): string {
    return JSON.stringify([stripTagInfo(info), frame.palette, frame.exporting, style.id, style.recVersion ?? 0, params])
}

/**
 * info 级签名（不含 frame/样式）：meta 缓存与链认领探针的新鲜度口径
 * （meta(info) 无 frame 参数，对标 staStyle 的 pointMetaStamp）。
 * 含本样式的决议参数（2026-11，diy-style-params：meta 也接收 params，
 * 参数变化须使 meta 缓存/认领探针失效）
 */
export function tagInfoStamp(info: TagInfo, params: StyleParamValues): string {
    return JSON.stringify([stripTagInfo(info), params])
}
