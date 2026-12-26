// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { LineType, TextTag } from "aarc-core/models/save"
import { TextTagPerTypeGlobalConfig } from "aarc-core/models/config"
import { Coord } from "aarc-core/models/coord"
import { RecCanvas, RecPaintResolver } from "../recordCanvas/types"
import { StyleParamDecl, StyleParamValues } from "../recordCanvas/params"

/**
 * 文字标签样式（tagStyle）的类型定义（docs/diy-tag-style/README.md §3）。
 * 架构与 staStyle 同构：样式面对受限 canvas 子集（TagCanvas = 录制画布机制层的
 * RecCanvas 特化），内置样式经执行适配器直连 CvsContext，沙箱样式
 * （sandboxHost.ts，2026-10-29 批次 C）录制指令列表后由宿主回放。
 *
 * 批次 A（2026-10-28）：行为不变拆分（defaultTagStyle = 原 worker 逐行移植）。
 * 批次 B（2026-10-29）：per-tag 签名 + 录制缓存（collect.ts/recCache.ts）。
 * 批次 C（2026-10-29）：沙箱接线 + 校验器 + 样式链（config.tagStyleChain）+
 * ColorRef 逐帧解析 + rect 登记桥（TagMeta.hitRect）。
 */

/**
 * 颜色引用（回放器逐帧解析，docs §3.2）：tag 的线路上下文最多一条（forId），
 * 无 span 侧/clusterRule 聚合问题，故较 staStyle 的 ColorRef 砍掉了
 * side/atPt/clusterRule。内置 default 样式只产出字符串色值，引用供沙箱样式使用
 */
export type TagColorRef =
    /** 线路标签实际色（getLineTagActualColor，含淡化），逐帧解析不冻结 */
    { $colorRef: 'line', lineId: number }
    /**
     * 线路标签文字色（开放问题 1 的建议 b）：淡化→白色，否则
     * line.tagTextColor ?? 反色二值——default 样式的文字色决议语义，
     * 逐帧解析（淡化状态变化不触发重录）
     */
    | { $colorRef: 'lineText', lineId: number }
    /** 帧级 palette 中的颜色键 */
    | { $colorRef: 'palette', key: TagPaletteColorKey }

/** 样式可设置的画笔：字符串色值或语义引用 */
export type TagPaint = string | TagColorRef

/** 文字标签样式画布（= 录制画布机制层按 TagPaint 特化） */
export type TagCanvas = RecCanvas<TagPaint>

/** 回放/执行时把 TagPaint 解析为具体色值 */
export type TagPaintResolver = RecPaintResolver<TagPaint>

/**
 * 帧级 palette：tag 渲染相关的 config 键快照（collect.getTagPalette 逐帧构建，
 * 与签名同源——palette 变化 = 签名失配 = 重录）。对账 defaultTagStyle 消费清单
 */
export interface TagPalette {
    bgColor: string
    lineWidth: number
    textTagFont: string
    textTagFontStyle: string
    textTagFontWeight: string
    textTagFontSizeBase: number
    textTagFontColorHex: string
    textTagRowHeightBase: number
    textTagSubFont: string
    textTagSubFontStyle: string
    textTagSubFontWeight: string
    textTagSubFontSizeBase: number
    textTagSubFontColorHex: string
    textTagSubRowHeightBase: number
    textTagPlain: TextTagPerTypeGlobalConfig
    textTagForLine: TextTagPerTypeGlobalConfig
    textTagForTerrain: TextTagPerTypeGlobalConfig
    textTagCarpet: boolean
    textTagCarpetWidth: number
    textTagCarpetOpacity: number
    textTagForLineDropCap: boolean
    textTagForLineDropCapDetect: 'classic' | 'loose'
}

/** palette 中可作为颜色引用目标的键（字符串色值键） */
export type TagPaletteColorKey = 'bgColor' | 'textTagFontColorHex' | 'textTagSubFontColorHex'

/** forId 解析后的线路上下文（无 forId 或线路缺失时缺省）。批次 B 起由宿主收集进签名 */
export interface TagForLineContext {
    lineId: number
    /** common / terrain 分支判定 */
    lineType: LineType
    /**
     * 宿主解析的当前实际颜色（getLineTagActualColor，含淡化）。烘焙值进签名
     * （颜色变化触发重录，与 staStyle 点级 color.base 进签名同口径）；沙箱样式
     * 希望淡化/颜色变化不重录时改用 TagColorRef 引用（录制不冻结，回放逐帧解析）
     */
    color: string
    /** 线路是否处于淡化态（"文字强制白色"的判定输入；引用语义见 lineText） */
    downplayed: boolean
    /** line.tagTextColor（优先于反色二值） */
    tagTextColor?: string
    /** 线路名/副名（tag 文本缺省时的回退文本，故必须进签名） */
    name?: string
    nameSub?: string
}

