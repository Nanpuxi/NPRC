// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 录制画布的双适配器与回放器（docs/diy-sta-style/README.md 4.1"双适配器"）：
 * 自 staStyle/adapters 下沉为领域无关机制（2026-10-28 批次 A，docs/diy-tag-style §4.1）。
 * - RecCanvasExecutor：把 RecCanvas 调用同步直连到 CvsContext，零录制开销（内置样式用）
 * - RecCanvasRecorder：把 RecCanvas 调用录为指令数组（沙箱样式/多槽缓冲用）
 * - replayRecInstructions：指令 → CvsContext 回放（颜色引用逐帧经 resolver 解析）
 * - playRecInstructions：指令 → RecCanvas 重放（recorder 的逆变换，引用原样传递）
 */

import { CvsContext } from "../common/cvsContext"
import { getRecImage } from "./imgCache"
import { isRecGradientRef, isRecPatternRef, RecCanvas, RecFont, RecGradient, RecGradientRef, RecInstruction, RecPaint, RecPaintInput, RecPaintResolver, RecPatternRef, RecPatternRepetition } from "./types"

/** RecCanvas 各属性的录制初始状态（recorder/executor/noop 共用） */
const recInitialFont: RecFont = { fontSize: 10 }

/** 渐变句柄判定（脚本侧唯一合法来源是 createLinearGradient/createRadialGradient） */
export function isRecGradientHandle(v: unknown): v is RecGradient {
    return !!v && typeof v === 'object' && typeof (v as RecGradient).addColorStop === 'function'
}

/** executor 包装渐变持有的真实 CanvasGradient（fillStyle/strokeStyle 赋值时取回） */
const executorGradientRaws = new WeakMap<object, CanvasGradient>()
function wrapExecutorGradient<TPaint extends RecPaint>(raw: CanvasGradient, resolve: RecPaintResolver<TPaint>): RecGradient<TPaint> {
    const wrap: RecGradient<TPaint> = {
        addColorStop: (offset, color) => raw.addColorStop(offset, resolve(color))
    }
    executorGradientRaws.set(wrap, raw)
    return wrap
}

/** 录制运输形态转换：渐变句柄 → $gradientRef 标记（句柄含函数，不可结构化克隆） */
function toRecordedPaint<TPaint extends RecPaint>(v: RecPaintInput<TPaint>): TPaint | RecGradientRef {
    //recorder 句柄自带 $gradientRef，须先按句柄判定，否则会被 isRecGradientRef 原样放行
    if(isRecGradientHandle(v)){
        const id = (v as unknown as { $gradientRef?: unknown }).$gradientRef
        if(typeof id === 'number')
            return { $gradientRef: id }
    }
    if(isRecGradientRef(v))
        return v
    return v as TPaint
}

/**
 * 执行适配器：把 RecCanvas 调用同步直连到 CvsContext，零录制开销。
 * 内置 default 样式使用。raw 暴露底层真实 ctx：仅供宿主可信的内置样式
 * 使用子集外能力（如文本测量、rotateAround），沙箱样式永远拿不到。
 */
