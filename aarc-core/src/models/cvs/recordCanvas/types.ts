// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 录制画布（recordCanvas）机制层的类型定义：自 staStyle 的领域无关部分下沉而来
 * （docs/diy-tag-style/README.md §4.1，2026-10-28 批次 A），供 staStyle/tagStyle 等
 * 各领域样式体系共用。本层不感知任何领域语义：颜色语义引用（ColorRef 等）以
 * 泛型 TPaint 由各领域自定义，机制层只做透传与结构化校验。
 *
 * 架构（docs/diy-sta-style/README.md §4.1）：沙箱内样式面对受限 canvas 2D 子集的
 * 假 ctx（RecCanvas），调用被录制为指令列表（RecInstruction）；宿主按序回放到
 * 真实画布（经 CvsContext）。内置样式走执行适配器直连，沙箱样式走录制+回放。
 */

/** 机制层画笔基型：字符串色值或领域自定义的语义引用对象（本层不解释其内容） */
export type RecPaint = string | object

/**
 * 字体描述（同 CvsContext.font 的取值形态）：fontSize 为逻辑单位，
 * 回放时经 CvsContext 按当前缩放换算为设备像素；font 为字体栈（可换行分隔），
 * weight/style 缺省按 'normal'
 */
export interface RecFont {
    fontSize: number
    font?: string
    weight?: string
    style?: string
}

/**
 * 渐变句柄：createLinearGradient/createRadialGradient 的返回。
 * 执行适配器包装真实 CanvasGradient；录制/沙箱内是录制句柄（addColorStop 录为
 * gradientStop 指令）。stop 颜色支持 TPaint 全形态（含语义引用，回放逐帧解析）
 */
export interface RecGradient<TPaint extends RecPaint = RecPaint> {
    addColorStop(offset: number, color: TPaint): void
}

/** 渐变的传输/录制形态：句柄不可结构化克隆，录为 id 引用、回放时重建 */
export interface RecGradientRef {
    $gradientRef: number
}
export function isRecGradientRef(v: unknown): v is RecGradientRef {
    return !!v && typeof v === 'object' && typeof (v as RecGradientRef).$gradientRef === 'number'
}

/** pattern 重复方式（同 canvas createPattern 的合法枚举） */
export type RecPatternRepetition = 'repeat' | 'repeat-x' | 'repeat-y' | 'no-repeat'
/**
 * pattern 句柄/传输形态：pattern 无 addColorStop 类后续调用，内存态与录制态
 * 同形（可结构化克隆），直接作为 `{ $patternRef: id }` 标记进出录制
 */
export interface RecPatternRef {
    $patternRef: number
}
export function isRecPatternRef(v: unknown): v is RecPatternRef {
    return !!v && typeof v === 'object' && typeof (v as RecPatternRef).$patternRef === 'number'
}

/** 脚本侧可赋给 fillStyle/strokeStyle 的值：画笔、渐变句柄/pattern 标记或其录制引用 */
export type RecPaintInput<TPaint extends RecPaint = RecPaint> =
    TPaint | RecGradient<TPaint> | RecGradientRef | RecPatternRef

/**
 * 受限 canvas 2D 子集（docs/diy-sta-style/README.md 4.1 约束 3）：即 CvsContext
 * 现有能力中样式渲染用到的部分。沙箱内为录制实现，宿主内置样式为直连实现；
 * 所有坐标为**当前变换下**的逻辑坐标（变换指令 save/restore/translate/rotate，
 * 2026-12-08，docs/diy/record-transform.md）。measureText 不在子集内——沙箱无
 * 真实画布可测量，样式用 textAlign/textBaseline 做锚定（或自建 OffscreenCanvas
 * 测量，见 diy-sta-style/authoring/agent-brief.md §4.1）。
 */
