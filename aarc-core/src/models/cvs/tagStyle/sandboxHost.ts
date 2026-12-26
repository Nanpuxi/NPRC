// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { createSandboxSession } from "@aurouscia/sandbox-runner"
import { useEnvStore } from "aarc-core/models/stores/envStore"
import { useConfigStore } from "aarc-core/models/stores/configStore"
import { playRecInstructions } from "../recordCanvas/adapters"
import { onRecImageReady } from "../recordCanvas/imgCache"
import { resolveStyleParams, validateStyleParamDecls, StyleParamDecl, StyleParamValues } from "../recordCanvas/params"
import {
    RecInstruction, isRecDeferRecording, isRecNoneRecording, isRecUnitError,
    recDeferRecording, shiftRecInstructions
} from "../recordCanvas/types"
import { defaultTagStyle } from "./defaultTagStyle"
import { bumpTagStyleRecsVersion, registerTagStyle } from "./registry"
import { stripTagInfo, tagInfoStamp } from "./collect"
import {
    TagCanvas, TagInfo, TagMeta, TagPaint, TagRenderFrameContext, TagStyle
} from "./types"
import { validateTagInstructions, validateTagMeta } from "./validate"

/**
 * 沙箱样式宿主（docs/diy-tag-style/README.md §3.5，2026-10-29 批次 C；
 * 机制对标 docs/diy-sta-style/sandbox.md 第 5 节）。
 *
 * 模型：用户脚本在沙箱内 register('tagStyle', { id, displayName, drawTag, meta? })，
 * 录制只在数据签名变化时经一次批量 invoke 发生；回放/缓存/降级全部在宿主侧同步完成。
 * SandboxedTagStyle 实现同步 TagStyle 接口，与 recCache 的签名缓存组合：
 * recCache 在签名未命中时调用本类的 drawTag（传入 RecCanvasRecorder）——
 * 本类内部缓存命中 → 把录制播进 recorder；未命中 → 陈旧回放或委托目标兜底
 * 当帧 + 积累到批量请求（microtask 合帧，一次 invoke 往返），到达后 recVersion++
 * 使 recCache 签名失配重录。加载失败 / invoke 超时 / 校验不通过 → errored，
 * 永久回退 default。
 *
 * 未命中的当帧渲染（2026-12-07 闪烁修复，docs/diy/symmetry-sta-tag.md）：
 * 上一份录制为内容 → 按 pos 差值平移后播进 recorder（陈旧回放，签名失配后
 * 延续旧外观一两帧，不出现内置默认样式的闪烁）；上一份为 none（显式隐藏）→
 * 保持隐藏；无旧录制/旧为 defer/导出帧 → 委托目标兜底（与 staStyle 同口径，
 * 导出必须拿真实内容，陈旧内容不可外流）。staStyle 侧维持"当帧默认兜底"
 * 不变（active 高频路径防连发，两侧此点有意不对齐）。
 *
 * 与 SandboxedStaStyle 的差异：单管线（无团/链接）、无多槽协议；
 * active 标签由 recCache 短路（不进本类）。
 */

/** 宿主侧对沙箱会话的最小抽象（createSandboxSession 天然满足；测试可注入本地假会话） */
export interface TagStyleSessionLike {
    invoke(path: string, ...args: unknown[]): Promise<unknown>
    terminate(): void
}

/**
 * 录制到达后的默认重绘：委托 envStore.sandboxUpdateRerender 统一门控
 * （拖动/框选进行中跳过；导出中跳过；激活对象静止在位时跳过并挂起，
 * 下次 pureClick 提交/点空白时统一拣拾，不会漏样式）。
 * 经 rerenderNonEditing 渲染：录制到达不改存档数据，不得触发"渲染即改动"
 */
export function tagStyleUpdateRerender(){
    useEnvStore().sandboxUpdateRerender('tagStyle')
}

export type SandboxTagStyleState = 'loading' | 'ready' | 'errored'

/** 录制到达/状态变化时的回调（默认触发整帧重绘） */
export interface SandboxedTagStyleOptions {
    onUpdate?: () => void
    /** 单次批量 invoke 超时（默认 10000ms） */
    callTimeoutMs?: number
    /**
     * defer 委托目标：命中 defer 录制或录制未命中当帧兜底时，改画本目标而非
     * 内置 default。缺省 = defaultTagStyle。由 chain.ts 在链解析时重接
     * （setDeferTarget）；errored 永久降级不受其影响（仍回 default）
     */
    deferTarget?: TagStyle
}

