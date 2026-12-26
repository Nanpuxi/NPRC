// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { TextTag } from "aarc-core/models/save";
import { useSaveStore } from "aarc-core/models/stores/saveStore";
import { useConfigStore } from "aarc-core/models/stores/configStore";
import { defineStore } from "pinia";
import { CvsContext } from "../common/cvsContext";
import { keepOrderSort } from "aarc-core/utils/lang/keepOrderSort";
import { renderTagWithStyle } from "../tagStyle/recCache";
import { useCvsBlocksControlStore } from "../common/cvs";
import { useRenderOptionsStore } from "aarc-core/models/stores/renderOptionsStore";
import { defaultTagStyle } from "../tagStyle/defaultTagStyle";
import { getTagStyleForTag } from "../tagStyle/cascade";
import { hasTimeSpanRecorder, recordTimeSpan } from "aarc-core/utils/timeUtils/timeSpanClock";
import { timestampMS } from "aarc-core/utils/timeUtils/timestamp";

/**
 * 文字标签渲染 worker：负责两趟渲染协议（sunken/notSunken 过滤 + 组内 zIndex
 * 稳定排序）与逐条分发；单条标签的实际绘制已样式化为 TagStyle
 * （docs/diy-tag-style/README.md §6 批次 A，2026-10-28），批次 B（2026-10-29）
 * 起经 recCache.renderTagWithStyle 分发：default 直画，非 default 样式（含
 * 批次 C 的沙箱样式与 config.tagStyleChain 样式链）走 per-tag 签名 + 录制缓存
 * （命中回放/未命中录制）。rect 登记（textTagRectStore，命中测试/框选依赖）：
 * default/defer 路径由 default 样式内 measure 登记，自定义录制由宿主在回放
 * 路径登记（recCache.registerRect：meta.hitRect 或 default 公式重测）。
 */
export const useTextTagCvsWorker = defineStore('textTagCvsWorker', ()=>{
    const saveStore = useSaveStore()
    const cs = useConfigStore()
    const cvsBlocksControlStore = useCvsBlocksControlStore()
    const renderOptionsStore = useRenderOptionsStore()
    /**
     * 视口剔除（大地图性能）：默认样式下按保守包围盒剔除视野外标签，跳过其
     * 签名比对/测量/回放（实测每标签 ~170µs）。包围盒取"字符数 × 字号上限 +
     * 宽裕边距"：字号上限 = 基础字号 × getFontSize 倍率上限(16)，字宽 ≤ 1em。
     * 自定义样式（含样式链）绘制范围不可估计，保守不剔除（与导出同口径）；
     * 无 block（未初始化）不剔除，与集群/站名省略的同语义。
     */
    function tagIsOutsideView(t: TextTag): boolean {
        if (renderOptionsStore.exporting)
            return false
        if (getTagStyleForTag(t) !== defaultTagStyle)
            return false
        const { left, right, top, bottom } = cvsBlocksControlStore.blockTotalBoundary
        if (left > right || top > bottom)
            return false
        const { cvsWidth, cvsHeight } = saveStore
        const base = Math.max(cs.config.textTagFontSizeBase, cs.config.textTagSubFontSizeBase)
        const sizeBound = base * 16
        const maxChars = Math.max(t.text?.length ?? 0, t.textS?.length ?? 0)
        const halfW = maxChars * sizeBound + sizeBound * 4
        const halfH = sizeBound * 3 + sizeBound * 4
        const [x, y] = t.pos
        if((x + halfW) / cvsWidth < left)
            return true
        if((x - halfW) / cvsWidth > right)
            return true
        if((y + halfH) / cvsHeight < top)
            return true
        if((y - halfH) / cvsHeight > bottom)
            return true
        return false
    }
    function renderAllTextTags(ctx:CvsContext, filter:'sunken'|'notSunken'){
        const perfOn = hasTimeSpanRecorder()
        const tSort0 = perfOn ? timestampMS() : 0
        let allTags = saveStore.save?.textTags
        if(filter == 'sunken'){
            allTags = allTags?.filter(x=>!!x.sunken)
        }
        else{
            allTags = allTags?.filter(x=>!x.sunken)
        }
        //sunken 分组关系不变，zIndex 只决定组内的叠放顺序
        if(allTags)
            keepOrderSort(allTags, (x,y)=>(x.zIndex??0)-(y.zIndex??0))
        if(perfOn){
            recordTimeSpan('标签-过滤排序', timestampMS() - tSort0)
        }
        const tLoop0 = perfOn ? timestampMS() : 0
        let culled = 0
        allTags?.forEach(t=>{
            if(tagIsOutsideView(t)){
                culled++
                return
            }
            renderOneTextTag(ctx, t)
        })
        if(perfOn){
            recordTimeSpan('标签-逐条', timestampMS() - tLoop0)
            //借用 ms 列上报每趟剔除条数（聚合 avg 即平均每趟剔除数）
            recordTimeSpan('标签-视口剔除(条/趟)', culled)
        }
    }
    function renderOneTextTag(ctx:CvsContext, t:TextTag, strokeRect?:boolean){
        renderTagWithStyle(ctx, t, !!strokeRect)
    }
    return { renderAllTextTags, renderOneTextTag }
})
