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
import { Coord } from "aarc-core/models/coord"
import { noopStaCanvas, playStaInstructions, StaCanvasRecorder } from "./adapters"
import { onStaImageReady } from "./imgCache"
import { defaultStaStyle } from "./defaultStaStyle"
import { bumpStaStyleRecsVersion, registerStaStyle } from "./registry"
import {
    isStaDeferRecording, isStaNoneRecording, isStaUnitError, staDeferRecording,
    StaClusterInfo, StaClusterLayeredCanvas, StaClusterZOrder, StaInstruction, StaLinkInfo, StaLinkLayeredCanvas, StaMeta,
    StaPointInfo, StaRenderFrameContext, StaCanvas, StationStyle
} from "./types"
import { resolveClusterStyleParams, resolveStyleParams, stripStyleParamValues, validateStyleParamDecls, StyleParamDecl, StyleParamValues } from "../recordCanvas/params"
import { validateStaInstructions, validateStaMeta } from "./validate"

/**
 * 沙箱样式宿主（docs/diy-sta-style/sandbox.md，原 diy-sta-style.md 第 5 节）。
 *
 * 模型：用户脚本在沙箱内 register('staStyle', { id, displayName, drawPoint, drawCluster })，
 * 录制只在数据签名变化时经一次批量 invoke 发生；回放/缓存/降级全部在宿主侧同步完成。
 * SandboxedStaStyle 实现同步 StationStyle 接口：缓存命中 → 把录制写进当前 StaCanvas；
 * 未命中 → default 兜底当帧 + 积累到批量请求（microtask 合帧，一次 invoke 往返）；
 * 加载失败 / invoke 超时 / 校验不通过 → errored，永久回退 default（5.5）。
 */

/** 宿主侧对沙箱会话的最小抽象（createSandboxSession 天然满足；测试可注入本地假会话） */
export interface StaStyleSessionLike {
    invoke(path: string, ...args: unknown[]): Promise<unknown>
    terminate(): void
}

/**
 * 录制到达后的默认重绘：委托 envStore.sandboxUpdateRerender 统一门控
 * （拖动/框选进行中跳过；导出中跳过；激活对象静止在位时跳过并挂起，
 * 下次 pureClick 提交/点空白时统一拣拾，不会漏样式）。
 * 经 rerenderNonEditing 渲染：录制到达不改存档数据，不得触发"渲染即改动"
 * （否则初始进入使用样式的存档会因沙箱异步加载完成被误标未保存、阻止离开）
 */
export function staStyleUpdateRerender(){
    useEnvStore().sandboxUpdateRerender('staStyle')
}

export type SandboxStyleState = 'loading' | 'ready' | 'errored'

/** 录制到达/状态变化时的回调（默认触发整帧重绘） */
export interface SandboxedStaStyleOptions {
    onUpdate?: () => void
    /** 单次批量 invoke 超时（默认 10000ms） */
    callTimeoutMs?: number
    /**
     * defer 委托目标（2026-10-23 样式链）：命中 defer 录制或录制未命中当帧兜底时，
     * 改画本目标而非内置 default。缺省 = defaultStaStyle。由 chain.ts 在链解析时
     * 重接（setDeferTarget）；errored 永久降级不受其影响（仍回 default）
     */
    deferTarget?: StationStyle
}

// ===== 沙箱内 prelude/epilogue =====
// prelude 包装 register 捕获用户样式对象，并提供 StaCanvas 录制实现；
// epilogue 注册宿主批量入口 staStyleHost（drawPoints/drawClusters/styleMeta/styleMetas）。
// 注意：register 必须同步顶层调用（epilogue 紧随其后读取捕获结果）。

const sandboxPrelude = `
var __staStyle = undefined;
var __origRegister = register;
register = function(name, obj){
    if(name === 'staStyle') __staStyle = obj;
    return __origRegister(name, obj);
};
function __mkStaCanvas(){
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
        //委托 default：本画布所属单元/槽位交由 default 渲染（与已录内容混用时 defer 优先；
        //一笔不画也等价于委托，本方法用于"画了又反悔"或显式表达）
        deferToDefault: function(){ deferred = true; },
        //显式不画：本画布所属单元/槽位渲染为空（区别于"空着=委托 default"，隐藏必须显式）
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
if(!__staStyle)
    throw new Error('脚本必须同步顶层调用 register("staStyle", { id, displayName, drawPoint, drawCluster })');
if(typeof __staStyle.drawPoint !== 'function' || typeof __staStyle.drawCluster !== 'function')
    throw new Error('staStyle 必须提供 drawPoint 与 drawCluster 方法');
__origRegister('staStyleHost', {
    drawPoints: function(infos, frame, paramsList){
        return infos.map(function(info, i){
            var r = __mkStaCanvas();
            try{
                var ret = __staStyle.drawPoint(info, r.canvas, frame, paramsList && paramsList[i]);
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
    drawClusters: function(infos, frame, paramsList){
        return infos.map(function(info, i){
            var carpet = __mkStaCanvas(), body = __mkStaCanvas(), core = __mkStaCanvas(), linkMark = __mkStaCanvas(), top = __mkStaCanvas();
            try{
                var ret = __staStyle.drawCluster(info, { carpet: carpet.canvas, body: body.canvas, core: core.canvas, linkMark: linkMark.canvas, top: top.canvas }, frame, paramsList && paramsList[i]);
                var deferAll = ret === 'default', noneAll = ret === 'none';
                var pick = function(r){
                    if(noneAll || r.isNothing()) return [{ op:'none' }];
                    if(deferAll || r.isDeferred() || r.instructions.length === 0) return [{ op:'defer' }];
                    return r.instructions;
                };
                return { carpet: pick(carpet), body: pick(body), core: pick(core), linkMark: pick(linkMark), top: pick(top) };
            }catch(e){
                return { $unitError: String((e && e.message) || e) };
            }
        });
    },
    //pointLink 绘制（2026-10-23，可选能力）：脚本未提供 drawLink 时全部槽位委托 default
    drawLinks: function(infos, frame, paramsList){
        if(typeof __staStyle.drawLink !== 'function')
            return infos.map(function(){
                return { carpet: [{ op:'defer' }], body: [{ op:'defer' }], core: [{ op:'defer' }] };
            });
        return infos.map(function(info, i){
            var carpet = __mkStaCanvas(), body = __mkStaCanvas(), core = __mkStaCanvas();
            try{
                var ret = __staStyle.drawLink(info, { carpet: carpet.canvas, body: body.canvas, core: core.canvas }, frame, paramsList && paramsList[i]);
                var deferAll = ret === 'default', noneAll = ret === 'none';
                var pick = function(r){
                    if(noneAll || r.isNothing()) return [{ op:'none' }];
                    if(deferAll || r.isDeferred() || r.instructions.length === 0) return [{ op:'defer' }];
                    return r.instructions;
                };
                return { carpet: pick(carpet), body: pick(body), core: pick(core) };
            }catch(e){
                return { $unitError: String((e && e.message) || e) };
            }
        });
    },
    styleMeta: function(){
        return { id: __staStyle.id, displayName: __staStyle.displayName, clusterZOrder: __staStyle.clusterZOrder, params: __staStyle.params };
    },
    styleMetas: function(infos, paramsList){
        return infos.map(function(info, i){
            if(typeof __staStyle.meta !== 'function') return {};
            var m = __staStyle.meta(info, paramsList && paramsList[i]);
            return (m === undefined || m === null) ? {} : m;
        });
    }
});
`