// ===== 沙箱内 prelude/epilogue =====
// prelude 包装 register 捕获用户样式对象，并提供 TagCanvas 录制实现；
// epilogue 注册宿主批量入口 tagStyleHost（drawTags/styleMeta/styleMetas）。
// 注意：register 必须同步顶层调用（epilogue 紧随其后读取捕获结果）。

const sandboxPrelude = `
var __tagStyle = undefined;
var __origRegister = register;
register = function(name, obj){
    if(name === 'tagStyle') __tagStyle = obj;
    return __origRegister(name, obj);
};
function __mkTagCanvas(){
    var instructions = [];
    var deferred = false;
    var nothing = false;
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
        //pattern 句柄与传输同形（可结构化克隆），直接返回标记；图片解码/未就绪跳过由宿主处理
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
        strokeText: function(t, x, y){ instructions.push({ op:'call', m:'strokeText', args:[t, x, y] }); },
        //委托 default：本标签交由 default（链中下一个）渲染（与已录内容混用时 defer 优先；
        //一笔不画也等价于委托，本方法用于"画了又反悔"或显式表达）
        deferToDefault: function(){ deferred = true; },
        //显式不画：本标签渲染为空（区别于"空着=委托 default"，隐藏必须显式）
        drawNothing: function(){ nothing = true; }
    };
    var props = { fillStyle:'#000000', strokeStyle:'#000000', lineWidth:1, globalAlpha:1,
        lineJoin:'miter', lineCap:'butt', font:{fontSize:10}, textAlign:'start', textBaseline:'alphabetic' };
    ['fillStyle','strokeStyle','lineWidth','globalAlpha','lineJoin','lineCap','font','textAlign','textBaseline'].forEach(function(p){
        Object.defineProperty(canvas, p, {
            get: function(){ return props[p]; },
            set: function(v){
                //渐变句柄不可结构化克隆：录为 $gradientRef 引用，回放时重建真实渐变
                if(v && typeof v === 'object' && typeof v.$gradientRef === 'number')
                    v = { $gradientRef: v.$gradientRef };
                props[p] = v; instructions.push({ op:'set', p:p, v:v });
            },
            enumerable: true
        });
    });
    return { canvas: canvas, instructions: instructions,
        isDeferred: function(){ return deferred; }, isNothing: function(){ return nothing; } };
}
`

const sandboxEpilogue = `
if(!__tagStyle)
    throw new Error('脚本必须同步顶层调用 register("tagStyle", { id, displayName, drawTag })');
if(typeof __tagStyle.drawTag !== 'function')
    throw new Error('tagStyle 必须提供 drawTag 方法');
__origRegister('tagStyleHost', {
    drawTags: function(infos, frame, paramsList){
        return infos.map(function(info, i){
            var r = __mkTagCanvas();
            try{
                var ret = __tagStyle.drawTag(info, r.canvas, frame, paramsList && paramsList[i]);
                //显式不画优先；其次"空着 = 默认"：一笔未画（空录制）等价于委托 default
                if(ret === 'none' || r.isNothing()) return [{ op:'none' }];
                if(ret === 'default' || r.isDeferred() || r.instructions.length === 0) return [{ op:'defer' }];
                return r.instructions;
            }catch(e){
                //单单元抛错不拖垮整批：返回错误标记，宿主按单元回退 default
                return { $unitError: String((e && e.message) || e) };
            }
        });
    },
    styleMeta: function(){
        return { id: __tagStyle.id, displayName: __tagStyle.displayName, params: __tagStyle.params };
    },
    styleMetas: function(infos, paramsList){
        return infos.map(function(info, i){
            if(typeof __tagStyle.meta !== 'function') return {};
            var m = __tagStyle.meta(info, paramsList && paramsList[i]);
            return (m === undefined || m === null) ? {} : m;
        });
    }
});
`

/** 拼接用户脚本与宿主 prelude/epilogue，得到送入沙箱的完整代码 */
export function buildSandboxTagStyleCode(userCode: string): string {
    return sandboxPrelude + '\n// ===== 用户样式脚本 =====\n' + userCode + '\n// ===== 宿主批量入口 =====\n' + sandboxEpilogue
}

