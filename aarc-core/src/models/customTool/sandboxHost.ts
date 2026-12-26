// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { createSandboxSession } from "@aurouscia/sandbox-runner"
import { useEnvStore } from "aarc-core/models/stores/envStore"
import { RecInstruction } from "../cvs/recordCanvas/types"
import { validateRecInstructions } from "../cvs/recordCanvas/validate"
import { ToolUiDecl, ToolValues, validateToolUiDecls } from "../cvs/recordCanvas/toolUi"
import { registerCustomTool, unregisterCustomTool, CustomTool } from "./registry"
import { toolDataEpoch } from "./epoch"
import {
    CustomToolLayer, CustomToolNeedsSlice, CUSTOM_TOOL_ALL_LAYERS, CUSTOM_TOOL_NEED_SLICES,
    ToolFilePayload, ToolRenderFrameContext, ToolSelectPayload, ToolFocusViewPayload
} from "./types"
import { validateToolFilePayload, validateToolSaveOps, validateToolSelectPayload, validateToolFocusViewPayload, ToolSaveOp } from "./validate"

/**
 * 自定义工具沙箱宿主（docs/diy-custom-tool/README.md §4.3/§4.4）。
 *
 * 模型：用户脚本同步顶层 `register('customTool', {...})` 并以未决 Promise 挂起；
 * 宿主经常驻会话 invoke 三个入口（toolMeta/draw/onAction），沙箱经注入的
 * `toolHost.emitFile` api 反向产出文件。握手获得 ui/needs/layer 声明（逐项校验
 * 降级）；绘制走 recordCanvas 录制回放（epoch+frame+values 为缓存键，miss 当帧
 * 不画、microtask 合帧一次往返）；saveOps/文件/action 错误全部非致命（面板内
 * 报错），仅握手失败/结构非法/校验失败/top onError 才 errored 永久降级。
 */

/** 宿主侧对沙箱会话的最小抽象（createSandboxSession 天然满足；测试可注入本地假会话） */
export interface CustomToolSessionLike {
    invoke(path: string, ...args: unknown[]): Promise<unknown>
    terminate(): void
}

/** 录制到达后的默认重绘（同 staStyleUpdateRerender 语义）：委托
 *  envStore.sandboxUpdateRerender 统一门控（拖动/导出中跳过；
 *  激活对象静止在位时跳过并挂起，下次 pureClick 提交/点空白时统一拣拾） */
export function customToolUpdateRerender(){
    useEnvStore().sandboxUpdateRerender('customTool')
}

/** action 返回结构（宿主校验后的可信形态） */
export interface ToolActionResult {
    saveOps?: ToolSaveOp[]
    files?: { name: string, file: ToolFilePayload }[]
    /** ui 动态替换声明（已校验；调用方 setUiDecls + normalize 值） */
    uiDecls?: ToolUiDecl[]
}

// ===== 沙箱内 prelude/epilogue =====
// prelude 包装 register 捕获用户工具对象，并提供录制式 canvas（recordCanvas 子集）；
// epilogue 注册宿主入口 customToolHost。register 必须同步顶层调用。

