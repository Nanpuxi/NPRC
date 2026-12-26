// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 沙箱录制结果校验器的领域无关骨架（docs/diy-sta-style/sandbox.md 5.5）：
 * 自 staStyle/validate 下沉（2026-10-28 批次 A，docs/diy-tag-style §4.1）。
 * 沙箱返回值不可信，逐条校验操作名在 RecCanvas 允许名单内、参数类型正确且
 * 数值有限（拒绝 NaN/Infinity），指令条数设上限，防止一个坏录制污染画布。
 * 领域特定的语义引用（ColorRef 的 key/clusterRule 等）经 opts.validatePaintRef
 * 钩子留给各领域校验。返回错误原因字符串；合法返回 undefined。
 */

/** 缺省指令条数上限（单个录制单元） */
export const REC_INSTRUCTION_COUNT_LIMIT = 10000

/** drawImage/pattern 的 data URL 长度上限（拒绝超长，防止录制/传输被图片撑爆） */
export const REC_IMAGE_DATAURL_MAX = 256 * 1024
/** save 嵌套深度上限（2026-12-08 变换指令，docs/diy/record-transform.md §2.3） */
export const REC_TRANSFORM_DEPTH_LIMIT = 32
const imageDataUrlRe = /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i
function isValidImageDataUrl(v: string): boolean {
    return v.length <= REC_IMAGE_DATAURL_MAX && imageDataUrlRe.test(v)
}

const lineJoins = ['bevel', 'round', 'miter']
const lineCaps = ['butt', 'round', 'square']
const textAligns = ['left', 'right', 'center', 'start', 'end']
const textBaselines = ['top', 'hanging', 'middle', 'alphabetic', 'ideographic', 'bottom']
const patternRepetitions = ['repeat', 'repeat-x', 'repeat-y', 'no-repeat']

/** 校验选项：领域侧钩子 */
export interface RecValidateOptions {
    /**
     * 领域特定的画笔语义引用校验（如 staStyle 的 ColorRef）。
     * 入参为"非字符串、非渐变/pattern 引用"的画笔对象；返回错误原因或 undefined。
     * 缺省时拒绝一切非字符串画笔
     */
    validatePaintRef?: (r: Record<string, unknown>) => string | undefined
    /** 指令条数上限（缺省 REC_INSTRUCTION_COUNT_LIMIT） */
    countLimit?: number
    /** save 嵌套深度上限（缺省 REC_TRANSFORM_DEPTH_LIMIT） */
    transformDepthLimit?: number
}

function isFiniteNum(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v)
}

function validatePaint(v: unknown, opts?: RecValidateOptions): string | undefined {
    if(typeof v === 'string')
        return undefined
    if(!v || typeof v !== 'object')
        return 'fillStyle/strokeStyle 必须是字符串或颜色引用'
    const r = v as Record<string, unknown>
    if(r.$patternRef !== undefined){
        if(!isFiniteNum(r.$patternRef))
            return 'pattern 引用的 id 必须是有限数值'
        return undefined
    }
    if(r.$gradientRef !== undefined){
        if(!isFiniteNum(r.$gradientRef))
            return '渐变引用的 id 必须是有限数值'
        return undefined
    }
    if(opts?.validatePaintRef)
        return opts.validatePaintRef(r)
    return `未知颜色引用: ${String(r.$colorRef)}`
}

/** 各 call 方法的参数个数（min, max）与数值校验 */
const callArgCounts: Record<string, [number, number]> = {
    beginPath: [0, 0],
    closePath: [0, 0],
    fill: [0, 0],
    stroke: [0, 0],
    save: [0, 0],
    restore: [0, 0],
    translate: [2, 2],
    rotate: [1, 1],
    scale: [2, 2],
    moveTo: [2, 2],
    lineTo: [2, 2],
    arc: [5, 6],
    quadraticCurveTo: [4, 4],
    bezierCurveTo: [6, 6],
    arcTo: [5, 5],
    ellipse: [7, 8],
    roundRect: [5, 5],
    strokeRect: [4, 4],
    fillRect: [4, 4],
    setLineDash: [1, 1],
    fillText: [3, 3],
    strokeText: [3, 3],
    drawImage: [5, 5]
}