// ===== 宿主侧 =====

/**
 * 沙箱内部缓存的单元签名：stripped info + frame（palette/exporting）
 * + 本样式决议参数（2026-11，diy-style-params：参数是录制输入，变化即重录）。
 * 不含样式 id/recVersion——本缓存按样式实例隔离，recVersion 由外层
 * （recCache）签名承担：录制到达 → recVersion++ → 外层签名失配重录 →
 * 本签名不变 → 内部缓存命中（对标 staStyle 的 pointStamp 与宿主指纹分层）
 */
function unitStamp(info: TagInfo, frame: TagRenderFrameContext, params: StyleParamValues): string {
    return JSON.stringify([stripTagInfo(info), frame, params])
}

export class SandboxedTagStyle implements TagStyle {
    readonly id: string
    readonly displayName: string
    state: SandboxTagStyleState = 'loading'
    errorMessage?: string
    /** TagStyle.recVersion：录制到达时递增，宿主（recCache）并入签名触发重录 */
    recVersion = 0
    /**
     * 样式声明的参数列表（2026-11，docs/diy-style-params/README.md）：
     * styleMeta 握手获得并经 validateStyleParamDecls 校验（批次 B 接线）；
     * 供参数编辑 UI 生成表单、供 effectiveParams 决议生效值。未声明 = 无参数
     */
    paramDecls?: readonly StyleParamDecl[]
    /** drawImage 图片解码完成订阅的注销函数（dispose/fail 时退订） */
    private unsubImages?: () => void
    private session: TagStyleSessionLike
    private onUpdate: () => void
    /** defer 委托目标（缺省 defaultTagStyle；样式链解析时重接） */
    private deferTarget: TagStyle | undefined
    private cache = new Map<string, { stamp: string, infoStamp: string, value: RecInstruction<TagPaint>[], pos: [number, number] }>()
    /** meta 随录制同批到达，按 info 级签名缓存（meta() 同步读缓存，未命中回 {}） */
    private metaCache = new Map<string, { stamp: string, value: TagMeta }>()
    private pending = new Map<string, { info: TagInfo, stamp: string, frame: TagRenderFrameContext, params: StyleParamValues }>()
    private flushScheduled = false
    private inFlight = false
    /** 在途批次的 key→stamp：在途期间同 key 同 stamp 的 miss 不再重复积累 */
    private inFlightStamps = new Map<string, string>()

    constructor(id: string, displayName: string, session: TagStyleSessionLike, options?: SandboxedTagStyleOptions){
        this.id = id
        this.displayName = displayName
        this.session = session
        this.onUpdate = options?.onUpdate ?? tagStyleUpdateRerender
        this.deferTarget = options?.deferTarget
        //drawImage 图片解码完成：录制可能录到了"缺图跳过"的 replay，bump 触发重录
        this.unsubImages = onRecImageReady(() => {
            if(this.state === 'errored')
                return
            this.recVersion++
            bumpTagStyleRecsVersion()
            this.onUpdate()
        })
    }