const sandboxPrelude = `
var __customTool = undefined;
var __origRegister = register;
register = function(name, obj){
    if(name === 'customTool') __customTool = obj;
    return __origRegister(name, obj);
};
function __mkRecCanvas(){
    var instructions = [];
    var gradSeq = 0;
    function __mkGradient(id){
        //渐变句柄：addColorStop 录为色标指令；$gradientRef 供 fillStyle 录制时转换为引用
        return { $gradientRef: id, addColorStop: function(offset, color){
            instructions.push({ op:'gradientStop', id:id, offset:offset, v:color });
        } };
    }
    var canvas = {
        save: function(){ instructions.push({ op:'call', m:'save' }); },
        restore: function(){ instructions.push({ op:'call', m:'restore' }); },
        translate: function(x, y){ instructions.push({ op:'call', m:'translate', args:[x, y] }); },
        rotate: function(a){ instructions.push({ op:'call', m:'rotate', args:[a] }); },
        scale: function(x, y){ instructions.push({ op:'call', m:'scale', args:[x, y] }); },
        beginPath: function(){ instructions.push({ op:'call', m:'beginPath' }); },
        closePath: function(){ instructions.push({ op:'call', m:'closePath' }); },
        moveTo: function(x, y){ instructions.push({ op:'call', m:'moveTo', args:[x, y] }); },
        lineTo: function(x, y){ instructions.push({ op:'call', m:'lineTo', args:[x, y] }); },
        arc: function(x, y, r, s, e, ccw){
            if(ccw === undefined) instructions.push({ op:'call', m:'arc', args:[x, y, r, s, e] });
            else instructions.push({ op:'call', m:'arc', args:[x, y, r, s, e, ccw] });
        },
        quadraticCurveTo: function(cpx, cpy, x, y){ instructions.push({ op:'call', m:'quadraticCurveTo', args:[cpx, cpy, x, y] }); },
        bezierCurveTo: function(cp1x, cp1y, cp2x, cp2y, x, y){ instructions.push({ op:'call', m:'bezierCurveTo', args:[cp1x, cp1y, cp2x, cp2y, x, y] }); },
        arcTo: function(x1, y1, x2, y2, r){ instructions.push({ op:'call', m:'arcTo', args:[x1, y1, x2, y2, r] }); },
        ellipse: function(x, y, rx, ry, rot, s, e, ccw){
            if(ccw === undefined) instructions.push({ op:'call', m:'ellipse', args:[x, y, rx, ry, rot, s, e] });
            else instructions.push({ op:'call', m:'ellipse', args:[x, y, rx, ry, rot, s, e, ccw] });
        },
        roundRect: function(x, y, w, h, radii){ instructions.push({ op:'call', m:'roundRect', args:[x, y, w, h, radii] }); },
        createLinearGradient: function(x1, y1, x2, y2){
            var id = gradSeq++;
            instructions.push({ op:'gradient', id:id, kind:'linear', args:[x1, y1, x2, y2] });
            return __mkGradient(id);
        },
        createRadialGradient: function(x0, y0, r0, x1, y1, r1){
            var id = gradSeq++;
            instructions.push({ op:'gradient', id:id, kind:'radial', args:[x0, y0, r0, x1, y1, r1] });
            return __mkGradient(id);
        },
        createPattern: function(url, repeat){
            var id = gradSeq++;
            instructions.push({ op:'pattern', id:id, v:url, repeat:repeat });
            return { $patternRef: id };
        },
        drawImage: function(url, x, y, w, h){ instructions.push({ op:'call', m:'drawImage', args:[url, x, y, w, h] }); },
        fill: function(){ instructions.push({ op:'call', m:'fill' }); },
        stroke: function(){ instructions.push({ op:'call', m:'stroke' }); },
        strokeRect: function(x, y, w, h){ instructions.push({ op:'call', m:'strokeRect', args:[x, y, w, h] }); },
        fillRect: function(x, y, w, h){ instructions.push({ op:'call', m:'fillRect', args:[x, y, w, h] }); },
        setLineDash: function(segments){ instructions.push({ op:'call', m:'setLineDash', args:[segments] }); },
        fillText: function(t, x, y){ instructions.push({ op:'call', m:'fillText', args:[t, x, y] }); },
        strokeText: function(t, x, y){ instructions.push({ op:'call', m:'strokeText', args:[t, x, y] }); }
    };
    var props = { fillStyle:'#000000', strokeStyle:'#000000', lineWidth:1, globalAlpha:1,
        lineJoin:'miter', lineCap:'butt', font:{fontSize:10}, textAlign:'start', textBaseline:'alphabetic' };
    ['fillStyle','strokeStyle','lineWidth','globalAlpha','lineJoin','lineCap','font','textAlign','textBaseline'].forEach(function(p){
        Object.defineProperty(canvas, p, {
            get: function(){ return props[p]; },
            set: function(v){
                if(v && typeof v === 'object' && typeof v.$gradientRef === 'number')
                    v = { $gradientRef: v.$gradientRef };
                props[p] = v; instructions.push({ op:'set', p:p, v:v });
            },
            enumerable: true
        });
    });
    return { canvas: canvas, instructions: instructions };
}
`