/** 拼接用户脚本与宿主 prelude/epilogue，得到送入沙箱的完整代码 */
export function buildSandboxStyleCode(userCode: string): string {
    return sandboxPrelude + '\n// ===== 用户样式脚本 =====\n' + userCode + '\n// ===== 宿主批量入口 =====\n' + sandboxEpilogue
}

// ===== 宿主侧 =====

/**
 * 转成可结构化克隆的纯数据（经 postMessage 送进沙箱，Proxy 无法克隆）：
 * - tangent/nameNormal 惰性 getter 在此求值并摊平为纯数据：既送入沙箱，也进入 stamp——
 *   邻点移动/站名拖动 → 切线/站名法向变化 → stamp 失配 → 重录
 *   （文档第 3 节"切线方向的签名影响"）
 * - pos/nameP 等字段直接引用 pinia 响应式存档（collectPointInfo 的 pos: pt.pos），
 *   必须逐字段拷贝；color.ref 虽为新建对象，一并拷贝兜底
 */
export function stripPointInfo(info: StaPointInfo){
    const nn = info.nameNormal
    return {
        id: info.id,
        pos: [info.pos[0], info.pos[1]],
        dir: info.dir,
        free: info.free,
        sta: info.sta,
        size: info.size,
        relatedLines: info.relatedLines.map(l => {
            const t = l.tangent
            return {
                id: l.id, parent: l.parent, type: l.type, locked: l.locked, width: l.width,
                nameShort: l.nameShort,
                staNumber: l.staNumber,
                runningDir: l.runningDir,
                tangent: t ? {
                    prev: t.prev ? [t.prev[0], t.prev[1]] as [number, number] : undefined,
                    next: t.next ? [t.next[0], t.next[1]] as [number, number] : undefined
                } : undefined,
                color: { base: l.color.base, ref: { ...l.color.ref } }
            }
        }),
        active: info.active,
        name: info.name,
        nameS: info.nameS,
        nameP: info.nameP ? [info.nameP[0], info.nameP[1]] : undefined,
        nameNormal: nn ? [nn[0], nn[1]] : undefined,
        inCluster: info.inCluster,
        inLinkCluster: info.inLinkCluster,
        cvsSize: info.cvsSize ? [info.cvsSize[0], info.cvsSize[1]] : undefined,
        styleParams: stripStyleParamValues(info.styleParams)
    }
}
/** 同 stripPointInfo：outline/bbox/成员点都可能引用响应式数据，逐字段拷贝 */
export function stripClusterInfo(info: StaClusterInfo){
    return {
        pts: info.pts.map(stripPointInfo),
        outline: info.outline.map(c => [c[0], c[1]]),
        maxStaSize: info.maxStaSize,
        isFromLink: info.isFromLink,
        bbox: [info.bbox[0], info.bbox[1], info.bbox[2], info.bbox[3]],
        ill: info.ill,
        cvsSize: info.cvsSize ? [info.cvsSize[0], info.cvsSize[1]] : undefined
    }
}
function pointStamp(info: StaPointInfo, frame: StaRenderFrameContext, params: StyleParamValues): string {
    return JSON.stringify([stripPointInfo(info), frame, params])
}
function clusterStamp(info: StaClusterInfo, frame: StaRenderFrameContext, params: StyleParamValues): string {
    return JSON.stringify([{
        pts: info.pts.map(stripPointInfo),
        outline: info.outline,
        maxStaSize: info.maxStaSize,
        isFromLink: info.isFromLink,
        bbox: info.bbox,
        ill: info.ill,
        cvsSize: info.cvsSize
    }, frame, params])
}
function clusterKey(info: StaClusterInfo): string {
    return info.pts.map(p => p.id).sort((a, b) => a - b).join(',')
}
/** 链接稳定 key：排序端点 id + type（同 pointLinkCvsWorker.linkKey） */
function linkKey(info: StaLinkInfo): string {
    const [a, b] = info.endIds[0] <= info.endIds[1]
        ? [info.endIds[0], info.endIds[1]]
        : [info.endIds[1], info.endIds[0]]
    return `${a}-${b}|${info.type}`
}
/** 同 stripPointInfo：逐字段拷贝，active 进签名（同点级 active 语义） */
function stripLinkInfo(info: StaLinkInfo){
    return {
        endIds: info.endIds,
        pts: [[info.pts[0][0], info.pts[0][1]], [info.pts[1][0], info.pts[1][1]]] as [Coord, Coord],
        type: info.type,
        sizeRatio: info.sizeRatio,
        staEnds: info.staEnds,
        endSizes: info.endSizes,
        active: info.active
    }
}
function linkStamp(info: StaLinkInfo, frame: StaRenderFrameContext, params: StyleParamValues): string {
    return JSON.stringify([stripLinkInfo(info), frame, params])
}
/**
 * meta 缓存的 stamp：meta 只依赖 info（几何/尺寸），不随帧上下文（palette/exporting）变，
 * 故用 stripped info + 本样式决议参数（2026-11，diy-style-params：meta 也接收 params，
 * 参数变化须使 meta 缓存/认领探针失效）的 JSON 作 stamp——meta() 接口无 frame 参数，
 * 无法复用录制 stamp
 */
function pointMetaStamp(info: StaPointInfo, params: StyleParamValues): string {
    return JSON.stringify([stripPointInfo(info), params])
}
function clusterMetaStamp(info: StaClusterInfo, params: StyleParamValues): string {
    return JSON.stringify([stripClusterInfo(info), params])
}

/** 录制缓存的分桶上限（每单元按帧签名分桶）：编辑器帧 + 导出帧两桶覆盖常规场景 */
const REC_CACHE_BUCKET_LIMIT = 2