    /** 样式链解析时重接 defer 委托目标（下一个子样式；链尾传 defaultTagStyle） */
    setDeferTarget(target: TagStyle | undefined){
        this.deferTarget = target
    }
    /** 重接 onUpdate 帧回调（宿主换绑闭包用） */
    setOnUpdate(onUpdate: () => void){
        this.onUpdate = onUpdate
    }
    /** 是否有未完成的录制工作（待 flush/在途批次） */
    hasPendingRecordings(): boolean {
        return this.pending.size > 0 || this.flushScheduled || this.inFlight
    }
    /** 等待"录制管线排空"的回调：全部待录/在途批次 settle 或样式 errored 时放行 */
    private settleWaiters: (() => void)[] = []
    /**
     * 等待当前已积累/在途的录制工作全部落地（导出前预热渲染后调用；失败路径同样
     * 放行，不悬挂）。exporting 属于录制签名，导出帧相对编辑器缓存全部 miss——
     * 不等录制到达就正式渲染，导出物只能得到 defer 兜底（内置样式）内容
     * （对标 staStyle/sandboxHost.ts 的同名方法）
     */
    whenRecordingsSettled(): Promise<void> {
        if(!this.hasPendingRecordings())
            return Promise.resolve()
        return new Promise(res => this.settleWaiters.push(res))
    }
    private flushSettleWaiters(){
        const ws = this.settleWaiters
        this.settleWaiters = []
        ws.forEach(w => w())
    }
    /** defer 委托目标（缺省 defaultTagStyle） */
    private deferTo(): TagStyle {
        return this.deferTarget ?? defaultTagStyle
    }
    /**
     * 决议本样式的生效参数（2026-11，diy-style-params）：单元级预合并值
     * （info.styleParams = 标签 ?? 线 ?? 组，collect 填充） ?? config 全局值
     * （按本样式的注册表 key 取） ?? 声明默认值。未声明参数时恒 {}（零开销，
     * 行为与参数功能引入前一致）；决议结果进内部签名（unitStamp），参数变化 →
     * 签名失配 → 重录。注意与 chain.ts resolveTagChainParams（外层签名用）
     * 保持同一决议口径
     */
    private effectiveParams(unitValues?: StyleParamValues): StyleParamValues {
        if(!this.paramDecls)
            return {}
        return resolveStyleParams(this.paramDecls, useConfigStore().config.tagStyleParams[this.id], unitValues)
    }

    /** 顶层脚本出错/会话被终止时由工厂调用：永久降级 default */
    fail(message: string){
        if(this.state === 'errored')
            return
        this.state = 'errored'
        this.errorMessage = message
        this.session.terminate()
        this.unsubImages?.()
        //清空待录并放行等待者：errored 后 flush 早退不再消费 pendings，
        //不清空则 hasPendingRecordings 恒真、whenRecordingsSettled 悬挂
        this.pending.clear()
        this.flushSettleWaiters()
        console.warn(`[tagStyle] 沙箱样式 ${this.id} 出错，已回退 default：${message}`)
        bumpTagStyleRecsVersion()
        this.onUpdate()
    }
    /** 标记加载完成（createSandboxedTagStyle 在 styleMeta 握手成功后调用） */
    markReady(){
        if(this.state === 'loading')
            this.state = 'ready'
    }
    dispose(){
        this.unsubImages?.()
        this.session.terminate()
    }

    meta(info: TagInfo): TagMeta {
        if(this.state === 'errored')
            return {}
        const hit = this.metaCache.get(String(info.tag.id))
        //未命中（录制尚未到达/info 签名已变）：回 {}（宿主按 default 公式重测）
        return hit && hit.stamp === tagInfoStamp(info, this.effectiveParams(info.styleParams)) ? hit.value : {}
    }

    /**
     * 链式认领判定（chain.ts 的链式 meta 用）：按录制缓存查本样式对该标签的
     * 处置——content/none = 本样式认领（none 为显式画空，同样截断链）；
     * defer = 不认领，交给链中下一个；unknown = 录制未到达或信息签名已变。
     * 只读缓存，不触发录制请求
     */
    peekTagClaim(info: TagInfo): 'content' | 'none' | 'defer' | 'unknown' {
        if(this.state === 'errored')
            return 'defer'
        const hit = this.cache.get(String(info.tag.id))
        if(!hit || hit.infoStamp !== tagInfoStamp(info, this.effectiveParams(info.styleParams)))
            return 'unknown'
        if(isRecNoneRecording(hit.value))
            return 'none'
        if(isRecDeferRecording(hit.value))
            return 'defer'
        return 'content'
    }