const sandboxEpilogue = `
__origRegister('customToolHost', {
    //__customTool 在使用时才检查（而非注册入口时）：宿主入口先于用户脚本执行
    //（见 buildSandboxToolCode），脚本以 await 挂起是合法收尾姿势——入口注册
    //不能依赖脚本执行完毕；未注册的工具在首次 invoke 时报错（握手即失败）
    toolMeta: function(){
        if(!__customTool)
            throw new Error('脚本必须同步顶层调用 register("customTool", { id, displayName, ... })');
        return { id: __customTool.id, displayName: __customTool.displayName,
            ui: __customTool.ui, needs: __customTool.needs, layer: __customTool.layer,
            canDraw: typeof __customTool.draw === 'function',
            canAction: typeof __customTool.onAction === 'function' };
    },
    //整帧一份录制；脚本未提供 draw 时返回空录制（=不画）；单帧抛错返回 $unitError（非致命）
    draw: function(data, frame, values){
        if(!__customTool || typeof __customTool.draw !== 'function') return [];
        var r = __mkRecCanvas();
        try{
            __customTool.draw(data, r.canvas, frame, values);
            return r.instructions;
        }catch(e){
            return { $unitError: String((e && e.message) || e) };
        }
    },
    //按钮 action：返回 { saveOps?, files?, ui? }（均可缺省）；抛错非致命（面板报错）
    onAction: function(name, values, data){
        if(!__customTool || typeof __customTool.onAction !== 'function') return {};
        try{
            var r = __customTool.onAction(name, values, data);
            return (r === undefined || r === null) ? {} : r;
        }catch(e){
            return { $unitError: String((e && e.message) || e) };
        }
    }
});
`

/** 拼接用户脚本与宿主 prelude/epilogue，得到送入沙箱的完整代码。
 *  顺序：prelude → epilogue（宿主入口）→ 用户脚本。宿主入口必须先于用户脚本
 *  注册——用户脚本以 `await new Promise(() => {})` 挂起是文档约定的合法收尾，
 *  若入口放在脚本之后，挂起将使其永远执行不到（会话注册表无 customToolHost，
 *  握手即失败）。入口方法对 __customTool 全部惰性取用（见 epilogue 注释）。 */
export function buildSandboxToolCode(userCode: string): string {
    return sandboxPrelude + '\n// ===== 宿主入口 =====\n' + sandboxEpilogue
        + '\n// ===== 用户工具脚本 =====\n' + userCode
}

// ===== 宿主侧 =====

/** 沙箱返回的单帧/单 action 错误标记（非致命，与 staStyle $unitError 同哲学） */
export interface ToolUnitError { $unitError: string }
export function isToolUnitError(u: unknown): u is ToolUnitError {
    return !!u && typeof u === 'object' && typeof (u as ToolUnitError).$unitError === 'string'
}

/**
 * JSON 深拷贝摊平响应式 Proxy：values 来自 config.customToolParams（pinia
 * 响应式对象），structuredClone/postMessage 无法克隆 Proxy——进沙箱前必须
 * 转为纯 JSON（values 设计上 ≤64KB，克隆开销可忽略；data 由 collect 的
 * plain() 保证纯 JSON、frame 由 getStaPalette 新建对象，均无需再拷贝）。
 */
function plainJson<T>(v: T): T {
    return JSON.parse(JSON.stringify(v)) as T
}

export type SandboxToolState = 'loading' | 'ready' | 'errored'

/** 录制缓存条目：键 = epoch|frame|values（§4.4 epoch 方案） */
interface DrawCacheEntry {
    key: string
    intrs: RecInstruction<string>[]
}

/** 待 flush 的绘制请求（main/active 两通道共用结构） */
interface PendingDrawRequest {
    key: string
    data: unknown
    frame: ToolRenderFrameContext
    values: ToolValues
}