export interface RecCanvas<TPaint extends RecPaint = RecPaint> {
    /**
     * 变换（2026-12-08，2026-12-09 增 scale）：save/restore 的配对平衡由校验器
     * 强制（深度前缀 ≥ 0、结尾归 0、嵌套 ≤ 上限）；绕点旋转 = save →
     * translate(x,y) → rotate(θ) → 绘制 → restore；左右镜像 = translate 后
     * scale(-1, 1)。非均匀 scale 会扭曲 lineWidth/lineDash（描边随变换缩放），
     * 为脚本自担语义
     */
    save(): void
    restore(): void
    /** 平移当前坐标系（逻辑坐标） */
    translate(x: number, y: number): void
    /** 旋转当前坐标系（弧度，绕当前原点） */
    rotate(angle: number): void
    /** 缩放当前坐标系（scale(-1, 1) = 左右镜像） */
    scale(x: number, y: number): void
    beginPath(): void
    closePath(): void
    moveTo(x: number, y: number): void
    lineTo(x: number, y: number): void
    arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterClockwise?: boolean): void
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void
    arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void
    ellipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number, startAngle: number, endAngle: number, counterClockwise?: boolean): void
    roundRect(x: number, y: number, width: number, height: number, radii: number | [number, number, number, number]): void
    /** 线性渐变（逻辑坐标；stop 颜色可为 TPaint 全形态）。返回渐变句柄 */
    createLinearGradient(x1: number, y1: number, x2: number, y2: number): RecGradient<TPaint>
    /** 径向渐变（逻辑坐标/半径） */
    createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): RecGradient<TPaint>
    /**
     * 图案填充：data URL（同 drawImage 的校验限制）+ 重复方式。返回的标记可直接
     * 赋给 fillStyle/strokeStyle；图片解码未就绪时该次赋值跳过，就绪后重绘补回
     */
    createPattern(dataUrl: string, repetition: RecPatternRepetition): RecPatternRef
    /**
     * 绘制图片（data URL 字符串，须为校验器认可的 data:image/*;base64）。
     * 宿主按 URL 缓存解码（imgCache），未就绪时该笔跳过、就绪后经 recVersion 重绘补回
     */
    drawImage(dataUrl: string, x: number, y: number, width: number, height: number): void
    fill(): void
    stroke(): void
    strokeRect(x: number, y: number, width: number, height: number): void
    fillRect(x: number, y: number, width: number, height: number): void
    setLineDash(segments: number[]): void
    fillText(text: string, x: number, y: number): void
    strokeText(text: string, x: number, y: number): void
    /**
     * 委托 default（仅沙箱样式的录制实现提供）：本画布所属单元/槽位交由 default
     * 样式渲染。一笔不画（空录制）与本方法等价；画了又反悔时用本方法（defer 优先
     * 于已录内容）。与 return 'default' 的区别：return 委托整个单元，本方法可只
     * 委托单个槽（若该领域有多槽协议）
     */
    deferToDefault?(): void
    /**
     * 显式不画（仅沙箱样式的录制实现提供）：本画布所属单元/槽位渲染为空（隐藏）。
     * 与"什么都不画"不同——空着等价于委托 default；想隐藏必须显式调本方法
     * （或整个单元 return 'none'）
     */
    drawNothing?(): void
    fillStyle: RecPaintInput<TPaint>
    strokeStyle: RecPaintInput<TPaint>
    lineWidth: number
    globalAlpha: number
    lineJoin: CanvasLineJoin
    lineCap: CanvasLineCap
    font: RecFont
    textAlign: CanvasTextAlign
    textBaseline: CanvasTextBaseline
}

/** 回放/执行时把 TPaint 解析为具体色值（领域侧实现，负责语义引用的逐帧解析） */
export type RecPaintResolver<TPaint extends RecPaint = RecPaint> = (paint: TPaint) => string