    drawTag(info: TagInfo, ctx: TagCanvas, frame: TagRenderFrameContext): 'default' | 'none' | void {
        //errored 为终态：返回 'default' 让宿主（recCache）缓存 defer，永久回退
        if(this.state === 'errored')
            return 'default'
        const key = String(info.tag.id)
        const params = this.effectiveParams(info.styleParams)
        const stamp = unitStamp(info, frame, params)
        const hit = this.cache.get(key)
        if(hit && hit.stamp === stamp){
            //委托（return 'default' / deferToDefault / 空录制 / 单单元异常回退）：
            //交给委托目标（链中下一个或 default）；显式不画：渲染为空
            if(isRecDeferRecording(hit.value))
                return this.deferTo().drawTag(info, ctx, frame)
            if(isRecNoneRecording(hit.value))
                return 'none'
            //内容录制：播进调用方的画布（recCache 的 recorder → 重录为外层缓存）
            playRecInstructions(hit.value, ctx)
            return
        }
        //未命中：当帧渲染 + 积累录制请求（microtask 合帧批量 invoke）。
        //active 标签到不了这里（recCache 已短路当帧 default 兜底）。
        //当帧渲染的优先级（2026-12-07 闪烁修复，见本文件头注释）：
        //上一份录制为内容 → 按 pos 差值平移回放（陈旧回放，延续旧外观，不闪
        //内置默认样式）；上一份为 none → 保持隐藏；其余情况（无旧录制/旧为
        //defer/导出帧）→ 委托目标兜底——导出必须拿真实内容，陈旧内容不可外流
        let ret: 'default' | 'none' | void
        if(!frame.exporting && hit && !isRecDeferRecording(hit.value)){
            if(isRecNoneRecording(hit.value)){
                ret = 'none'
            }else{
                playRecInstructions(
                    shiftRecInstructions(hit.value, info.tag.pos[0] - hit.pos[0], info.tag.pos[1] - hit.pos[1]), ctx)
                ret = undefined
            }
        }else{
            ret = this.deferTo().drawTag(info, ctx, frame)
        }
        //同 key 同 stamp 已在在途批次中：等待其到达即可，不重复积累
        if(this.inFlightStamps.get(key) !== stamp)
            this.pending.set(key, { info, stamp, frame, params })
        if(!this.flushScheduled){
            this.flushScheduled = true
            queueMicrotask(() => this.flush())
        }
        return ret
    }

    private async flush(){
        this.flushScheduled = false
        if(this.inFlight || this.state === 'errored' || this.pending.size === 0)
            return
        const batch = [...this.pending.values()]
        this.pending.clear()
        this.inFlight = true
        this.inFlightStamps = new Map(batch.map(b => [String(b.info.tag.id), b.stamp]))
        try{
            const infos = batch.map(b => stripTagInfo(b.info))
            const paramsList = batch.map(b => b.params)
            const [res, metas] = await Promise.all([
                this.session.invoke('tagStyleHost.drawTags', infos, batch[0].frame, paramsList),
                //meta 与录制同批预取（tagStyleHost.styleMetas）；失败非致命——
                //录制才是渲染关键路径，meta 回退空对象（宿主按 default 公式重测）
                this.session.invoke('tagStyleHost.styleMetas', infos, paramsList).catch(e => {
                    console.warn(`[tagStyle] styleMetas 批量调用失败（样式 ${this.id}）：`, e)
                    return undefined
                })
            ])
            const list = res as unknown[]
            if(!Array.isArray(res) || list.length !== batch.length)
                throw new Error(`drawTags 返回结构非法（期望 ${batch.length} 份录制）`)
            const recs = list.map((u, i) => {
                //脚本对单条标签抛错：按单元回退 default（缓存 defer 标记，签名变化前不再请求）
                if(isRecUnitError(u)){
                    console.warn(`[tagStyle] 标签 ${batch[i].info.tag.id} 绘制时脚本抛错（样式 ${this.id}）：${u.$unitError}，该标签回退 default`)
                    return recDeferRecording<TagPaint>()
                }
                const err = validateTagInstructions(u)
                if(err)
                    throw new Error(`drawTags 第 ${i} 份录制校验失败：${err}`)
                return u as RecInstruction<TagPaint>[]
            })
            batch.forEach((b, i) => this.cache.set(String(b.info.tag.id), {
                stamp: b.stamp,
                infoStamp: tagInfoStamp(b.info, b.params),
                value: recs[i],
                pos: [b.info.tag.pos[0], b.info.tag.pos[1]]
            }))
            this.storeMetas(metas, batch.map(b => String(b.info.tag.id)), batch.map(b => tagInfoStamp(b.info, b.params)))
            this.recVersion++
            bumpTagStyleRecsVersion()
            //在途期间又积累了新签名单元：跳过本次重绘，最后 settle 的批次会触发
            if(this.pending.size === 0 && !this.flushScheduled)
                this.onUpdate()
        }catch(e){
            // 批量调用失败时附上入口与规模（postMessage 克隆失败等错误的原始信息不含上下文）
            console.warn(`[tagStyle] drawTags 批量调用失败（样式 ${this.id}，${batch.length} 条标签）：`, e)
            this.fail(e instanceof Error ? e.message : String(e))
        }finally{
            this.inFlight = false
            this.inFlightStamps.clear()
            if(this.pending.size > 0 && !this.flushScheduled){
                this.flushScheduled = true
                queueMicrotask(() => this.flush())
            }
            //全部批次落地（或失败放行）后唤醒导出前排空的等待者；
            //仍有后续批次时保持等待，由最后 settle 的批次放行
            if(!this.hasPendingRecordings())
                this.flushSettleWaiters()
        }
    }