export class SandboxedCustomTool implements CustomTool {
    readonly id: string
    readonly displayName: string
    state: SandboxToolState = 'loading'
    errorMessage?: string
    /** 操作 UI 声明（握手校验后的可信形态；ui 动态替换时整体更新） */
    uiDecls: readonly ToolUiDecl[] = []
    /** 数据需求切片（握手白名单过滤后） */
    readonly needs: readonly CustomToolNeedsSlice[] = []
    /** 绘图锚点（握手白名单校验后；缺省 undefined = 不绘制） */
    readonly layer: CustomToolLayer | undefined
    /** 能力面（握手按方法存在性探测） */
    readonly canDraw: boolean
    readonly canAction: boolean
    /** 录制到达时递增，宿主（批次 C 渲染接线）并入失效指纹 */
    recVersion = 0
    private session: CustomToolSessionLike
    private onUpdate: () => void
    private drawCache: DrawCacheEntry | undefined
    private pendingDraw: PendingDrawRequest | undefined
    /** §11 activeOverlay 通路：独立缓存/待请求槽（liveKey 实时签名键控，
     *  与 main 通道互不挤占；同一时刻仍只允许一个在途 invoke） */
    private activeCache: DrawCacheEntry | undefined
    private pendingActive: PendingDrawRequest | undefined
    private drawFlushScheduled = false
    private drawInFlight = false
    /** 在途 invoke 的键（2026-12-07 修复 B）：pending 被 flush 消费后、invoke
     *  往返期间，同键 miss 不再重复积累——否则往返 > 帧 tick 时每个变化放大成
     *  两次 invoke 与两次到达渲染（对齐 staStyle/tagStyle 的 inFlightStamps 先例） */
    private drawInFlightKey?: string
    private activeInFlightKey?: string
    private settleWaiters: (() => void)[] = []

    constructor(id: string, displayName: string, session: CustomToolSessionLike,
        meta: { uiDecls: ToolUiDecl[], needs: CustomToolNeedsSlice[], layer?: CustomToolLayer, canDraw: boolean, canAction: boolean },
        onUpdate?: () => void){
        this.id = id
        this.displayName = displayName
        this.session = session
        this.uiDecls = meta.uiDecls
        this.needs = meta.needs
        this.layer = meta.layer
        this.canDraw = meta.canDraw
        this.canAction = meta.canAction
        this.onUpdate = onUpdate ?? customToolUpdateRerender
    }

    /** ui 动态替换（onAction 返回 ui / 宿主重置）：调用方负责随后 normalize 值 */
    setUiDecls(decls: readonly ToolUiDecl[]){
        (this as { uiDecls: readonly ToolUiDecl[] }).uiDecls = decls
    }
    /** 重接 onUpdate 帧回调（宿主换绑闭包用） */
    setOnUpdate(onUpdate: () => void){
        this.onUpdate = onUpdate
    }

    /** 顶层脚本出错/会话被终止时由工厂回调：永久降级（面板显示 errorMessage） */
    fail(message: string){
        if(this.state === 'errored')
            return
        this.state = 'errored'
        this.errorMessage = message
        this.session.terminate()
        this.pendingDraw = undefined
        this.pendingActive = undefined
        this.flushSettleWaiters()
        console.warn(`[customTool] 沙箱工具 ${this.id} 出错：${message}`)
        this.onUpdate()
    }
    markReady(){
        if(this.state === 'loading')
            this.state = 'ready'
    }
    dispose(){
        this.session.terminate()
        this.flushSettleWaiters()
    }

    // ===== 绘图录制管线 =====

    /** 是否有未落地的绘制工作（导出预热等录制排空判断） */
    hasPendingDraw(): boolean {
        return this.drawInFlight || this.drawFlushScheduled || !!this.pendingDraw || !!this.pendingActive
    }
    /** 等待在途/待 flush 绘制 settle（失败路径同样放行，不悬挂） */
    whenDrawSettled(): Promise<void> {
        if(!this.hasPendingDraw())
            return Promise.resolve()
        return new Promise(res => this.settleWaiters.push(res))
    }
    private flushSettleWaiters(){
        const ws = this.settleWaiters
        this.settleWaiters = []
        ws.forEach(w => w())
    }

    private drawKey(frame: ToolRenderFrameContext, values: ToolValues): string {
        return `${toolDataEpoch()}|${JSON.stringify(frame)}|${JSON.stringify(values)}`
    }