function validateCall(m: string, args: unknown): string | undefined {
    const range = callArgCounts[m]
    if(!range)
        return `非法操作: ${m}`
    if(args === undefined)
        args = []
    if(!Array.isArray(args))
        return `${m} 的 args 必须是数组`
    if(args.length < range[0] || args.length > range[1])
        return `${m} 参数个数应为 ${range[0]}${range[1] > range[0] ? `~${range[1]}` : ''}，实际 ${args.length}`
    if(m === 'setLineDash'){
        const segs = args[0]
        if(!Array.isArray(segs) || !segs.every(isFiniteNum))
            return 'setLineDash 参数必须是有限数值数组'
        return undefined
    }
    //drawImage：首参为 data URL（校验器限制 data:image/*;base64 与长度），其余为数值
    if(m === 'drawImage'){
        if(typeof args[0] !== 'string' || !isValidImageDataUrl(args[0]))
            return `drawImage 第 1 个参数必须是 data:image/*;base64 URL（长度 ≤ ${REC_IMAGE_DATAURL_MAX}）`
        for(let i = 1; i < 5; i++){
            if(!isFiniteNum(args[i]))
                return `drawImage 第 ${i + 1} 个参数必须是有限数值`
        }
        return undefined
    }
    //文本方法第 1 个参数是字符串（其余参数从索引 1 起做数值校验）
    const numStart = (m === 'fillText' || m === 'strokeText') ? 1 : 0
    if(numStart === 1 && typeof args[0] !== 'string')
        return `${m} 第 1 个参数必须是字符串`
    //arc/ellipse 末位可选 counterClockwise（布尔）；roundRect 第 5 参为 number|number[4]
    const boolLast = (m === 'arc' && args.length === 6) || (m === 'ellipse' && args.length === 8)
    const numEnd = boolLast ? args.length - 1 : (m === 'roundRect' ? 4 : args.length)
    for(let i = numStart; i < numEnd; i++){
        if(!isFiniteNum(args[i]))
            return `${m} 第 ${i + 1} 个参数必须是有限数值`
    }
    if(boolLast && typeof args[args.length - 1] !== 'boolean')
        return `${m} 末位参数（counterClockwise）必须是布尔值`
    if(m === 'roundRect'){
        const r = args[4]
        const ok = isFiniteNum(r) || (Array.isArray(r) && r.length === 4 && r.every(isFiniteNum))
        if(!ok)
            return 'roundRect 第 5 个参数（radii）必须是有限数值或 4 元有限数值数组'
    }
    return undefined
}

/** font 属性：{ fontSize: 有限数值, font?/weight?/style?: 字符串 } */
function validateFont(v: unknown): string | undefined {
    if(!v || typeof v !== 'object' || Array.isArray(v))
        return 'font 必须是对象'
    const f = v as Record<string, unknown>
    if(!isFiniteNum(f.fontSize))
        return 'font.fontSize 必须是有限数值'
    for(const k of ['font', 'weight', 'style']){
        if(f[k] !== undefined && typeof f[k] !== 'string')
            return `font.${k} 必须是字符串`
    }
    return undefined
}