    /** meta 批量结果入缓存：invoke 失败（undefined）时整体保持空 meta；
     *  结构非法/单份校验失败按单元回退空 meta（非致命，不触发 errored 降级） */
    private storeMetas(metas: unknown, keys: string[], stamps: string[]){
        if(metas === undefined)
            return
        if(!Array.isArray(metas) || metas.length !== keys.length){
            console.warn(`[tagStyle] styleMetas 返回结构非法（样式 ${this.id}，期望 ${keys.length} 份），meta 回退空对象`)
            return
        }
        metas.forEach((m, i) => {
            const err = validateTagMeta(m)
            if(err){
                console.warn(`[tagStyle] styleMetas 第 ${i} 份校验失败（样式 ${this.id}）：${err}，该单元 meta 回退空对象`)
                this.metaCache.set(keys[i], { stamp: stamps[i], value: {} })
                return
            }
            this.metaCache.set(keys[i], { stamp: stamps[i], value: m as TagMeta })
        })
    }
}

/** 真实沙箱会话工厂（iframe 模式，浏览器强隔离） */
function defaultSessionFactory(code: string, onFatal: (message: string) => void, callTimeoutMs: number): TagStyleSessionLike {
    return createSandboxSession(buildSandboxTagStyleCode(code), {
        apis: [],
        callTimeoutMs,
        onError: onFatal
    })
}

export interface CreateSandboxedTagStyleOptions extends SandboxedTagStyleOptions {
    /** 测试/特殊环境注入的会话工厂；缺省用真实 createSandboxSession */
    sessionFactory?: (code: string, onFatal: (message: string) => void, callTimeoutMs: number) => TagStyleSessionLike
}

/**
 * 加载并注册一个沙箱样式：创建常驻会话 → styleMeta 握手 →
 * 以 `registerKey` 注册进样式注册表。握手失败（脚本顶层错误/未注册 tagStyle/超时）时 reject。
 * 之后由 `config.tagStyleChain` 选用（未知 id 回退 default）。
 * 注册 key 由调用方指定（资源化场景为条目派生 key），与脚本自报的 id 解耦；
 * 脚本自报 id/displayName 仅作展示元数据。
 */
export async function createSandboxedTagStyle(code: string, registerKey: string, options?: CreateSandboxedTagStyleOptions): Promise<SandboxedTagStyle> {
    const factory = options?.sessionFactory ?? defaultSessionFactory
    let styleRef: SandboxedTagStyle | undefined
    const session = factory(code, msg => styleRef?.fail(msg), options?.callTimeoutMs ?? 10000)
    let meta: { id?: unknown, displayName?: unknown, params?: unknown }
    try{
        meta = await session.invoke('tagStyleHost.styleMeta') as { id?: unknown, displayName?: unknown, params?: unknown }
    }catch(e){
        session.terminate()
        throw e
    }
    if(typeof meta?.id !== 'string' || !meta.id){
        session.terminate()
        throw new Error('沙箱样式必须提供字符串 id')
    }
    const displayName = typeof meta.displayName === 'string' ? meta.displayName : meta.id
    const style = new SandboxedTagStyle(registerKey, displayName, session, options)
    //参数声明（2026-11，diy-style-params）：逐项校验，非法项 warn+丢弃（非致命）；
    //全部非法/未声明 → paramDecls 保持 undefined（无参数）
    const { decls, errors } = validateStyleParamDecls(meta.params)
    errors.forEach(e => console.warn(`[tagStyle] 样式 ${meta.id} 的参数声明非法：${e}，该项已丢弃`))
    if(decls.length > 0)
        style.paramDecls = decls
    styleRef = style
    style.markReady()
    registerTagStyle(style)
    return style
}