    /**
     * 取当前帧的绘制录制：命中返回指令数组；未命中当帧返回 undefined（不画，
     * 无 default 兜底概念）并积累一次批量请求（microtask 合帧，同键不重复）。
     * 由渲染锚点（批次 C 接线）与 activeOverlay 通路（§11，传 liveKey）每帧调用。
     *
     * liveKey 缺省 = mainCvs 通道（键 = epoch|frame|values，§4.4 epoch 方案）；
     * liveKey 提供 = activeOverlay 通道（键 = 调用方构造的实时签名，含选择态与
     * 拖动坐标，绕开 epoch 缓存体系）。两通道各自缓存/排队，互不挤占。
     */
    getDrawRecording(data: unknown, frame: ToolRenderFrameContext, values: ToolValues,
        liveKey?: string): RecInstruction<string>[] | undefined {
        if(this.state === 'errored' || !this.canDraw)
            return undefined
        const key = liveKey ?? this.drawKey(frame, values)
        const cached = liveKey === undefined ? this.drawCache : this.activeCache
        if(cached?.key === key)
            return cached.intrs
        const pending = liveKey === undefined ? this.pendingDraw : this.pendingActive
        const inFlightKey = liveKey === undefined ? this.drawInFlightKey : this.activeInFlightKey
        //pending 未消费时不重复；在途同键亦不重复积累（修复 B）
        if(pending?.key !== key && inFlightKey !== key){
            const req: PendingDrawRequest = { key, data, frame, values: plainJson(values) }
            if(liveKey === undefined)
                this.pendingDraw = req
            else
                this.pendingActive = req
        }
        if(!this.drawFlushScheduled){
            this.drawFlushScheduled = true
            queueMicrotask(() => this.flushDraw())
        }
        return undefined
    }

    private async flushDraw(){
        this.drawFlushScheduled = false
        if(this.drawInFlight || this.state === 'errored')
            return
        //activeOverlay 通道优先（实时性敏感；main 请求留在队列下一微任务处理）
        const isActive = this.pendingActive !== undefined
        const req = this.pendingActive ?? this.pendingDraw
        if(!req)
            return
        if(isActive)
            this.pendingActive = undefined
        else
            this.pendingDraw = undefined
        this.drawInFlight = true
        //登记在途键（修复 B）：往返期间同键 miss 不再重复积累
        if(isActive)
            this.activeInFlightKey = req.key
        else
            this.drawInFlightKey = req.key
        try{
            const res = await this.session.invoke('customToolHost.draw', req.data, req.frame, req.values)
            if(isToolUnitError(res)){
                //单帧抛错非致命：缓存空录制（签名变化前不再请求），warn 由批次 C 的调用面决定
                console.warn(`[customTool] 工具 ${this.id} 绘制抛错：${res.$unitError}`)
                if(isActive)
                    this.activeCache = { key: req.key, intrs: [] }
                else
                    this.drawCache = { key: req.key, intrs: [] }
                this.recVersion++
                this.flushSettleWaiters()
                //activeOverlay 通道到达不调 onUpdate（修复 D）：录制只画在 activeCvs，
                //50ms tick 自动回放最新缓存，主画布整帧渲染纯浪费
                if(!isActive)
                    this.onUpdate()
                return
            }
            const err = validateRecInstructions(res)
            if(err)
                throw new Error(`draw 录制校验失败：${err}`)
            if(isActive)
                this.activeCache = { key: req.key, intrs: res as RecInstruction<string>[] }
            else
                this.drawCache = { key: req.key, intrs: res as RecInstruction<string>[] }
            this.recVersion++
            this.flushSettleWaiters()
            //activeOverlay 通道到达不调 onUpdate（修复 D）：录制只画在 activeCvs，
            //50ms tick 自动回放最新缓存，主画布整帧渲染纯浪费
            if(!isActive)
                this.onUpdate()
        }catch(e){
            console.warn(`[customTool] draw 批量调用失败（工具 ${this.id}）：`, e)
            this.fail(e instanceof Error ? e.message : String(e))
        }finally{
            this.drawInFlight = false
            if(isActive)
                this.activeInFlightKey = undefined
            else
                this.drawInFlightKey = undefined
            if((this.pendingDraw || this.pendingActive) && !this.drawFlushScheduled){
                this.drawFlushScheduled = true
                queueMicrotask(() => this.flushDraw())
            }
        }
    }

    // ===== action 管线 =====