export class RecCanvasExecutor<TPaint extends RecPaint = RecPaint> implements RecCanvas<TPaint> {
    private ctx: CvsContext
    private resolve: RecPaintResolver<TPaint>
    private _fillStyle: RecPaintInput<TPaint> = '#000000' as TPaint
    private _strokeStyle: RecPaintInput<TPaint> = '#000000' as TPaint
    private _lineWidth = 1
    private _globalAlpha = 1
    private _lineJoin: CanvasLineJoin = 'miter'
    private _lineCap: CanvasLineCap = 'butt'
    private _font: RecFont = { ...recInitialFont }
    private _textAlign: CanvasTextAlign = 'start'
    private _textBaseline: CanvasTextBaseline = 'alphabetic'
    constructor(ctx: CvsContext, resolve: RecPaintResolver<TPaint>){
        this.ctx = ctx
        this.resolve = resolve
    }
    /** 底层真实 CvsContext（宿主内置样式逃生门，见类注释） */
    get raw(): CvsContext { return this.ctx }
    save(){ this.ctx.save() }
    restore(){ this.ctx.restore() }
    translate(x: number, y: number){ this.ctx.translateBy(x, y) }
    rotate(angle: number){ this.ctx.rotate(angle) }
    scale(x: number, y: number){ this.ctx.scale(x, y) }
    beginPath(){ this.ctx.beginPath() }
    closePath(){ this.ctx.closePath() }
    moveTo(x: number, y: number){ this.ctx.moveTo(x, y) }
    lineTo(x: number, y: number){ this.ctx.lineTo(x, y) }
    arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterClockwise?: boolean){
        this.ctx.arc(x, y, radius, startAngle, endAngle, counterClockwise)
    }
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number){ this.ctx.quadraticCurveTo(cpx, cpy, x, y) }
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number){ this.ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) }
    arcTo(x1: number, y1: number, x2: number, y2: number, radius: number){ this.ctx.arcTo(x1, y1, x2, y2, radius) }
    ellipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number, startAngle: number, endAngle: number, counterClockwise?: boolean){
        this.ctx.ellipse(x, y, radiusX, radiusY, rotation, startAngle, endAngle, counterClockwise)
    }
    roundRect(x: number, y: number, width: number, height: number, radii: number | [number, number, number, number]){ this.ctx.roundRect(x, y, width, height, radii) }
    createLinearGradient(x1: number, y1: number, x2: number, y2: number): RecGradient<TPaint> {
        return wrapExecutorGradient(this.ctx.createLinearGradient(x1, y1, x2, y2), this.resolve)
    }
    createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): RecGradient<TPaint> {
        return wrapExecutorGradient(this.ctx.createRadialGradient(x0, y0, r0, x1, y1, r1), this.resolve)
    }
    /** pattern 注册表：createPattern 登记 data URL，fillStyle/strokeStyle 赋值时经 imgCache 解析 */
    private patterns = new Map<number, { url: string, repeat: RecPatternRepetition }>()
    private patternSeq = 0
    createPattern(dataUrl: string, repetition: RecPatternRepetition): RecPatternRef {
        const id = --this.patternSeq //负 id 与录制形态（非负）区分，防御 id 空间混用
        this.patterns.set(id, { url: dataUrl, repeat: repetition })
        return { $patternRef: id }
    }
    drawImage(dataUrl: string, x: number, y: number, width: number, height: number){
        const img = getRecImage(dataUrl)
        if(img)
            this.ctx.drawImage(img, x, y, width, height)
    }
    fill(){ this.ctx.fill() }
    stroke(){ this.ctx.stroke() }
    strokeRect(x: number, y: number, width: number, height: number){ this.ctx.strokeRect(x, y, width, height) }
    fillRect(x: number, y: number, width: number, height: number){ this.ctx.fillRect(x, y, width, height) }
    setLineDash(segments: number[]){ this.ctx.setLineDash(segments) }
    fillText(text: string, x: number, y: number){ this.ctx.fillText(text, x, y) }
    strokeText(text: string, x: number, y: number){ this.ctx.strokeText(text, x, y) }
    set fillStyle(v: RecPaintInput<TPaint>){
        this._fillStyle = v
        if(isRecPatternRef(v)){
            const p = this.patterns.get(v.$patternRef)
            const img = p ? getRecImage(p.url) : undefined
            const made = p && img ? this.ctx.createPattern(img, p.repeat) : null
            if(made)
                this.ctx.fillStyle = made
            return //未就绪/未定义：保持现状，图片就绪后重绘补回
        }
        const raw = isRecGradientHandle(v) ? executorGradientRaws.get(v) : undefined
        this.ctx.fillStyle = raw ?? (isRecGradientHandle(v) ? '#000000' : this.resolve(v as TPaint))
    }
    get fillStyle(){ return this._fillStyle }
    set strokeStyle(v: RecPaintInput<TPaint>){
        this._strokeStyle = v
        if(isRecPatternRef(v)){
            const p = this.patterns.get(v.$patternRef)
            const img = p ? getRecImage(p.url) : undefined
            const made = p && img ? this.ctx.createPattern(img, p.repeat) : null
            if(made)
                this.ctx.strokeStyle = made
            return
        }
        const raw = isRecGradientHandle(v) ? executorGradientRaws.get(v) : undefined
        this.ctx.strokeStyle = raw ?? (isRecGradientHandle(v) ? '#000000' : this.resolve(v as TPaint))
    }
    get strokeStyle(){ return this._strokeStyle }
    set lineWidth(v: number){ this._lineWidth = v; this.ctx.lineWidth = v }
    get lineWidth(){ return this._lineWidth }
    set globalAlpha(v: number){ this._globalAlpha = v; this.ctx.globalAlpha = v }
    get globalAlpha(){ return this._globalAlpha }
    set lineJoin(v: CanvasLineJoin){ this._lineJoin = v; this.ctx.lineJoin = v }
    get lineJoin(){ return this._lineJoin }
    set lineCap(v: CanvasLineCap){ this._lineCap = v; this.ctx.lineCap = v }
    get lineCap(){ return this._lineCap }
    set font(v: RecFont){ this._font = v; this.ctx.font = v }
    get font(){ return this._font }
    set textAlign(v: CanvasTextAlign){ this._textAlign = v; this.ctx.textAlign = v }
    get textAlign(){ return this._textAlign }
    set textBaseline(v: CanvasTextBaseline){ this._textBaseline = v; this.ctx.textBaseline = v }
    get textBaseline(){ return this._textBaseline }
}

