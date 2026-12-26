// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { TextTag } from "aarc-core/models/save"
import { Coord, QuadCoord } from "aarc-core/models/coord"
import { toQuadCoord } from "aarc-core/utils/coordUtils/coordRect"
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore"
import { useTextTagRectStore } from "aarc-core/models/stores/saveDerived/textTagRectStore"
import { CvsContext } from "../common/cvsContext"
import { RecCanvasExecutor, RecCanvasRecorder, replayRecInstructions } from "../recordCanvas/adapters"
import {
    RecInstruction, isRecDeferRecording, isRecNoneRecording, recDeferRecording, recNoneRecording
} from "../recordCanvas/types"
import { defaultTagStyle, drawRectAndAnchor } from "./defaultTagStyle"
import { resolveTagChainParams } from "./chain"
import { getTagStyleForTag } from "./cascade"
import { createTagPaintResolver, resolveTagPaint } from "./paintResolver"
import { collectTagInfo, getTagPalette, tagStamp } from "./collect"
import { TagInfo, TagPaint, TagRenderFrameContext, TagStyle } from "./types"

/**
 * per-tag 签名 + 录制缓存与渲染分发（docs/diy-tag-style/README.md §3.5，
 * 批次 B 落地、批次 C 接入沙箱样式与样式链）。对标 staStyle 的"签名命中回放 /
 * 未命中录制"模型：进程内样式同步录制；沙箱样式（SandboxedTagStyle）在内部
 * 缓存未命中时当帧陈旧回放（上一份内容录制按 pos 平移，避免闪默认样式；
 * none 保持隐藏；导出帧除外）+ 异步批量 invoke 补录，到达后经 recVersion
 * 使签名失配重录。
 *
 * 分发规则：
 * - 生效样式为 default（含空链）→ 执行适配器直画（零录制开销）；
 * - active 标签（选中/拖动，withActiveDecor）→ 以"最近一份非 active 录制 +
 *   pos 平移重放"渲染（拖动中签名随 pos 高频变化，不重录、不读写签名缓存），
 *   再由宿主补画激活装饰（黑框 + 锚点十字）并以 meta.hitRect 登记 rect；
 *   无缓存/委托时回退 default 兜底 + 装饰（见 renderActiveWithStyle）；
 * - 非 active → 签名命中回放；未命中录制入缓存后回放。
 *
 * 委托语义（同 staStyle）：'none' 显式隐藏并缓存；'default'/空录制/样式抛错
 * 归一为 defer——委托目标（链中下一个/default）补画并缓存。
 *
 * rect 登记（textTagRectStore，命中测试/框选依赖；批次 C 起）：default/defer
 * 路径由 default 样式内 measure 登记；自定义录制（含 active 平移重放）由宿主在
 * 回放后登记——样式 meta.hitQuad（2026-12-08，最终轮廓四点、不按 angle 折算）
 * 优先，其次 meta.hitRect（按 pos/angle 折算），均缺省回退"default 公式仅测量
 * 重测"（measure-only 代理 ctx：绘制调用全吞、measureText 直透，登记为 default
 * 样式的副作用）。none（显式隐藏）不登记。
 *
 * 已知边界：缓存按 tag id 常驻，删除标签的残留条目只占内存不影响正确性
 * （tag 数量级小）；active 平移重放假定样式绘制对 pos 平移协变——脚本若以 pos
 * 绝对值做非平移计算（极罕见），拖动期间画面与松手后主画布渲染会有差异。
 */

const cache = new Map<number, { stamp: string, value: RecInstruction<TagPaint>[], recordedPos: Coord }>()

/** 清空录制缓存（测试隔离用；存档整档切换靠签名失配自然失效，无需调用） */
export function clearTagRecCache(){
    cache.clear()
}

function drawDefault(ctx: CvsContext, t: TextTag, active: boolean){
    const executor = new RecCanvasExecutor(ctx, resolveTagPaint)
    defaultTagStyle.drawTag({ tag: t, active }, executor, {} as TagRenderFrameContext)
}

/**
 * 仅测量代理 ctx：绘制调用全部吞掉、measureText/getUnderlyingCanvas 直透、
 * 属性写穿（measure 依赖 font）。用于自定义录制的 rect 登记回退——以 default
 * 公式重测命中矩形而不产生任何像素（default 样式的登记是 textTagRectStore
 * 副作用，与绘制解耦）
 */
function createMeasureOnlyCtx(real: CvsContext): CvsContext {
    return new Proxy(real, {
        get(target, prop){
            const v = Reflect.get(target, prop)
            if(typeof v !== 'function')
                return v
            if(prop === 'measureText' || prop === 'getUnderlyingCanvas')
                return v.bind(target)
            return () => undefined
        },
        set(target, prop, value){
            return Reflect.set(target, prop, value)
        }
    })
}

/** 自定义录制的 rect 登记：meta.hitQuad 优先（最终轮廓四点，不再按 angle 折算），
 *  其次 meta.hitRect（宿主按 pos/angle 折算），均缺省回退 default 公式仅测量重测。
 *  返回登记的命中四边形（meta 路径；fallback 路径由 default 样式副作用登记、
 *  这里不重复构建），供 active 装饰黑框复用同一几何 */