    /**
     * 执行按钮 action（宿主唯一入口，触发纪律见 §5.3）：invoke → 校验返回结构
     * （saveOps 白名单/文件载荷/ui 声明）→ 可信结果交调用方应用。
     * 脚本抛错/结构非法/校验失败均以抛错表达（面板捕获展示，工具不 errored）。
     */
    async action(name: string, values: ToolValues, data: unknown): Promise<ToolActionResult> {
        if(this.state === 'errored')
            throw new Error(this.errorMessage ?? '工具不可用')
        if(!this.canAction)
            throw new Error('脚本未提供 onAction')
        //values 是 pinia 响应式对象（config.customToolParams 条目），postMessage
        //无法克隆 Proxy——invoke 前摊平为纯 JSON（data 由 collect 保证纯 JSON）
        const res = await this.session.invoke('customToolHost.onAction', name, plainJson(values), data)
        if(isToolUnitError(res))
            throw new Error(res.$unitError)
        if(!res || typeof res !== 'object' || Array.isArray(res))
            throw new Error('onAction 返回结构非法（应为对象）')
        const r = res as { saveOps?: unknown, files?: unknown, ui?: unknown }
        const out: ToolActionResult = {}
        if(r.saveOps !== undefined){
            const { ops, error } = validateToolSaveOps(r.saveOps)
            if(error)
                throw new Error(`saveOps 校验失败：${error}`)
            out.saveOps = ops
        }
        if(r.files !== undefined){
            if(!Array.isArray(r.files))
                throw new Error('files 必须是数组')
            const files: { name: string, file: ToolFilePayload }[] = []
            for(const [i, f] of (r.files as unknown[]).entries()){
                if(!f || typeof f !== 'object')
                    throw new Error(`files[${i}] 必须是对象`)
                const fe = f as { name?: unknown, file?: unknown }
                const err = validateToolFilePayload(fe.name, fe.file)
                if(err)
                    throw new Error(`files[${i}] 校验失败：${err}`)
                files.push({ name: fe.name as string, file: fe.file as ToolFilePayload })
            }
            out.files = files
        }
        if(r.ui !== undefined){
            const { decls, errors } = validateToolUiDecls(r.ui)
            errors.forEach(e => console.warn(`[customTool] 工具 ${this.id} 的动态 ui 声明非法：${e}，该项已丢弃`))
            if(decls.length === 0)
                throw new Error('动态 ui 声明无有效项')
            out.uiDecls = decls
        }
        return out
    }
}

/** 真实沙箱会话工厂（iframe 模式，浏览器强隔离） */
function defaultSessionFactory(code: string, onFatal: (message: string) => void, callTimeoutMs: number,
    onFile?: (name: string, file: ToolFilePayload) => void,
    onSelect?: (payload: ToolSelectPayload) => void,
    onFocusView?: (payload: ToolFocusViewPayload) => void): CustomToolSessionLike {
    return createSandboxSession(buildSandboxToolCode(code), {
        apis: [{ name: 'toolHost', methods: ['emitFile', 'select', 'focusView'] }],
        handlers: {
            //沙箱→宿主文件产出：宿主侧校验（失败 throw → 沙箱侧调用以错误拒绝，脚本能感知）
            'toolHost.emitFile': (name: unknown, file: unknown) => {
                const err = validateToolFilePayload(name, file)
                if(err)
                    throw new Error(err)
                onFile?.(name as string, file as ToolFilePayload)
            },
            //§12 选中态：结构校验后交宿主应用（id 存在性预检在应用侧，失败 throw 沙箱可感知）
            'toolHost.select': (payload: unknown) => {
                const err = validateToolSelectPayload(payload)
                if(err)
                    throw new Error(err)
                onSelect?.(payload as ToolSelectPayload)
            },
            //§12 视口：同上
            'toolHost.focusView': (payload: unknown) => {
                const err = validateToolFocusViewPayload(payload)
                if(err)
                    throw new Error(err)
                onFocusView?.(payload as ToolFocusViewPayload)
            }
        },
        callTimeoutMs,
        onError: onFatal
    })
}

export interface CreateSandboxedCustomToolOptions {
    /** 单次调用超时（默认 10000ms） */
    callTimeoutMs?: number
    /** 沙箱 emitFile 的接收回调（文件列表 store 接线；校验已在此通路完成） */
    onFile?: (name: string, file: ToolFilePayload) => void
    /** §12 沙箱 toolHost.select 的宿主应用回调（视图状态接线；校验已在此通路完成） */
    onSelect?: (payload: ToolSelectPayload) => void
    /** §12 沙箱 toolHost.focusView 的宿主应用回调（视口接线；校验已在此通路完成） */
    onFocusView?: (payload: ToolFocusViewPayload) => void
    /** 录制到达/状态变化时的回调（默认触发非编辑重绘；测试可换绑） */
    onUpdate?: () => void
    /** 测试/特殊环境注入的会话工厂；缺省用真实 createSandboxSession */
    sessionFactory?: (code: string, onFatal: (message: string) => void, callTimeoutMs: number) => CustomToolSessionLike
}