/**
 * 单单元录制缓存桶（2026-10-31）：frame（exporting/transparentMode/palette）属于录制
 * 签名，导出帧与编辑器帧签名恒不同——每单元单条缓存会在导出/编辑间来回覆盖、每次
 * 切换都全量重录。按帧签名（frameKey）分桶并存后，导出录制不再顶掉编辑器帧缓存
 */
interface RecBucket<T> {
    frameKey: string
    stamp: string
    value: T
}
/** 点级桶附带 info 级签名（peekPointClaim 的新鲜度判定口径与 meta 缓存一致，不含 frame） */
type PointRecBucket = RecBucket<StaInstruction[]> & { infoStamp: string }
function bucketFind<B extends { stamp: string }>(buckets: B[] | undefined, stamp: string): B | undefined {
    return buckets?.find(b => b.stamp === stamp)
}
/** 同帧桶内原位替换；异帧另占一桶，超上限先进先出淘汰 */
function bucketPut<B extends { frameKey: string }>(buckets: B[] | undefined, entry: B): B[] {
    const list = buckets ?? []
    const idx = list.findIndex(b => b.frameKey === entry.frameKey)
    if(idx >= 0)
        list[idx] = entry
    else{
        list.push(entry)
        if(list.length > REC_CACHE_BUCKET_LIMIT)
            list.shift()
    }
    return list
}

interface ClusterSlotsRec {
    carpet: StaInstruction[]
    body: StaInstruction[]
    core: StaInstruction[]
    linkMark: StaInstruction[]
    /** 顶层标记槽（2026-10-31 四层协议）：在链接 core 之后回放 */
    top: StaInstruction[]
}

/** pointLink 三槽录制（drawLinks 批量入口的单元结果） */
export interface LinkSlotsRec {
    carpet: StaInstruction[]
    body: StaInstruction[]
    core: StaInstruction[]
}

/** 一次性录制的样例结果（预览缩略图/画廊页用） */
export interface StaStyleSampleRecordings {
    points: StaInstruction[][]
    clusters: ClusterSlotsRec[]
    links: LinkSlotsRec[]
    /** 脚本声明的团+连线叠放次序（styleMeta 握手；非法值视为缺省），供画廊按声明顺序回放 */
    clusterZOrder?: StaClusterZOrder
}

export class SandboxedStaStyle implements StationStyle {
    readonly id: string
    readonly displayName: string
    /** 团+连线叠放次序（脚本静态声明，styleMeta 握手获得；缺省 undefined = 'over'） */
    readonly clusterZOrder?: StaClusterZOrder
    /**
     * 样式声明的参数列表（2026-11，docs/diy-style-params/README.md）：
     * styleMeta 握手获得并经 validateStyleParamDecls 校验（批次 B 接线）；
     * 供参数编辑 UI 生成表单、供 effectiveParams 决议生效值。未声明 = 无参数
     */
    paramDecls?: readonly StyleParamDecl[]
    state: SandboxStyleState = 'loading'
    errorMessage?: string
    /** StationStyle.recVersion：录制到达时递增，宿主并入团级录制指纹触发重录 */
    recVersion = 0
    /** drawImage 图片解码完成订阅的注销函数（dispose/fail 时退订） */
    private unsubImages?: () => void
    private session: StaStyleSessionLike
    private onUpdate: () => void
    /** defer 委托目标（缺省 defaultStaStyle；样式链解析时重接） */
    private deferTarget: StationStyle | undefined
    private pointCache = new Map<string, PointRecBucket[]>()
    private clusterCache = new Map<string, RecBucket<ClusterSlotsRec>[]>()
    private linkCache = new Map<string, RecBucket<LinkSlotsRec>[]>()
    /** meta 随录制同批到达，按 info 级 stamp 缓存（meta() 同步读缓存，未命中回 {}） */
    private pointMetaCache = new Map<string, { stamp: string, value: StaMeta }>()
    private clusterMetaCache = new Map<string, { stamp: string, value: StaMeta }>()
    private pendingPoints = new Map<string, { info: StaPointInfo, stamp: string, frame: StaRenderFrameContext, params: StyleParamValues }>()
    private pendingClusters = new Map<string, { info: StaClusterInfo, stamp: string, frame: StaRenderFrameContext, params: StyleParamValues }>()
    private pendingLinks = new Map<string, { info: StaLinkInfo, stamp: string, frame: StaRenderFrameContext, params: StyleParamValues }>()
    private pointFlushScheduled = false
    private clusterFlushScheduled = false
    private linkFlushScheduled = false
    private pointInFlight = false
    private clusterInFlight = false
    private linkInFlight = false
    /** 在途批次的 key→stamp：在途期间同 key 同 stamp 的 miss 不再重复积累。
     *  否则"批次 A 到达 → 重绘 → 批次 B 的单元又 miss → 重新积累 → finally 排出重复 invoke →
     *  重复批次到达再触发一次重绘"，一次切换会多两次整帧渲染 */
    private pointInFlightStamps = new Map<string, string>()
    private clusterInFlightStamps = new Map<string, string>()
    private linkInFlightStamps = new Map<string, string>()

    constructor(id: string, displayName: string, session: StaStyleSessionLike, options?: SandboxedStaStyleOptions, clusterZOrder?: StaClusterZOrder){
        this.id = id
        this.displayName = displayName
        this.session = session
        this.onUpdate = options?.onUpdate ?? staStyleUpdateRerender
        this.deferTarget = options?.deferTarget
        this.clusterZOrder = clusterZOrder
        //drawImage 图片解码完成：团级可能录到了"缺图跳过"的 replay，bump 触发重录；
        //点级靠重绘时执行适配器查缓存补图
        this.unsubImages = onStaImageReady(() => {
            if(this.state === 'errored')
                return
            this.recVersion++
            bumpStaStyleRecsVersion()
            this.onUpdate()
        })
    }