/** 内部缓存/传输格式：指令数组（display list） */
export type RecInstruction<TPaint extends RecPaint = RecPaint> =
    /**
     * 委托 default：本单元（或单元的一个槽）交由 default 样式渲染。必须是列表唯一
     * 元素（校验器强制）。语义约定："什么都没录"（空列表）与显式委托等价——
     * 脚本 return 'default'、ctx.deferToDefault()、或对某槽一笔不画，均归一为
     * 本标记；想真正"不画"须显式 return 'none' / ctx.drawNothing()（见 none）。
     * 宿主在回放前拦截，回放器遇到时跳过
     */
    | { op: 'defer' }
    /**
     * 显式不画：本单元/槽渲染为空（隐藏）。必须是列表唯一元素；
     * 由脚本 return 'none' 或 ctx.drawNothing() 产生
     */
    | { op: 'none' }
    | { op: 'set', p: 'fillStyle' | 'strokeStyle', v: TPaint | RecGradientRef | RecPatternRef }
    | { op: 'set', p: 'lineWidth' | 'globalAlpha', v: number }
    | { op: 'set', p: 'lineJoin', v: CanvasLineJoin }
    | { op: 'set', p: 'lineCap', v: CanvasLineCap }
    | { op: 'set', p: 'font', v: RecFont }
    | { op: 'set', p: 'textAlign', v: CanvasTextAlign }
    | { op: 'set', p: 'textBaseline', v: CanvasTextBaseline }
    | { op: 'call', m: 'beginPath' | 'closePath' | 'fill' | 'stroke' | 'save' | 'restore' }
    | { op: 'call', m: 'translate', args: [number, number] }
    | { op: 'call', m: 'rotate', args: [number] }
    | { op: 'call', m: 'scale', args: [number, number] }
    | { op: 'call', m: 'moveTo' | 'lineTo', args: [number, number] }
    | { op: 'call', m: 'arc', args: [number, number, number, number, number] | [number, number, number, number, number, boolean] }
    | { op: 'call', m: 'quadraticCurveTo', args: [number, number, number, number] }
    | { op: 'call', m: 'bezierCurveTo', args: [number, number, number, number, number, number] }
    | { op: 'call', m: 'arcTo', args: [number, number, number, number, number] }
    | { op: 'call', m: 'ellipse', args: [number, number, number, number, number, number, number] | [number, number, number, number, number, number, number, boolean] }
    | { op: 'call', m: 'roundRect', args: [number, number, number, number, number | [number, number, number, number]] }
    | { op: 'call', m: 'drawImage', args: [string, number, number, number, number] }
    /**
     * 渐变定义（句柄间接）：id 单元内唯一，args 线性 4 元/径向 6 元逻辑坐标。
     * 回放时按 id 重建真实渐变；fillStyle/strokeStyle 经 RecGradientRef 引用
     */
    | { op: 'gradient', id: number, kind: 'linear' | 'radial', args: number[] }
    /** 渐变色标：引用同单元更早的 gradient 定义；v 为 TPaint（语义引用逐帧解析） */
    | { op: 'gradientStop', id: number, offset: number, v: TPaint }
    /**
     * pattern 定义：id 单元内唯一，v 为图片 data URL（解码经宿主 imgCache，
     * 未就绪则引用它的画笔赋值跳过）；repeat 为合法重复枚举
     */
    | { op: 'pattern', id: number, v: string, repeat: RecPatternRepetition }
    | { op: 'call', m: 'strokeRect' | 'fillRect', args: [number, number, number, number] }
    | { op: 'call', m: 'setLineDash', args: [number[]] }
    | { op: 'call', m: 'fillText' | 'strokeText', args: [string, number, number] }

/** 委托 default 的标记录制（单元素 defer 指令列表） */
export function recDeferRecording<TPaint extends RecPaint = RecPaint>(): RecInstruction<TPaint>[] {
    return [{ op: 'defer' }]
}
/** 判定"委托 default"：空列表（一笔未画）与显式 defer 标记等价 */
export function isRecDeferRecording(intrs: unknown): intrs is RecInstruction[] {
    if(!Array.isArray(intrs))
        return false
    if(intrs.length === 0)
        return true
    return intrs.length === 1 && (intrs[0] as RecInstruction | undefined)?.op === 'defer'
}

/** 显式不画的标记录制（单元素 none 指令列表） */
export function recNoneRecording<TPaint extends RecPaint = RecPaint>(): RecInstruction<TPaint>[] {
    return [{ op: 'none' }]
}
export function isRecNoneRecording(intrs: unknown): intrs is RecInstruction[] {
    return Array.isArray(intrs) && intrs.length === 1
        && (intrs[0] as RecInstruction | undefined)?.op === 'none'
}

/**
 * 单元级脚本异常标记：沙箱批量入口对每个 info try/catch，单个单元绘制抛错时
 * 返回本标记代替录制结果；宿主按单元回退 default + warn（非致命，不触发 errored）
 */
export interface RecUnitError { $unitError: string }
export function isRecUnitError(v: unknown): v is RecUnitError {
    return !!v && typeof v === 'object' && typeof (v as RecUnitError).$unitError === 'string'
}

/**
 * 录制指令的几何平移拷贝（2026-12-07 tagStyle 陈旧回放；2026-12-08 重写为
 * 前缀注入，docs/diy/record-transform.md §5.3）：协议拥有 translate 指令后，
 * 整体平移 (dx,dy) 严格等价于在录制开头注入一条 translate——canvas 语义下
 * 录制的全部绘制（路径/文本/图片/渐变，渐变坐标按绘制时 CTM 变换）都受当前
 * 变换影响，前缀平移对任意含 rotate/translate 复合的原录制同样成立（外层
 * 平移与内层变换序列的复合 = 先平移坐标系再执行原序列，无需对易性）。
 * O(1)，原列表不动。defer/none 标记（含空列表 = defer）必须保持唯一元素
 * 语义，原样返回不注入。
 */
export function shiftRecInstructions<TPaint extends RecPaint>(
    intrs: readonly RecInstruction<TPaint>[], dx: number, dy: number
): RecInstruction<TPaint>[] {
    if(!dx && !dy)
        return [...intrs]
    if(isRecDeferRecording(intrs) || isRecNoneRecording(intrs))
        return [...intrs]
    return [{ op: 'call', m: 'translate', args: [dx, dy] }, ...intrs]
}