/**
 * 一次性运行样式脚本：对调用方给定的样例标签录制绘制指令（不进缓存、不进注册表），
 * 会话用完即 terminate。供资源头像渲染（tagStyle/avatar.ts）使用；
 * 握手/invoke/校验任一失败均抛错（预览失败 = 脚本不可用）。
 * 与宿主运行时同一语义：脚本单单元抛错归一为 defer 录制（defaultTagStyle 依赖
 * 执行适配器 raw 逃生门，无法离线录制，故 defer 保留标记、由回放方用真实 ctx
 * 画 default）；显式 none 保留标记（回放方跳过）；结构非法/校验失败仍抛错。
 */
export async function recordTagStyleSamples(
    code: string,
    infos: TagInfo[],
    frame: TagRenderFrameContext,
    options?: CreateSandboxedTagStyleOptions,
    /** 预览参数覆盖（样式画廊页参数面板用）：按声明键覆盖默认值，不限 scope——
     * lab 是预览工具，用户想看到任意声明参数的变体。值经 resolveStyleParams
     * 校验/钳制（同时作为全球层与单元层传入，scope 过滤后恰好全覆盖） */
    paramsOverride?: StyleParamValues
): Promise<RecInstruction<TagPaint>[][]> {
    const factory = options?.sessionFactory ?? defaultSessionFactory
    const session = factory(code, () => {}, options?.callTimeoutMs ?? 10000)
    try{
        const meta = await session.invoke('tagStyleHost.styleMeta') as { id?: unknown, params?: unknown }
        if(typeof meta?.id !== 'string' || !meta.id)
            throw new Error('沙箱样式必须提供字符串 id')
        //参数声明（diy-style-params）：一次性预览拿不到用户配置，paramsList 一律用
        //声明默认值构造（每单元独立拷贝，防脚本改值串扰）；非法声明 warn+丢弃
        //（与运行时握手同一校验器/同一降级语义）
        const { decls, errors } = validateStyleParamDecls(meta.params)
        errors.forEach(e => console.warn(`[tagStyle] 预览录制的参数声明非法：${e}，该项已丢弃`))
        const defaultParams: StyleParamValues = decls.length > 0 ? resolveStyleParams(decls, undefined, undefined) : {}
        const effectiveParams: StyleParamValues = paramsOverride && decls.length > 0
            ? resolveStyleParams(decls, paramsOverride, paramsOverride)
            : defaultParams
        const res = await session.invoke('tagStyleHost.drawTags',
            infos.map(stripTagInfo), frame, infos.map(() => ({ ...effectiveParams })))
        if(!Array.isArray(res) || res.length !== infos.length)
            throw new Error(`drawTags 返回结构非法（期望 ${infos.length} 份录制）`)
        return (res as unknown[]).map((u, i) => {
            //单单元抛错：与宿主运行时同语义归一为 defer（回放方画 default）
            if(isRecUnitError(u))
                return recDeferRecording<TagPaint>()
            const err = validateTagInstructions(u)
            if(err)
                throw new Error(`drawTags 第 ${i} 份录制校验失败：${err}`)
            return u as RecInstruction<TagPaint>[]
        })
    }finally{
        session.terminate()
    }
}

/**
 * 只取样式脚本的参数声明（styleMeta 握手 + 与运行时同一校验器/降级语义），
 * 不录制任何样例。供样式画廊页生成参数调整面板用（会话用完即 terminate；
 * 调用方自行按 code 缓存结果）。
 */
export async function fetchTagStyleParamDecls(
    code: string,
    options?: CreateSandboxedTagStyleOptions
): Promise<StyleParamDecl[]> {
    const factory = options?.sessionFactory ?? defaultSessionFactory
    const session = factory(code, () => {}, options?.callTimeoutMs ?? 10000)
    try{
        const meta = await session.invoke('tagStyleHost.styleMeta') as { params?: unknown }
        const { decls, errors } = validateStyleParamDecls(meta?.params)
        errors.forEach(e => console.warn(`[tagStyle] 参数声明非法：${e}，该项已丢弃`))
        return decls
    }finally{
        session.terminate()
    }
}