    /** 样式链解析时重接 defer 委托目标（下一个子样式；链尾传 defaultStaStyle） */
    setDeferTarget(target: StationStyle | undefined){
        this.deferTarget = target
    }
    /** 重接 onUpdate 帧回调（宿主换绑闭包用；如画廊页复用常驻会话时每轮 run 换绑） */
    setOnUpdate(onUpdate: () => void){
        this.onUpdate = onUpdate
    }
    /** 是否有未完成的录制工作（待 flush/在途批次）——宿主据此区分"录制很慢未到"
     *  与"本帧无可录单元"，避免用固定超时把前者误判为完成 */
    hasPendingRecordings(): boolean {
        return this.pendingPoints.size > 0 || this.pointFlushScheduled || this.pointInFlight
            || this.pendingClusters.size > 0 || this.clusterFlushScheduled || this.clusterInFlight
            || this.pendingLinks.size > 0 || this.linkFlushScheduled || this.linkInFlight
    }
    /** 等待"录制管线排空"的回调：全部待录/在途批次 settle 或样式 errored 时放行 */
    private settleWaiters: (() => void)[] = []
    /**
     * 等待当前已积累/在途的录制工作全部落地（导出前预热渲染后调用；失败路径同样
     * 放行，不悬挂）。exporting 属于录制签名，导出帧相对编辑器缓存全部 miss——
     * 不等录制到达就正式渲染，导出物只能得到 defer 兜底（内置样式）内容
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
    /** defer 委托目标（缺省 defaultStaStyle） */
    private deferTo(): StationStyle {
        return this.deferTarget ?? defaultStaStyle
    }
    /**
     * 决议本样式的生效参数（2026-11，diy-style-params）：单元级覆盖 ?? config 全局值
     * （按本样式的注册表 key 取） ?? 声明默认值。点级直接传本点覆盖；团级用
     * clusterEffectiveParams（clusterUnique 聚合成员覆盖）；链接无单元级来源，
     * 只看全局值（端点覆盖不聚合，v1 语义）。未声明参数时恒 {}（零开销，行为与
     * 参数功能引入前一致）；决议结果进录制 stamp，参数变化 → stamp 失配 → 重录
     */
    private effectiveParams(unitValues?: StyleParamValues): StyleParamValues {
        if(!this.paramDecls)
            return {}
        return resolveStyleParams(this.paramDecls, useConfigStore().config.staStyleParams[this.id], unitValues)
    }

    /**
     * 团级生效参数（2026-11-03 clusterUnique 机制，drawCluster/团 meta 用）：
     * clusterUnique（缺省 true）的声明自动聚合成员点覆盖（首个有效值 ?? 全局 ??
     * 默认），用户编辑任一成员全团一致跟随；clusterUnique: false 的声明只看全局值，
     * 成员差异由脚本读 info.pts[i].styleParams 自行聚合。成员原始值已在团 strip/
     * 外层指纹里，聚合结果随参数变化自动重录
     */
    private clusterEffectiveParams(info: StaClusterInfo): StyleParamValues {
        if(!this.paramDecls)
            return {}
        return resolveClusterStyleParams(this.paramDecls,
            useConfigStore().config.staStyleParams[this.id],
            info.pts.map(p => p.styleParams))
    }

    /** 顶层脚本出错/会话被终止时由工厂调用：永久降级 default（5.5） */
    fail(message: string){
        if(this.state === 'errored')
            return
        this.state = 'errored'
        this.errorMessage = message
        this.session.terminate()
        this.unsubImages?.()
        //清空待录并放行等待者：errored 后 flush 早退不再消费 pendings，
        //不清空则 hasPendingRecordings 恒真、whenRecordingsSettled 悬挂
        this.pendingPoints.clear()
        this.pendingClusters.clear()
        this.pendingLinks.clear()
        this.flushSettleWaiters()
        console.warn(`[staStyle] 沙箱样式 ${this.id} 出错，已回退 default：${message}`)
        bumpStaStyleRecsVersion()
        this.onUpdate()
    }
    /** 标记加载完成（createSandboxedStaStyle 在 styleMeta 握手成功后调用） */
    markReady(){
        if(this.state === 'loading')
            this.state = 'ready'
    }
    dispose(){
        this.unsubImages?.()
        this.session.terminate()
    }

    meta(info: StaPointInfo | StaClusterInfo): StaMeta {
        if(this.state === 'errored')
            return defaultStaStyle.meta(info)
        const isCluster = 'outline' in info
        const pt = info as StaPointInfo, cl = info as StaClusterInfo
        const key = isCluster ? clusterKey(cl) : String(pt.id)
        //团级 meta 用团级决议（clusterUnique 聚合成员覆盖），点级 meta 用本点覆盖
        const params = isCluster ? this.clusterEffectiveParams(cl) : this.effectiveParams(pt.styleParams)
        const stamp = isCluster ? clusterMetaStamp(cl, params) : pointMetaStamp(pt, params)
        const hit = (isCluster ? this.clusterMetaCache : this.pointMetaCache).get(key)
        //未命中（录制尚未到达/stamp 已变）：与 default 一致返回空，等待随录制到达
        return hit && hit.stamp === stamp ? hit.value : {}
    }

    /**
     * 点级"认领"判定（2026-10-23 样式链 meta 解析用）：按录制缓存查本样式对该点的
     * 处置——content/none = 本样式认领（none 为显式画空，同样截断链）；defer = 不
     * 认领，交给链中下一个；unknown = 录制未到达或信息签名已变，当帧无法判定。
     * 新鲜度用与 meta 缓存同口径的信息签名（不含 frame，meta() 无 frame 参数）；
     * 只读缓存，不触发录制请求
     */
    peekPointClaim(info: StaPointInfo): 'content' | 'none' | 'defer' | 'unknown' {
        if(this.state === 'errored')
            return 'defer'
        const hit = this.pointCache.get(String(info.id))?.find(b => b.infoStamp === pointMetaStamp(info, this.effectiveParams(info.styleParams)))
        if(!hit)
            return 'unknown'
        if(isStaNoneRecording(hit.value))
            return 'none'
        if(isStaDeferRecording(hit.value))
            return 'defer'
        return 'content'
    }

    drawPoint(info: StaPointInfo, ctx: StaCanvas, frame: StaRenderFrameContext){
        if(this.state === 'errored'){
            defaultStaStyle.drawPoint(info, ctx, frame)
            return
        }
        const key = String(info.id)
        const params = this.effectiveParams(info.styleParams)
        const stamp = pointStamp(info, frame, params)
        const hit = bucketFind(this.pointCache.get(key), stamp)
        if(hit){
            //委托 default（return 'default' / deferToDefault / 空录制 / 单单元异常回退）：
            //以 default 渲染；显式不画（return 'none' / drawNothing）：渲染为空
            if(isStaDeferRecording(hit.value))
                this.deferTo().drawPoint(info, ctx, frame)
            else if(!isStaNoneRecording(hit.value))
                playStaInstructions(hit.value, ctx)
            return
        }
        //未命中：当帧 default 兜底（含 active 高频路径，见文档 4.1 要点）。
        //active 单元（选中/拖动中）不积累录制请求：其签名随拖动高频变化，
        //"到达 → 整帧重绘 → 签名又变 → 再请求"会连发主画布渲染
        this.deferTo().drawPoint(info, ctx, frame)
        if(info.active)
            return
        //同 key 同 stamp 已在在途批次中：等待其到达即可，不重复积累
        if(this.pointInFlightStamps.get(key) !== stamp)
            this.pendingPoints.set(key, { info, stamp, frame, params })
        if(!this.pointFlushScheduled){
            this.pointFlushScheduled = true
            queueMicrotask(() => this.flushPoints())
        }
    }