/**
 * 录制适配器：把 RecCanvas 调用录为指令数组。
 * 多槽路径用它按槽缓冲（如车站团的链接层要插在槽位之间，必须延迟到对应 pass 回放）。
 */
export class RecCanvasRecorder<TPaint extends RecPaint = RecPaint> implements RecCanvas<TPaint> {
    readonly instructions: RecInstruction<TPaint>[] = []
    private gradientSeq = 0
    private _fillStyle: RecPaintInput<TPaint> = '#000000' as TPaint
    private _strokeStyle: RecPaintInput<TPaint> = '#000000' as TPaint
    private _lineWidth = 1
    private _globalAlpha = 1
    private _lineJoin: CanvasLineJoin = 'miter'
    private _lineCap: CanvasLineCap = 'butt'
    private _font: RecFont = { ...recInitialFont }
    private _textAlign: CanvasTextAlign = 'start'
    private _textBaseline: CanvasTextBaseline = 'alphabetic'
    beginPath(){ this.instructions.push({ op: 'call', m: 'beginPath' }) }
    closePath(){ this.instructions.push({ op: 'call', m: 'closePath' }) }
    save(){ this.instructions.push({ op: 'call', m: 'save' }) }
    restore(){ this.instructions.push({ op: 'call', m: 'restore' }) }
    translate(x: number, y: number){ this.instructions.push({ op: 'call', m: 'translate', args: [x, y] }) }
    rotate(angle: number){ this.instructions.push({ op: 'call', m: 'rotate', args: [angle] }) }
    scale(x: number, y: number){ this.instructions.push({ op: 'call', m: 'scale', args: [x, y] }) }
    moveTo(x: number, y: number){ this.instructions.push({ op: 'call', m: 'moveTo', args: [x, y] }) }
    lineTo(x: number, y: number){ this.instructions.push({ op: 'call', m: 'lineTo', args: [x, y] }) }
    arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterClockwise?: boolean){
        if(counterClockwise === undefined)
            this.instructions.push({ op: 'call', m: 'arc', args: [x, y, radius, startAngle, endAngle] })
        else
            this.instructions.push({ op: 'call', m: 'arc', args: [x, y, radius, startAngle, endAngle, counterClockwise] })
    }
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number){ this.instructions.push({ op: 'call', m: 'quadraticCurveTo', args: [cpx, cpy, x, y] }) }
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number){ this.instructions.push({ op: 'call', m: 'bezierCurveTo', args: [cp1x, cp1y, cp2x, cp2y, x, y] }) }
    arcTo(x1: number, y1: number, x2: number, y2: number, radius: number){ this.instructions.push({ op: 'call', m: 'arcTo', args: [x1, y1, x2, y2, radius] }) }
    ellipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number, startAngle: number, endAngle: number, counterClockwise?: boolean){
        if(counterClockwise === undefined)
            this.instructions.push({ op: 'call', m: 'ellipse', args: [x, y, radiusX, radiusY, rotation, startAngle, endAngle] })
        else
            this.instructions.push({ op: 'call', m: 'ellipse', args: [x, y, radiusX, radiusY, rotation, startAngle, endAngle, counterClockwise] })
    }
    roundRect(x: number, y: number, width: number, height: number, radii: number | [number, number, number, number]){ this.instructions.push({ op: 'call', m: 'roundRect', args: [x, y, width, height, radii] }) }
    createLinearGradient(x1: number, y1: number, x2: number, y2: number): RecGradient<TPaint> {
        return this.mkGradient('linear', [x1, y1, x2, y2])
    }
    createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): RecGradient<TPaint> {
        return this.mkGradient('radial', [x0, y0, r0, x1, y1, r1])
    }
    private patternSeq = 0
    createPattern(dataUrl: string, repetition: RecPatternRepetition): RecPatternRef {
        const id = this.patternSeq++
        this.instructions.push({ op: 'pattern', id, v: dataUrl, repeat: repetition })
        return { $patternRef: id }
    }
    private mkGradient(kind: 'linear' | 'radial', args: number[]): RecGradient<TPaint> {
        const id = this.gradientSeq++
        this.instructions.push({ op: 'gradient', id, kind, args })
        const self = this
        //句柄自带 $gradientRef：toRecordedPaint 据此把句柄录为引用标记
        const handle = {
            $gradientRef: id,
            addColorStop(offset: number, color: TPaint){
                self.instructions.push({ op: 'gradientStop', id, offset, v: color })
            }
        }
        return handle
    }
    drawImage(dataUrl: string, x: number, y: number, width: number, height: number){ this.instructions.push({ op: 'call', m: 'drawImage', args: [dataUrl, x, y, width, height] }) }
    fill(){ this.instructions.push({ op: 'call', m: 'fill' }) }
    stroke(){ this.instructions.push({ op: 'call', m: 'stroke' }) }
    strokeRect(x: number, y: number, width: number, height: number){ this.instructions.push({ op: 'call', m: 'strokeRect', args: [x, y, width, height] }) }
    fillRect(x: number, y: number, width: number, height: number){ this.instructions.push({ op: 'call', m: 'fillRect', args: [x, y, width, height] }) }
    setLineDash(segments: number[]){ this.instructions.push({ op: 'call', m: 'setLineDash', args: [segments] }) }
    fillText(text: string, x: number, y: number){ this.instructions.push({ op: 'call', m: 'fillText', args: [text, x, y] }) }
    strokeText(text: string, x: number, y: number){ this.instructions.push({ op: 'call', m: 'strokeText', args: [text, x, y] }) }
    set fillStyle(v: RecPaintInput<TPaint>){ this._fillStyle = v; this.instructions.push({ op: 'set', p: 'fillStyle', v: toRecordedPaint(v) }) }
    get fillStyle(){ return this._fillStyle }
    set strokeStyle(v: RecPaintInput<TPaint>){ this._strokeStyle = v; this.instructions.push({ op: 'set', p: 'strokeStyle', v: toRecordedPaint(v) }) }
    get strokeStyle(){ return this._strokeStyle }
    set lineWidth(v: number){ this._lineWidth = v; this.instructions.push({ op: 'set', p: 'lineWidth', v }) }
    get lineWidth(){ return this._lineWidth }
    set globalAlpha(v: number){ this._globalAlpha = v; this.instructions.push({ op: 'set', p: 'globalAlpha', v }) }
    get globalAlpha(){ return this._globalAlpha }
    set lineJoin(v: CanvasLineJoin){ this._lineJoin = v; this.instructions.push({ op: 'set', p: 'lineJoin', v }) }
    get lineJoin(){ return this._lineJoin }
    set lineCap(v: CanvasLineCap){ this._lineCap = v; this.instructions.push({ op: 'set', p: 'lineCap', v }) }
    get lineCap(){ return this._lineCap }
    set font(v: RecFont){ this._font = v; this.instructions.push({ op: 'set', p: 'font', v }) }
    get font(){ return this._font }
    set textAlign(v: CanvasTextAlign){ this._textAlign = v; this.instructions.push({ op: 'set', p: 'textAlign', v }) }
    get textAlign(){ return this._textAlign }
    set textBaseline(v: CanvasTextBaseline){ this._textBaseline = v; this.instructions.push({ op: 'set', p: 'textBaseline', v }) }
    get textBaseline(){ return this._textBaseline }
}