/** t.icon 解析结果（t.icon 指向的图标条目存在时）。批次 B 起由宿主收集进签名 */
export interface TagIconContext {
    iconId: number
    /** 钳制后的有效宽度（TextTagIcon.width 缺省 50，下限 10，与 default 样式一致） */
    width: number
    /**
     * 图片解码就绪（iconStore status==='loaded' 且有原始尺寸）：未就绪时样式按
     * 无 icon 渲染；就绪状态与原始尺寸进签名——加载完成后下次渲染签名失配自动
     * 重录（与直绘时代"加载完成后下次重绘出现"同语义，不新增事件）
     */
    ready: boolean
    naturalWidth?: number
    naturalHeight?: number
}

/** 逐标签信息（每条 textTag 一份） */
export interface TagInfo {
    /**
     * 标签本体（存档对象，含全部外观字段：text/textS/textOp/textSOp/padding/
     * textAlign/width/anchorX/anchorY/dropCap/dropCapLength/angle/icon/opacity/
     * carpet 系/sunken/zIndex/forId）。宿主侧直接引用存档对象；送入沙箱前经
     * stripTagInfo 逐字段拷贝为可结构化克隆的纯数据（同一份拷贝也进签名）
     */
    tag: TextTag
    /**
     * 样式参数的单元级预合并值（2026-12-09，对标 StaPointInfo.styleParams）：
     * 标签 ?? 归属线路 ?? 归属线路组（owner.mergeLeveledTagStyleParams），
     * collectTagInfo 填充；外层签名（recCache）与沙箱内部签名/决议
     * （SandboxedTagStyle.effectiveParams）共用本字段，保证线/组级参数
     * 实际到达沙箱脚本。stripTagInfo 摊平进沙箱载荷
     */
    styleParams?: StyleParamValues
    /**
     * active 画布装饰开关（对应原 renderOneTextTag 的 strokeRect 参数）：
     * true 时绘制激活装饰（黑框 + 锚点十字）。属宿主高频路径语义：
     * active 标签不进签名/缓存，当帧一律 default 兜底（同 staStyle active 哲学）
     */
    active: boolean
    /** forId 线路标签的线路上下文（collectTagInfo 解析） */
    forLine?: TagForLineContext
    /** icon 解析结果（collectTagInfo 解析） */
    icon?: TagIconContext
}

/** 帧级上下文（每次渲染调用传入；随 stripped info 一起送入沙箱） */
export interface TagRenderFrameContext {
    /** 导出模式（renderOptionsStore.exporting；导出与编辑器内渲染可走不同分支） */
    exporting: boolean
    /** 帧级 config 快照（见 TagPalette） */
    palette: TagPalette
}

/**
 * 样式声明的元数据（docs §3.3）：随录制同批到达（沙箱样式）或同步给出
 * （内置/进程内样式），宿主消费于回放路径
 */
export interface TagMeta {
    /**
     * 命中矩形：相对 tag.pos 的偏移与宽高（未旋转的轴对齐矩形），宿主按
     * pos/angle 折算后登记 textTagRectStore（命中测试/框选依赖）。
     * 缺省 = 宿主按 default 公式仅测量重测（不绘制）
     */
    hitRect?: { dx: number, dy: number, w: number, h: number }
    /**
     * 命中四边形（2026-12-08，docs/diy/record-transform.md §2.4）：最终轮廓
     * 四点（相对 tag.pos 的偏移），宿主仅加 pos 登记、**不再按 angle 折算**
     * ——用于 tag.angle 不能完整反映轮廓的场景（任意旋转/描边外扩/组合图形，
     * 配合变换指令）。与 hitRect 同给时 hitQuad 优先；结构非法（非 4 点/
     * 坐标非有限）时忽略本字段走下一级
     */
    hitQuad?: [Coord, Coord, Coord, Coord]
}

export interface TagStyle {
    id: string
    displayName: string
    /**
     * 每条 textTag 一份绘制。default 经执行适配器直画；非 default 样式经录制
     * 缓存（recCache.ts）——签名命中回放，未命中录制（进程内样式同步录制，
     * 沙箱样式在内部缓存未命中时当帧委托兜底 + 异步批量 invoke 补录）。
     * 返回值委托语义（同 staStyle）：'default' = 本标签委托链中下一个/内置
     * default（空录制等价）；'none' = 显式隐藏；undefined = 按录制内容渲染
     */
    drawTag(info: TagInfo, ctx: TagCanvas, frame: TagRenderFrameContext): 'default' | 'none' | void
    /** 元数据（可选）：宿主在回放路径上消费（hitRect → rect 登记） */
    meta?(info: TagInfo): TagMeta
    /**
     * 录制内容版本号（仅异步样式需要）：沙箱样式的录制结果异步到达，
     * 到达时递增本字段，宿主将其并入录制指纹以触发重录。内置样式恒定产出，无需提供
     */
    readonly recVersion?: number
    /**
     * 样式声明的参数列表（可选，2026-11，docs/diy-style-params/README.md）：
     * 沙箱样式在 register 对象上声明、经 styleMeta 握手传达并校验后挂在此处，
     * 供参数编辑 UI 生成表单、供宿主决议生效值（全局 config × 单元级
     * tag.tagStyleParams 覆盖 × 声明默认值，recordCanvas/params.ts）。
     * 未声明（内置样式/旧脚本）= 无参数，行为不变
     */
    readonly paramDecls?: readonly StyleParamDecl[]
}