export function validateRecInstructions(intrs: unknown, opts?: RecValidateOptions): string | undefined {
    if(!Array.isArray(intrs))
        return '录制结果必须是数组'
    const countLimit = opts?.countLimit ?? REC_INSTRUCTION_COUNT_LIMIT
    if(intrs.length > countLimit)
        return `指令条数 ${intrs.length} 超过上限 ${countLimit}`
    //委托 default / 显式不画的标记：单独成组合法，与其他指令混用非法
    const firstOp = (intrs[0] as { op?: unknown } | undefined)?.op
    if(firstOp === 'defer' || firstOp === 'none')
        return intrs.length === 1 ? undefined : `${firstOp} 指令必须是录制结果的唯一指令`
    //渐变 id 表：definition 必须先于引用/色标（回放器按序重建）
    const gradientIds = new Set<number>()
    //pattern id 表：同渐变，定义必须先于画笔引用
    const patternIds = new Set<number>()
    //变换配对（2026-12-08）：save +1 / restore −1；任意前缀深度 ≥ 0（restore 不得
    //弹出录制起点之外的状态），结尾必须归 0；嵌套 ≤ 深度上限
    const depthLimit = opts?.transformDepthLimit ?? REC_TRANSFORM_DEPTH_LIMIT
    let transformDepth = 0
    for(let i = 0; i < intrs.length; i++){
        const it = intrs[i] as { op?: string; id?: number; kind?: string; args?: unknown; offset?: number; v?: unknown; repeat?: string; p?: string; m?: string }
        if(!it || typeof it !== 'object')
            return `第 ${i} 条指令不是对象`
        if(it.op === 'gradient'){
            if(!isFiniteNum(it.id) || it.id < 0)
                return `第 ${i} 条：gradient 的 id 必须是非负有限数值`
            if(gradientIds.has(it.id))
                return `第 ${i} 条：gradient id ${it.id} 重复`
            const expectArgs = it.kind === 'linear' ? 4 : it.kind === 'radial' ? 6 : 0
            if(expectArgs === 0)
                return `第 ${i} 条：gradient kind 必须是 linear/radial`
            if(!Array.isArray(it.args) || it.args.length !== expectArgs || !it.args.every(isFiniteNum))
                return `第 ${i} 条：gradient args 必须是 ${expectArgs} 个有限数值`
            gradientIds.add(it.id)
            continue
        }
        if(it.op === 'gradientStop'){
            if(!isFiniteNum(it.id) || !gradientIds.has(it.id))
                return `第 ${i} 条：gradientStop 引用未定义的渐变 id ${String(it.id)}`
            if(!isFiniteNum(it.offset) || it.offset < 0 || it.offset > 1)
                return `第 ${i} 条：gradientStop offset 必须在 [0,1] 区间`
            const v = it.v
            if(v && typeof v === 'object' && ('$gradientRef' in v || '$patternRef' in v))
                return `第 ${i} 条：gradientStop 颜色不能是渐变/pattern 引用`
            const err = validatePaint(v, opts)
            if(err) return `第 ${i} 条：${err}`
            continue
        }
        if(it.op === 'pattern'){
            if(!isFiniteNum(it.id) || it.id < 0)
                return `第 ${i} 条：pattern 的 id 必须是非负有限数值`
            if(patternIds.has(it.id))
                return `第 ${i} 条：pattern id ${it.id} 重复`
            if(typeof it.v !== 'string' || !isValidImageDataUrl(it.v))
                return `第 ${i} 条：pattern 图片必须是 data:image/*;base64 URL（长度 ≤ ${REC_IMAGE_DATAURL_MAX}）`
            if(!patternRepetitions.includes(it.repeat as string))
                return `第 ${i} 条：pattern repeat 必须是 ${patternRepetitions.join('/')}`
            patternIds.add(it.id)
            continue
        }
        if(it.op === 'set'){
            switch(it.p){
                case 'fillStyle':
                case 'strokeStyle': {
                    const err = validatePaint(it.v, opts)
                    if(err) return `第 ${i} 条：${err}`
                    const pv = it.v
                    if(pv && typeof pv === 'object' && '$gradientRef' in pv){
                        const id = (pv as { $gradientRef: unknown }).$gradientRef
                        if(isFiniteNum(id) && !gradientIds.has(id))
                            return `第 ${i} 条：引用未定义的渐变 id ${id}`
                    }
                    if(pv && typeof pv === 'object' && '$patternRef' in pv){
                        const id = (pv as { $patternRef: unknown }).$patternRef
                        if(isFiniteNum(id) && !patternIds.has(id))
                            return `第 ${i} 条：引用未定义的 pattern id ${id}`
                    }
                    break
                }
                case 'lineWidth':
                case 'globalAlpha':
                    if(!isFiniteNum(it.v))
                        return `第 ${i} 条：${it.p} 必须是有限数值`
                    break
                case 'lineJoin':
                    if(!lineJoins.includes(it.v as string))
                        return `第 ${i} 条：非法 lineJoin: ${String(it.v)}`
                    break
                case 'lineCap':
                    if(!lineCaps.includes(it.v as string))
                        return `第 ${i} 条：非法 lineCap: ${String(it.v)}`
                    break
                case 'font': {
                    const err = validateFont(it.v)
                    if(err) return `第 ${i} 条：${err}`
                    break
                }
                case 'textAlign':
                    if(!textAligns.includes(it.v as string))
                        return `第 ${i} 条：非法 textAlign: ${String(it.v)}`
                    break
                case 'textBaseline':
                    if(!textBaselines.includes(it.v as string))
                        return `第 ${i} 条：非法 textBaseline: ${String(it.v)}`
                    break
                default:
                    return `第 ${i} 条：非法属性: ${String(it.p)}`
            }
            continue
        }
        if(it.op === 'call'){
            const err = validateCall(it.m as string, it.args)
            if(err) return `第 ${i} 条：${err}`
            if(it.m === 'save'){
                transformDepth++
                if(transformDepth > depthLimit)
                    return `第 ${i} 条：save 嵌套深度超过上限 ${depthLimit}`
            }
            else if(it.m === 'restore'){
                transformDepth--
                if(transformDepth < 0)
                    return `第 ${i} 条：restore 无配对的 save`
            }
            continue
        }
        return `第 ${i} 条：非法 op: ${String(it.op)}`
    }
    if(transformDepth !== 0)
        return `save/restore 未配对平衡（录制结尾深度 ${transformDepth}）`
    return undefined
}