/** 回放器：按序原样回放到 CvsContext，颜色引用逐帧解析。
 *  save/restore 包裹（约束 4：录制中的状态设置不泄漏到后续绘制）；空指令列表跳过 */
export function replayRecInstructions<TPaint extends RecPaint>(intrs: RecInstruction<TPaint>[], ctx: CvsContext, resolve: RecPaintResolver<TPaint>){
    if(intrs.length === 0)
        return
    ctx.save()
    const gradients = new Map<number, CanvasGradient>()
    const patterns = new Map<number, CanvasPattern>()
    try{
        for(const i of intrs){
            //defer/none 标记由宿主在回放前拦截（default 补画/渲染为空），防御性跳过
            if(i.op === 'defer' || i.op === 'none')
                continue
            //渐变定义/色标：按 id 重建真实渐变（句柄间接），stop 颜色逐帧解析
            if(i.op === 'gradient'){
                gradients.set(i.id, i.kind === 'linear'
                    ? ctx.createLinearGradient(i.args[0], i.args[1], i.args[2], i.args[3])
                    : ctx.createRadialGradient(i.args[0], i.args[1], i.args[2], i.args[3], i.args[4], i.args[5]))
                continue
            }
            if(i.op === 'gradientStop'){
                gradients.get(i.id)?.addColorStop(i.offset, resolve(i.v))
                continue
            }
            //pattern 定义：图片经宿主缓存解码，未就绪则引用它的画笔赋值跳过（图片就绪后重录补回）
            if(i.op === 'pattern'){
                const img = getRecImage(i.v)
                if(img){
                    const made = ctx.createPattern(img, i.repeat)
                    if(made)
                        patterns.set(i.id, made)
                }
                continue
            }
            if(i.op === 'set'){
                switch(i.p){
                    case 'fillStyle':
                        if(isRecPatternRef(i.v)){
                            const p = patterns.get(i.v.$patternRef)
                            if(p) ctx.fillStyle = p
                            break
                        }
                        ctx.fillStyle = isRecGradientRef(i.v) ? (gradients.get(i.v.$gradientRef) ?? '#000000') : resolve(i.v)
                        break
                    case 'strokeStyle':
                        if(isRecPatternRef(i.v)){
                            const p = patterns.get(i.v.$patternRef)
                            if(p) ctx.strokeStyle = p
                            break
                        }
                        ctx.strokeStyle = isRecGradientRef(i.v) ? (gradients.get(i.v.$gradientRef) ?? '#000000') : resolve(i.v)
                        break
                    case 'lineWidth': ctx.lineWidth = i.v; break
                    case 'globalAlpha': ctx.globalAlpha = i.v; break
                    case 'lineJoin': ctx.lineJoin = i.v; break
                    case 'lineCap': ctx.lineCap = i.v; break
                    case 'font': ctx.font = i.v; break
                    case 'textAlign': ctx.textAlign = i.v; break
                    case 'textBaseline': ctx.textBaseline = i.v; break
                }
                continue
            }
            switch(i.m){
                case 'beginPath': ctx.beginPath(); break
                case 'closePath': ctx.closePath(); break
                case 'save': ctx.save(); break
                case 'restore': ctx.restore(); break
                case 'translate': ctx.translateBy(i.args[0], i.args[1]); break
                case 'rotate': ctx.rotate(i.args[0]); break
                case 'scale': ctx.scale(i.args[0], i.args[1]); break
                case 'moveTo': ctx.moveTo(i.args[0], i.args[1]); break
                case 'lineTo': ctx.lineTo(i.args[0], i.args[1]); break
                case 'arc': {
                    const a = i.args as [number, number, number, number, number, boolean?]
                    ctx.arc(a[0], a[1], a[2], a[3], a[4], a[5]); break
                }
                case 'quadraticCurveTo': ctx.quadraticCurveTo(i.args[0], i.args[1], i.args[2], i.args[3]); break
                case 'bezierCurveTo': ctx.bezierCurveTo(i.args[0], i.args[1], i.args[2], i.args[3], i.args[4], i.args[5]); break
                case 'arcTo': ctx.arcTo(i.args[0], i.args[1], i.args[2], i.args[3], i.args[4]); break
                case 'ellipse': {
                    const a = i.args as [number, number, number, number, number, number, number, boolean?]
                    ctx.ellipse(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]); break
                }
                case 'roundRect': {
                    const a = i.args as [number, number, number, number, number | [number, number, number, number]]
                    ctx.roundRect(a[0], a[1], a[2], a[3], a[4]); break
                }
                case 'fill': ctx.fill(); break
                case 'stroke': ctx.stroke(); break
                case 'strokeRect': ctx.strokeRect(i.args[0], i.args[1], i.args[2], i.args[3]); break
                case 'fillRect': ctx.fillRect(i.args[0], i.args[1], i.args[2], i.args[3]); break
                case 'setLineDash': ctx.setLineDash(i.args[0]); break
                case 'fillText': ctx.fillText(i.args[0], i.args[1], i.args[2]); break
                case 'strokeText': ctx.strokeText(i.args[0], i.args[1], i.args[2]); break
                case 'drawImage': {
                    //图片经宿主缓存按 data URL 解码；未就绪跳过，就绪后经 recVersion 重绘补回
                    const img = getRecImage(i.args[0])
                    if(img)
                        ctx.drawImage(img, i.args[1], i.args[2], i.args[3], i.args[4])
                    break
                }
            }
        }
    }finally{
        ctx.restore()
    }
}