    drawCluster(info: StaClusterInfo, slots: StaClusterLayeredCanvas, frame: StaRenderFrameContext){
        if(this.state === 'errored'){
            defaultStaStyle.drawCluster(info, slots, frame)
            return
        }
        const key = clusterKey(info)
        const params = this.clusterEffectiveParams(info)
        const stamp = clusterStamp(info, frame, params)
        const hit = bucketFind(this.clusterCache.get(key), stamp)
        if(hit){
            const v = hit.value
            const defers = {
                carpet: isStaDeferRecording(v.carpet),
                body: isStaDeferRecording(v.body),
                core: isStaDeferRecording(v.core),
                linkMark: isStaDeferRecording(v.linkMark),
                top: isStaDeferRecording(v.top)
            }
            if(defers.carpet || defers.body || defers.core || (slots.linkMark && defers.linkMark) || defers.top){
                //委托槽（含空槽归一）：以 defer 目标补画；非委托槽传 noop 画布，
                //避免 default 内容混入自定义录制
                this.deferTo().drawCluster(info, {
                    carpet: defers.carpet ? slots.carpet : noopStaCanvas,
                    body: defers.body ? slots.body : noopStaCanvas,
                    core: defers.core ? slots.core : noopStaCanvas,
                    linkMark: slots.linkMark ? (defers.linkMark ? slots.linkMark : noopStaCanvas) : undefined,
                    top: defers.top ? slots.top : noopStaCanvas
                }, frame)
            }
            //自定义槽回放；显式不画（none）的槽跳过
            const playSlot = (rec: StaInstruction[], canvas: StaCanvas) => {
                if(!isStaDeferRecording(rec) && !isStaNoneRecording(rec))
                    playStaInstructions(rec, canvas)
            }
            playSlot(v.carpet, slots.carpet)
            playSlot(v.body, slots.body)
            playSlot(v.core, slots.core)
            if(slots.linkMark)
                playSlot(v.linkMark, slots.linkMark)
            playSlot(v.top, slots.top)
            return
        }
        this.deferTo().drawCluster(info, slots, frame)
        //团内含有 active 成员点（正在被拖动）时同理不积累录制请求
        if(info.pts.some(p => p.active))
            return
        //同 key 同 stamp 已在在途批次中：等待其到达即可，不重复积累
        if(this.clusterInFlightStamps.get(key) !== stamp)
            this.pendingClusters.set(key, { info, stamp, frame, params })
        if(!this.clusterFlushScheduled){
            this.clusterFlushScheduled = true
            queueMicrotask(() => this.flushClusters())
        }
    }

    drawLink(info: StaLinkInfo, layers: StaLinkLayeredCanvas, frame: StaRenderFrameContext){
        if(this.state === 'errored'){
            defaultStaStyle.drawLink?.(info, layers, frame)
            return
        }
        const key = linkKey(info)
        const params = this.effectiveParams()
        const stamp = linkStamp(info, frame, params)
        const hit = bucketFind(this.linkCache.get(key), stamp)
        if(hit){
            const v = hit.value
            const defers = {
                carpet: isStaDeferRecording(v.carpet),
                body: isStaDeferRecording(v.body),
                core: isStaDeferRecording(v.core)
            }
            if(defers.carpet || defers.body || defers.core){
                //委托槽（含空槽归一）：以 defer 目标补画；非委托槽传 noop 画布，
                //避免目标内容混入自定义录制
                this.deferTo().drawLink?.(info, {
                    carpet: defers.carpet ? layers.carpet : noopStaCanvas,
                    body: defers.body ? layers.body : noopStaCanvas,
                    core: defers.core ? layers.core : noopStaCanvas
                }, frame)
            }
            //自定义槽回放；显式不画（none）的槽跳过
            const playSlot = (rec: StaInstruction[], canvas: StaCanvas) => {
                if(!isStaDeferRecording(rec) && !isStaNoneRecording(rec))
                    playStaInstructions(rec, canvas)
            }
            playSlot(v.carpet, layers.carpet)
            playSlot(v.body, layers.body)
            playSlot(v.core, layers.core)
            return
        }
        this.deferTo().drawLink?.(info, layers, frame)
        //含 active 端点（拖动中）时不积累录制请求（签名随拖动高频变化，同点级策略）
        if(info.active)
            return
        //同 key 同 stamp 已在在途批次中：等待其到达即可，不重复积累
        if(this.linkInFlightStamps.get(key) !== stamp)
            this.pendingLinks.set(key, { info, stamp, frame, params })
        if(!this.linkFlushScheduled){
            this.linkFlushScheduled = true
            queueMicrotask(() => this.flushLinks())
        }
    }

    private async flushPoints(){
        this.pointFlushScheduled = false
        if(this.pointInFlight || this.state === 'errored' || this.pendingPoints.size === 0)
            return
        const batch = [...this.pendingPoints.values()]
        this.pendingPoints.clear()
        this.pointInFlight = true
        this.pointInFlightStamps = new Map(batch.map(b => [String(b.info.id), b.stamp]))
        try{
            const infos = batch.map(b => stripPointInfo(b.info))
            const paramsList = batch.map(b => b.params)
            const [res, metas] = await Promise.all([
                this.session.invoke('staStyleHost.drawPoints', infos, batch[0].frame, paramsList),
                //meta 与录制同批预取（staStyleHost.styleMetas）；失败非致命——
                //录制才是渲染关键路径，meta 回退空对象（等价 default）
                this.session.invoke('staStyleHost.styleMetas', infos, paramsList).catch(e => {
                    console.warn(`[staStyle] styleMetas 批量调用失败（样式 ${this.id}）：`, e)
                    return undefined
                })
            ])
            const list = res as unknown[]
            if(!Array.isArray(res) || list.length !== batch.length)
                throw new Error(`drawPoints 返回结构非法（期望 ${batch.length} 份录制）`)
            const recs = list.map((u, i) => {
                //脚本对单个点抛错：按单元回退 default（缓存 defer 标记，签名变化前不再请求）
                if(isStaUnitError(u)){
                    console.warn(`[staStyle] 点 ${batch[i].info.id} 绘制时脚本抛错（样式 ${this.id}）：${u.$unitError}，该点回退 default`)
                    return staDeferRecording()
                }
                const err = validateStaInstructions(u)
                if(err)
                    throw new Error(`drawPoints 第 ${i} 份录制校验失败：${err}`)
                return u as StaInstruction[]
            })
            batch.forEach((b, i) => {
                const key = String(b.info.id)
                this.pointCache.set(key, bucketPut(this.pointCache.get(key), {
                    frameKey: JSON.stringify(b.frame),
                    stamp: b.stamp,
                    infoStamp: pointMetaStamp(b.info, b.params),
                    value: recs[i]
                }))
            })
            this.storeMetas(metas, batch.map(b => String(b.info.id)), batch.map(b => pointMetaStamp(b.info, b.params)), this.pointMetaCache)
            this.afterRecordingsArrive('points')
        }catch(e){
            // 批量调用失败时附上入口与规模（postMessage 克隆失败等错误的原始信息不含上下文）
            console.warn(`[staStyle] drawPoints 批量调用失败（样式 ${this.id}，${batch.length} 个点）：`, e)
            this.fail(e instanceof Error ? e.message : String(e))
        }finally{
            this.pointInFlight = false
            this.pointInFlightStamps.clear()
            if(this.pendingPoints.size > 0 && !this.pointFlushScheduled){
                this.pointFlushScheduled = true
                queueMicrotask(() => this.flushPoints())
            }
        }
    }