function registerRect(ctx: CvsContext, t: TextTag, info: TagInfo, style: TagStyle): QuadCoord | undefined {
    const meta = style.meta?.(info)
    const quad = hitQuadOf(meta?.hitQuad, t.pos)
    if(quad){
        //center 传 pos 只为 anchor 登记（toQuadCoord 对四边形原样透传，不再折算）
        useTextTagRectStore().setTextTagRect(t.id, quad, t.pos)
        return quad
    }
    const hr = meta?.hitRect
    if(hr){
        const rect: [Coord, Coord] = [
            [t.pos[0] + hr.dx, t.pos[1] + hr.dy],
            [t.pos[0] + hr.dx + hr.w, t.pos[1] + hr.dy + hr.h]
        ]
        useTextTagRectStore().setTextTagRect(t.id, rect, t.pos, t.angle ?? 0)
        return toQuadCoord(rect, t.pos, t.angle ?? 0)
    }
    const executor = new RecCanvasExecutor(createMeasureOnlyCtx(ctx), resolveTagPaint)
    defaultTagStyle.drawTag({ tag: t, active: false }, executor, {} as TagRenderFrameContext)
    return undefined
}

/**
 * hitQuad 装配 + 防御性检查（2026-12-08）：恰好 4 个 [x,y] 有限数值点（相对
 * pos 的偏移），逐点加 pos 得最终轮廓；结构非法返回 undefined 走下一级回退
 * ——meta 来自沙箱/进程内样式，均不做全信假设（沙箱侧另有 validateTagMeta 把关）
 */
function hitQuadOf(hq: unknown, pos: Coord): QuadCoord | undefined {
    if(!Array.isArray(hq) || hq.length !== 4)
        return undefined
    const quad: Coord[] = []
    for(const p of hq){
        if(!Array.isArray(p) || p.length !== 2
            || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))
            return undefined
        quad.push([pos[0] + p[0], pos[1] + p[1]])
    }
    return quad as QuadCoord
}

/** 单条标签渲染入口（textTagCvsWorker.renderOneTextTag 的实现）。
 *  withActiveDecor = 激活装饰开关（对应原 renderOneTextTag 的 strokeRect 参数，
 *  active 画布传入）：为 true 时走 active 路径（样式外观 + 黑框/锚点十字装饰），
 *  脚本仍然收不到 active 输入（lab 外契约不变） */
export function renderTagWithStyle(ctx: CvsContext, t: TextTag, withActiveDecor: boolean){
    const style = getTagStyleForTag(t)
    if(style === defaultTagStyle){
        drawDefault(ctx, t, withActiveDecor)
        return
    }
    if(withActiveDecor){
        renderActiveWithStyle(ctx, t, style)
        return
    }
    const info = collectTagInfo(t, false)
    const frame: TagRenderFrameContext = {
        exporting: useRenderOptionsStore().exporting,
        palette: getTagPalette()
    }
    const stamp = tagStamp(info, style, frame,
        resolveTagChainParams(style, info.styleParams))
    const hit = cache.get(t.id)
    if(hit && hit.stamp === stamp){
        playRecording(hit.value, ctx, t, info, style, frame)
        return
    }
    const rec = recordTag(style, info, frame, t)
    cache.set(t.id, { stamp, value: rec, recordedPos: [t.pos[0], t.pos[1]] })
    playRecording(rec, ctx, t, info, style, frame)
}

/**
 * active（选中/拖动）路径：不重录、不读写签名缓存——取该标签最近一份录制
 * （非 active 渲染写入）按 pos 差值平移重放。样式是 info+frame 的纯函数且
 * 拖动中仅 pos 变化，平移重放即逐帧正确外观；rect 以 meta.hitRect 口径登记
 * （随 pos 平移），黑框装饰套住同一四边形。无缓存/委托 → default 兜底 + 装饰；
 * 显式 none → 只画锚点十字（内容保持隐藏）。
 */
function renderActiveWithStyle(ctx: CvsContext, t: TextTag, style: TagStyle){
    const hit = cache.get(t.id)
    if(!hit || isRecDeferRecording(hit.value)){
        drawDefault(ctx, t, true)
        return
    }
    if(isRecNoneRecording(hit.value)){
        drawRectAndAnchor(ctx, t.pos, undefined)
        return
    }
    const dx = t.pos[0] - hit.recordedPos[0]
    const dy = t.pos[1] - hit.recordedPos[1]
    ctx.save()
    if(dx || dy)
        ctx.translateBy(dx, dy)
    replayRecInstructions(hit.value, ctx, createTagPaintResolver(getTagPalette()))
    ctx.restore()
    const quad = registerRect(ctx, t, collectTagInfo(t, false), style)
    drawRectAndAnchor(ctx, t.pos, quad)
}

function recordTag(style: TagStyle, info: TagInfo, frame: TagRenderFrameContext, t: TextTag): RecInstruction<TagPaint>[] {
    const recorder = new RecCanvasRecorder<TagPaint>()
    try{
        const ret = style.drawTag(info, recorder, frame)
        if(ret === 'none')
            return recNoneRecording()
        if(ret === 'default')
            return recDeferRecording()
        return recorder.instructions.length === 0 ? recDeferRecording() : recorder.instructions
    }catch(e){
        console.warn(`[tagStyle] 标签 ${t.id} 绘制时样式 ${style.id} 抛错，该标签回退 default：`, e)
        return recDeferRecording()
    }
}

function playRecording(rec: RecInstruction<TagPaint>[], ctx: CvsContext, t: TextTag, info: TagInfo, style: TagStyle, frame: TagRenderFrameContext){
    if(isRecNoneRecording(rec)){
        //显式隐藏：清除既有登记（隐藏的标签不可点选/框选）
        useTextTagRectStore().setTextTagRect(t.id, undefined)
        return
    }
    if(isRecDeferRecording(rec)){
        drawDefault(ctx, t, false)
        return
    }
    replayRecInstructions(rec, ctx, createTagPaintResolver(frame.palette))
    registerRect(ctx, t, info, style)
}