/**
 * 把指令列表回放到 RecCanvas（recorder 的逆变换）：颜色引用不解析、原样传递。
 * 沙箱样式命中缓存时用它把既有录制写进当前调用给的 RecCanvas
 * （执行适配器或多槽录制器），见 staStyle/sandboxHost.ts。
 */
export function playRecInstructions<TPaint extends RecPaint>(intrs: RecInstruction<TPaint>[], canvas: RecCanvas<TPaint>){
    const gradients = new Map<number, RecGradient<TPaint>>()
    const patterns = new Map<number, RecPatternRef>()
    for(const i of intrs){
        //defer/none 标记由宿主在回放前拦截（default 补画/渲染为空），防御性跳过
        if(i.op === 'defer' || i.op === 'none')
            continue
        //渐变定义/色标：经目标画布重建句柄（recorder 重录生成新 id / executor 包装真渐变）
        if(i.op === 'gradient'){
            gradients.set(i.id, i.kind === 'linear'
                ? canvas.createLinearGradient(i.args[0], i.args[1], i.args[2], i.args[3])
                : canvas.createRadialGradient(i.args[0], i.args[1], i.args[2], i.args[3], i.args[4], i.args[5]))
            continue
        }
        if(i.op === 'gradientStop'){
            gradients.get(i.id)?.addColorStop(i.offset, i.v)
            continue
        }
        //pattern 定义：经目标画布重建标记（recorder 重录生成新 id / executor 登记注册表）
        if(i.op === 'pattern'){
            patterns.set(i.id, canvas.createPattern(i.v, i.repeat))
            continue
        }
        if(i.op === 'set'){
            switch(i.p){
                case 'fillStyle':
                    if(isRecPatternRef(i.v)){
                        const p = patterns.get(i.v.$patternRef)
                        if(p) canvas.fillStyle = p
                        break
                    }
                    canvas.fillStyle = isRecGradientRef(i.v) ? (gradients.get(i.v.$gradientRef) ?? '#000000' as TPaint) : i.v
                    break
                case 'strokeStyle':
                    if(isRecPatternRef(i.v)){
                        const p = patterns.get(i.v.$patternRef)
                        if(p) canvas.strokeStyle = p
                        break
                    }
                    canvas.strokeStyle = isRecGradientRef(i.v) ? (gradients.get(i.v.$gradientRef) ?? '#000000' as TPaint) : i.v
                    break
                case 'lineWidth': canvas.lineWidth = i.v; break
                case 'globalAlpha': canvas.globalAlpha = i.v; break
                case 'lineJoin': canvas.lineJoin = i.v; break
                case 'lineCap': canvas.lineCap = i.v; break
                case 'font': canvas.font = i.v; break
                case 'textAlign': canvas.textAlign = i.v; break
                case 'textBaseline': canvas.textBaseline = i.v; break
            }
            continue
        }
        switch(i.m){
            case 'beginPath': canvas.beginPath(); break
            case 'closePath': canvas.closePath(); break
            case 'save': canvas.save(); break
            case 'restore': canvas.restore(); break
            case 'translate': canvas.translate(i.args[0], i.args[1]); break
            case 'rotate': canvas.rotate(i.args[0]); break
            case 'scale': canvas.scale(i.args[0], i.args[1]); break
            case 'moveTo': canvas.moveTo(i.args[0], i.args[1]); break
            case 'lineTo': canvas.lineTo(i.args[0], i.args[1]); break
            case 'arc': {
                const a = i.args
                if(a.length === 6)
                    canvas.arc(a[0], a[1], a[2], a[3], a[4], a[5])
                else
                    canvas.arc(a[0], a[1], a[2], a[3], a[4])
                break
            }
            case 'quadraticCurveTo': canvas.quadraticCurveTo(i.args[0], i.args[1], i.args[2], i.args[3]); break
            case 'bezierCurveTo': canvas.bezierCurveTo(i.args[0], i.args[1], i.args[2], i.args[3], i.args[4], i.args[5]); break
            case 'arcTo': canvas.arcTo(i.args[0], i.args[1], i.args[2], i.args[3], i.args[4]); break
            case 'ellipse': {
                const a = i.args
                if(a.length === 8)
                    canvas.ellipse(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7])
                else
                    canvas.ellipse(a[0], a[1], a[2], a[3], a[4], a[5], a[6])
                break
            }
            case 'roundRect': canvas.roundRect(i.args[0], i.args[1], i.args[2], i.args[3], i.args[4]); break
            case 'fill': canvas.fill(); break
            case 'stroke': canvas.stroke(); break
            case 'strokeRect': canvas.strokeRect(i.args[0], i.args[1], i.args[2], i.args[3]); break
            case 'fillRect': canvas.fillRect(i.args[0], i.args[1], i.args[2], i.args[3]); break
            case 'setLineDash': canvas.setLineDash(i.args[0]); break
            case 'fillText': canvas.fillText(i.args[0], i.args[1], i.args[2]); break
            case 'strokeText': canvas.strokeText(i.args[0], i.args[1], i.args[2]); break
            case 'drawImage': canvas.drawImage(i.args[0], i.args[1], i.args[2], i.args[3], i.args[4]); break
        }
    }
}

/**
 * 吞掉一切调用的 RecCanvas：沙箱样式仅部分槽位委托 default 时，宿主用 default
 * 样式补画 defer 槽，非 defer 槽传本对象避免重复录制（见 staStyle/sandboxHost.ts）
 */
export const noopRecCanvas: RecCanvas<any> = {
    beginPath(){}, closePath(){}, moveTo(){}, lineTo(){}, arc(){}, fill(){}, stroke(){},
    save(){}, restore(){}, translate(){}, rotate(){}, scale(){},
    quadraticCurveTo(){}, bezierCurveTo(){}, arcTo(){}, ellipse(){}, roundRect(){},
    createLinearGradient(){ return noopRecGradient }, createRadialGradient(){ return noopRecGradient },
    createPattern(){ return { $patternRef: -1 } },
    drawImage(){},
    strokeRect(){}, fillRect(){}, setLineDash(){}, fillText(){}, strokeText(){},
    fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1,
    lineJoin: 'miter', lineCap: 'butt',
    font: { fontSize: 10 }, textAlign: 'start', textBaseline: 'alphabetic'
}

/** noop 用的恒定渐变句柄（addColorStop 吞掉） */
const noopRecGradient: RecGradient<any> = { addColorStop(){} }