    private async flushClusters(){
        this.clusterFlushScheduled = false
        if(this.clusterInFlight || this.state === 'errored' || this.pendingClusters.size === 0)
            return
        const batch = [...this.pendingClusters.entries()]
        this.pendingClusters.clear()
        this.clusterInFlight = true
        this.clusterInFlightStamps = new Map(batch.map(([key, b]) => [key, b.stamp]))
        try{
            const infos = batch.map(([, b]) => stripClusterInfo(b.info))
            const paramsList = batch.map(([, b]) => b.params)
            const [res, metas] = await Promise.all([
                this.session.invoke('staStyleHost.drawClusters', infos, batch[0][1].frame, paramsList),
                this.session.invoke('staStyleHost.styleMetas', infos, paramsList).catch(e => {
                    console.warn(`[staStyle] styleMetas 批量调用失败（样式 ${this.id}）：`, e)
                    return undefined
                })
            ])
            const list = res as unknown[]
            if(!Array.isArray(res) || list.length !== batch.length)
                throw new Error(`drawClusters 返回结构非法（期望 ${batch.length} 份录制）`)
            const recs = list.map((u, i) => {
                //脚本对单个团抛错：整团按单元回退 default（全槽 defer）
                if(isStaUnitError(u)){
                    console.warn(`[staStyle] 团 ${batch[i][0]} 绘制时脚本抛错（样式 ${this.id}）：${u.$unitError}，该团回退 default`)
                    return { carpet: staDeferRecording(), body: staDeferRecording(), core: staDeferRecording(), linkMark: staDeferRecording(), top: staDeferRecording() }
                }
                const slots = u as ClusterSlotsRec
                for(const slotName of ['carpet', 'body', 'core', 'linkMark', 'top'] as const){
                    const err = validateStaInstructions(slots?.[slotName])
                    if(err)
                        throw new Error(`drawClusters 第 ${i} 份录制 ${slotName} 槽校验失败：${err}`)
                }
                return slots
            })
            batch.forEach(([key, b], i) => this.clusterCache.set(key, bucketPut(this.clusterCache.get(key), {
                frameKey: JSON.stringify(b.frame), stamp: b.stamp, value: recs[i]
            })))
            this.storeMetas(metas, batch.map(([key]) => key), batch.map(([, b]) => clusterMetaStamp(b.info, b.params)), this.clusterMetaCache)
            this.afterRecordingsArrive('clusters')
        }catch(e){
            console.warn(`[staStyle] drawClusters 批量调用失败（样式 ${this.id}，${batch.length} 个团）：`, e)
            this.fail(e instanceof Error ? e.message : String(e))
        }finally{
            this.clusterInFlight = false
            this.clusterInFlightStamps.clear()
            if(this.pendingClusters.size > 0 && !this.clusterFlushScheduled){
                this.clusterFlushScheduled = true
                queueMicrotask(() => this.flushClusters())
            }
        }
    }

    private async flushLinks(){
        this.linkFlushScheduled = false
        if(this.linkInFlight || this.state === 'errored' || this.pendingLinks.size === 0)
            return
        const batch = [...this.pendingLinks.entries()]
        this.pendingLinks.clear()
        this.linkInFlight = true
        this.linkInFlightStamps = new Map(batch.map(([key, b]) => [key, b.stamp]))
        try{
            const infos = batch.map(([, b]) => stripLinkInfo(b.info))
            const res = await this.session.invoke('staStyleHost.drawLinks', infos, batch[0][1].frame, batch.map(([, b]) => b.params))
            const list = res as unknown[]
            if(!Array.isArray(res) || list.length !== batch.length)
                throw new Error(`drawLinks 返回结构非法（期望 ${batch.length} 份录制）`)
            const recs = list.map((u, i) => {
                //脚本对单条链接抛错：按单元回退 default（三槽全 defer）
                if(isStaUnitError(u)){
                    console.warn(`[staStyle] 链接 ${batch[i][0]} 绘制时脚本抛错（样式 ${this.id}）：${u.$unitError}，该链接回退 default`)
                    return { carpet: staDeferRecording(), body: staDeferRecording(), core: staDeferRecording() }
                }
                const slots = u as LinkSlotsRec
                for(const slotName of ['carpet', 'body', 'core'] as const){
                    const err = validateStaInstructions(slots?.[slotName])
                    if(err)
                        throw new Error(`drawLinks 第 ${i} 份录制 ${slotName} 槽校验失败：${err}`)
                }
                return slots
            })
            batch.forEach(([key, b], i) => this.linkCache.set(key, bucketPut(this.linkCache.get(key), {
                frameKey: JSON.stringify(b.frame), stamp: b.stamp, value: recs[i]
            })))
            this.afterRecordingsArrive('links')
        }catch(e){
            console.warn(`[staStyle] drawLinks 批量调用失败（样式 ${this.id}，${batch.length} 条链接）：`, e)
            this.fail(e instanceof Error ? e.message : String(e))
        }finally{
            this.linkInFlight = false
            this.linkInFlightStamps.clear()
            if(this.pendingLinks.size > 0 && !this.linkFlushScheduled){
                this.linkFlushScheduled = true
                queueMicrotask(() => this.flushLinks())
            }
        }
    }

    /** 除本条在途批次（即将 settle）外，是否还有录制工作未落地：
     *  另一管线在途/待 flush/有待录单元，或本管线在在途期间又积累了新签名单元。
     *  忙则本批次的重绘跳过——最后 settle 的批次会触发 onUpdate，不会漏；
     *  失败路径由 fail() 直接调 onUpdate（回退 default 帧），也不依赖本门控 */
    private recordingPipelinesBusy(self: 'points' | 'clusters' | 'links'): boolean {
        const pointsBusy = this.pendingPoints.size > 0 || this.pointFlushScheduled
            || (self !== 'points' && this.pointInFlight)
        const clustersBusy = this.pendingClusters.size > 0 || this.clusterFlushScheduled
            || (self !== 'clusters' && this.clusterInFlight)
        const linksBusy = this.pendingLinks.size > 0 || this.linkFlushScheduled
            || (self !== 'links' && this.linkInFlight)
        return pointsBusy || clustersBusy || linksBusy
    }