/**
 * 加载并注册一个沙箱工具：创建常驻会话 → toolMeta 握手（ui/needs/layer 声明
 * 逐项校验降级，白名单过滤）→ 以 registerKey 注册进注册表。
 * 握手失败（脚本顶层错误/未注册 customTool/id 非法/超时）时 terminate 并 reject。
 * 注册 key 由调用方指定（`customToolRegistryKeyOf(条目id)` 派生 key），与脚本自报
 * id 解耦（对齐 staStyle 资源化先例）。
 */
export async function createSandboxedCustomTool(code: string, registerKey: string, options?: CreateSandboxedCustomToolOptions): Promise<SandboxedCustomTool> {
    const factory = options?.sessionFactory
        ?? ((c: string, onFatal: (m: string) => void, t: number) => defaultSessionFactory(c, onFatal, t, options?.onFile, options?.onSelect, options?.onFocusView))
    let toolRef: SandboxedCustomTool | undefined
    const session = factory(code, msg => toolRef?.fail(msg), options?.callTimeoutMs ?? 10000)
    let meta: { id?: unknown, displayName?: unknown, ui?: unknown, needs?: unknown, layer?: unknown, canDraw?: unknown, canAction?: unknown }
    try{
        meta = await session.invoke('customToolHost.toolMeta') as typeof meta
    }catch(e){
        session.terminate()
        throw e
    }
    if(typeof meta?.id !== 'string' || !meta.id){
        session.terminate()
        throw new Error('沙箱工具必须提供字符串 id')
    }
    const displayName = typeof meta.displayName === 'string' ? meta.displayName : meta.id
    //ui 声明：逐项降级（非法项 warn+丢弃，与 styleParams 先例一致）
    const { decls: uiDecls, errors } = validateToolUiDecls(meta.ui)
    errors.forEach(e => console.warn(`[customTool] 工具 ${meta.id} 的 ui 声明非法：${e}，该项已丢弃`))
    //needs 白名单过滤
    const needs: CustomToolNeedsSlice[] = Array.isArray(meta.needs)
        ? [...new Set(meta.needs.filter((n): n is CustomToolNeedsSlice =>
            typeof n === 'string' && (CUSTOM_TOOL_NEED_SLICES as readonly string[]).includes(n)))]
        : []
    //layer 白名单（9 mainCvs 锚点 + activeOverlay；非法/缺省 = 不绘制）
    let layer: CustomToolLayer | undefined
    if(typeof meta.layer === 'string' && (CUSTOM_TOOL_ALL_LAYERS as readonly string[]).includes(meta.layer))
        layer = meta.layer as CustomToolLayer
    else if(meta.layer !== undefined)
        console.warn(`[customTool] 工具 ${meta.id} 声明了非法 layer（${String(meta.layer)}），按不绘制处理`)
    const tool = new SandboxedCustomTool(registerKey, displayName, session, {
        uiDecls, needs, layer,
        canDraw: meta.canDraw === true, canAction: meta.canAction === true
    }, options?.onUpdate)
    toolRef = tool
    tool.markReady()
    registerCustomTool(tool)
    return tool
}

/**
 * 上传前的握手预检（§7 批次 D 剩余，对齐 staStyle 上传"预览失败即中止"的先例）：
 * 用临时 key 真实创建一次沙箱会话并完成 toolMeta 握手——脚本能注册、声明
 * 结构合法即通过；失败抛错（调用方展示并中止上传）。预检成功的临时工具随即
 * 销毁注销，不进入注册表（真正的加载由 ensureAllLoaded 负责）。
 */
export async function precheckCustomToolCode(
    code: string,
    sessionFactory?: CreateSandboxedCustomToolOptions['sessionFactory']
): Promise<void> {
    const tempKey = `precheck:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`
    let tool: SandboxedCustomTool | undefined
    try {
        tool = await createSandboxedCustomTool(code, tempKey, {
            sessionFactory,
            onUpdate: () => {}
        })
    }
    catch (e) {
        throw new Error(`工具脚本握手失败：${e instanceof Error ? e.message : String(e)}`)
    }
    finally {
        if (tool) {
            tool.dispose()
            unregisterCustomTool(tempKey)
        }
    }
}