    private afterRecordingsArrive(source: 'points' | 'clusters' | 'links'){
        this.recVersion++
        bumpStaStyleRecsVersion()
        if(this.recordingPipelinesBusy(source))
            return
        this.flushSettleWaiters()
        this.onUpdate()
    }

    /** meta 批量结果入缓存：invoke 失败（undefined）时整体保持空 meta；
     *  结构非法/单份校验失败按单元回退空 meta（非致命，不触发 errored 降级） */
    private storeMetas(metas: unknown, keys: string[], stamps: string[], cache: Map<string, { stamp: string, value: StaMeta }>){
        if(metas === undefined)
            return
        if(!Array.isArray(metas) || metas.length !== keys.length){
            console.warn(`[staStyle] styleMetas 返回结构非法（样式 ${this.id}，期望 ${keys.length} 份），meta 回退空对象`)
            return
        }
        metas.forEach((m, i) => {
            const err = validateStaMeta(m)
            if(err){
                console.warn(`[staStyle] styleMetas 第 ${i} 份校验失败（样式 ${this.id}）：${err}，该单元 meta 回退空对象`)
                cache.set(keys[i], { stamp: stamps[i], value: {} })
                return
            }
            cache.set(keys[i], { stamp: stamps[i], value: m as StaMeta })
        })
    }
}

/** 真实沙箱会话工厂（iframe 模式，浏览器强隔离） */
function defaultSessionFactory(code: string, onFatal: (message: string) => void, callTimeoutMs: number): StaStyleSessionLike {
    return createSandboxSession(buildSandboxStyleCode(code), {
        apis: [],
        callTimeoutMs,
        onError: onFatal
    })
}

export interface CreateSandboxedStaStyleOptions extends SandboxedStaStyleOptions {
    /** 测试/特殊环境注入的会话工厂；缺省用真实 createSandboxSession */
    sessionFactory?: (code: string, onFatal: (message: string) => void, callTimeoutMs: number) => StaStyleSessionLike
}

/**
 * 加载并注册一个沙箱样式：创建常驻会话 → styleMeta 握手 →
 * 以 `registerKey` 注册进样式注册表。握手失败（脚本顶层错误/未注册 staStyle/超时）时 reject。
 * 之后由 `config.staStyleChain` 选用（未知 id 回退 default）。
 * 注册 key 由调用方指定（资源化场景为 `staStyleRegistryKeyOf(条目id)` 派生 key），
 * 与脚本自报的 id 解耦；脚本自报 id/displayName 仅作展示元数据
 * （见 docs/resources/StaStyle变为资源.md 决策 3）。
 */
export async function createSandboxedStaStyle(code: string, registerKey: string, options?: CreateSandboxedStaStyleOptions): Promise<SandboxedStaStyle> {
    const factory = options?.sessionFactory ?? defaultSessionFactory
    let styleRef: SandboxedStaStyle | undefined
    const session = factory(code, msg => styleRef?.fail(msg), options?.callTimeoutMs ?? 10000)
    let meta: { id?: unknown, displayName?: unknown, clusterZOrder?: unknown, params?: unknown }
    try{
        meta = await session.invoke('staStyleHost.styleMeta') as { id?: unknown, displayName?: unknown, clusterZOrder?: unknown, params?: unknown }
    }catch(e){
        session.terminate()
        throw e
    }
    if(typeof meta?.id !== 'string' || !meta.id){
        session.terminate()
        throw new Error('沙箱样式必须提供字符串 id')
    }
    const displayName = typeof meta.displayName === 'string' ? meta.displayName : meta.id
    //团+连线叠放次序（2026-10-27）：仅接受 'over'/'under'，非法值非致命——warn 后按缺省处理
    let clusterZOrder: StaClusterZOrder | undefined
    if(meta.clusterZOrder === 'over' || meta.clusterZOrder === 'under')
        clusterZOrder = meta.clusterZOrder
    else if(meta.clusterZOrder !== undefined)
        console.warn(`[staStyle] 样式 ${meta.id} 声明了非法 clusterZOrder（${String(meta.clusterZOrder)}），按缺省 'over' 处理`)
    const style = new SandboxedStaStyle(registerKey, displayName, session, options, clusterZOrder)
    //参数声明（2026-11，diy-style-params）：逐项校验，非法项 warn+丢弃（非致命，
    //同 clusterZOrder 先例）；全部非法/未声明 → paramDecls 保持 undefined（无参数）
    const { decls, errors } = validateStyleParamDecls(meta.params)
    errors.forEach(e => console.warn(`[staStyle] 样式 ${meta.id} 的参数声明非法：${e}，该项已丢弃`))
    if(decls.length > 0)
        style.paramDecls = decls
    styleRef = style
    style.markReady()
    registerStaStyle(style)
    return style
}

/**
 * 一次性运行样式脚本：对调用方给定的样例点/团/链接录制绘制指令（不进缓存、不进注册表），
 * 会话用完即 terminate。供资源头像渲染（staStyle/avatar.ts）与样式画廊页使用；
 * 握手/invoke/校验任一失败均抛错（预览失败 = 脚本不可用）。
 * 与宿主运行时同一语义：脚本单单元抛错/显式 defer 的以 default 录制替换（槽级 defer
 * 只替换该槽），展示与运行时一致；结构非法/校验失败仍抛错。
 */
export async function recordStaStyleSamples(
    code: string,
    points: StaPointInfo[],
    clusters: StaClusterInfo[],
    frame: StaRenderFrameContext,
    options?: CreateSandboxedStaStyleOptions,
    links?: StaLinkInfo[],
    /** 预览参数覆盖（样式画廊页参数面板用）：按声明键覆盖默认值，不限 scope——
     * lab 是预览工具，用户想看到任意声明参数的变体。值经 resolveStyleParams
     * 校验/钳制（同时作为全球层与单元层传入，scope 过滤后恰好全覆盖） */
    paramsOverride?: StyleParamValues
): Promise<StaStyleSampleRecordings> {
    const factory = options?.sessionFactory ?? defaultSessionFactory
    const session = factory(code, () => {}, options?.callTimeoutMs ?? 10000)
    try{
        const meta = await session.invoke('staStyleHost.styleMeta') as { clusterZOrder?: unknown, params?: unknown }
        const clusterZOrder: StaClusterZOrder | undefined =
            meta?.clusterZOrder === 'over' || meta?.clusterZOrder === 'under' ? meta.clusterZOrder : undefined
        //参数声明（diy-style-params）：一次性预览拿不到用户配置，paramsList 一律用
        //声明默认值构造（每单元独立拷贝，防脚本改值串扰）；非法声明 warn+丢弃
        //（与运行时握手同一校验器/同一降级语义）
        const { decls, errors } = validateStyleParamDecls(meta?.params)
        errors.forEach(e => console.warn(`[staStyle] 预览录制的参数声明非法：${e}，该项已丢弃`))
        const defaultParams: StyleParamValues = decls.length > 0 ? resolveStyleParams(decls, undefined, undefined) : {}
        const effectiveParams: StyleParamValues = paramsOverride && decls.length > 0
            ? resolveStyleParams(decls, paramsOverride, paramsOverride)
            : defaultParams
        const ptRes = await session.invoke('staStyleHost.drawPoints',
            points.map(stripPointInfo), frame, points.map(() => ({ ...effectiveParams })))
        if(!Array.isArray(ptRes) || ptRes.length !== points.length)
            throw new Error(`drawPoints 返回结构非法（期望 ${points.length} 份录制）`)
        //与宿主运行时同一语义：脚本单单元抛错/显式 defer 的以 default 录制替换，
        //预览展示与运行时一致；结构非法/校验失败仍抛错——预览失败即脚本不可用
        const ptList = (ptRes as unknown[]).map((u, i) => {
            if(isStaUnitError(u) || isStaDeferRecording(u)){
                const r = new StaCanvasRecorder()
                defaultStaStyle.drawPoint(points[i], r, frame)
                return r.instructions
            }
            const err = validateStaInstructions(u)
            if(err)
                throw new Error(`drawPoints 第 ${i} 份录制校验失败：${err}`)
            return u as StaInstruction[]
        })
        const clRes = await session.invoke('staStyleHost.drawClusters',
            clusters.map(stripClusterInfo), frame, clusters.map(() => ({ ...effectiveParams })))
        if(!Array.isArray(clRes) || clRes.length !== clusters.length)
            throw new Error(`drawClusters 返回结构非法（期望 ${clusters.length} 份录制）`)
        const clList = (clRes as unknown[]).map((u, i) => {
            const recordDefault = () => {
                const s = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder(), linkMark: new StaCanvasRecorder(), top: new StaCanvasRecorder() }
                defaultStaStyle.drawCluster(clusters[i], s, frame)
                return s
            }
            if(isStaUnitError(u)){
                const s = recordDefault()
                return { carpet: s.carpet.instructions, body: s.body.instructions, core: s.core.instructions, linkMark: s.linkMark.instructions, top: s.top.instructions }
            }
            const slots = u as ClusterSlotsRec
            for(const slotName of ['carpet', 'body', 'core', 'linkMark', 'top'] as const){
                const err = validateStaInstructions(slots?.[slotName])
                if(err)
                    throw new Error(`drawClusters 第 ${i} 份录制 ${slotName} 槽校验失败：${err}`)
            }
            if(isStaDeferRecording(slots.carpet) || isStaDeferRecording(slots.body)
                || isStaDeferRecording(slots.core) || isStaDeferRecording(slots.linkMark)
                || isStaDeferRecording(slots.top)){
                const s = recordDefault()
                if(isStaDeferRecording(slots.carpet)) slots.carpet = s.carpet.instructions
                if(isStaDeferRecording(slots.body)) slots.body = s.body.instructions
                if(isStaDeferRecording(slots.core)) slots.core = s.core.instructions
                if(isStaDeferRecording(slots.linkMark)) slots.linkMark = s.linkMark.instructions
                if(isStaDeferRecording(slots.top)) slots.top = s.top.instructions
            }
            return slots
        })
        const lkList: LinkSlotsRec[] = []
        if(links && links.length > 0){
            const lkRes = await session.invoke('staStyleHost.drawLinks',
                links.map(stripLinkInfo), frame, links.map(() => ({ ...effectiveParams })))
            if(!Array.isArray(lkRes) || lkRes.length !== links.length)
                throw new Error(`drawLinks 返回结构非法（期望 ${links.length} 份录制）`)
            for(const [i, u] of (lkRes as unknown[]).entries()){
                const recordDefault = () => {
                    const s = { carpet: new StaCanvasRecorder(), body: new StaCanvasRecorder(), core: new StaCanvasRecorder() }
                    defaultStaStyle.drawLink?.(links[i], s, frame)
                    return s
                }
                if(isStaUnitError(u)){
                    const s = recordDefault()
                    lkList.push({ carpet: s.carpet.instructions, body: s.body.instructions, core: s.core.instructions })
                    continue
                }
                const slots = u as LinkSlotsRec
                for(const slotName of ['carpet', 'body', 'core'] as const){
                    const err = validateStaInstructions(slots?.[slotName])
                    if(err)
                        throw new Error(`drawLinks 第 ${i} 份录制 ${slotName} 槽校验失败：${err}`)
                }
                if(isStaDeferRecording(slots.carpet) || isStaDeferRecording(slots.body)
                    || isStaDeferRecording(slots.core)){
                    const s = recordDefault()
                    if(isStaDeferRecording(slots.carpet)) slots.carpet = s.carpet.instructions
                    if(isStaDeferRecording(slots.body)) slots.body = s.body.instructions
                    if(isStaDeferRecording(slots.core)) slots.core = s.core.instructions
                }
                lkList.push(slots)
            }
        }
        return { points: ptList, clusters: clList, links: lkList, clusterZOrder }
    }finally{
        session.terminate()
    }
}

/**
 * 只取样式脚本的参数声明（styleMeta 握手 + 与运行时同一校验器/降级语义），
 * 不录制任何样例。供样式画廊页生成参数调整面板用（会话用完即 terminate；
 * 调用方自行按 code 缓存结果）。
 */
export async function fetchStaStyleParamDecls(
    code: string,
    options?: CreateSandboxedStaStyleOptions
): Promise<StyleParamDecl[]> {
    const factory = options?.sessionFactory ?? defaultSessionFactory
    const session = factory(code, () => {}, options?.callTimeoutMs ?? 10000)
    try{
        const meta = await session.invoke('staStyleHost.styleMeta') as { params?: unknown }
        const { decls, errors } = validateStyleParamDecls(meta?.params)
        errors.forEach(e => console.warn(`[staStyle] 参数声明非法：${e}，该项已丢弃`))
        return decls
    }finally{
        session.terminate()
    }
}
