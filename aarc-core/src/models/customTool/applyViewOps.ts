// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useEnvStore } from "aarc-core/models/stores/envStore"
import { useSelectionStore } from "aarc-core/models/stores/selectionStore"
import { useCvsFrameStore } from "aarc-core/models/stores/cvsFrameStore"
import { Coord } from "aarc-core/models/coord"
import { ToolFocusViewPayload, ToolSelectPayload } from "./types"

/**
 * §12 视图状态应用通路（toolHost.select / toolHost.focusView 的宿主实现，
 * docs/diy-custom-tool/README.md §12）。选中态与视口是视图状态——不进 save/
 * undo/协作 diff，故不走 saveOps，经 apis 注入通道由用户点击 action 显式触发。
 *
 * 现成先例对齐：
 * - 站点搜索 centerOnPt（NameSearch.vue）：focusViewToPos + activePt + cursorPos；
 * - 多选：selectionStore 的 clear（成对释放协作锁）+ applyGroups（id 解析回对象、
 *   乐观加锁、死 id 跳过）——replace = clear + applyGroups；
 * - 线路聚焦（lineFocusorStore）：按 id 解析、无效即拒（工具侧为 throw 让沙箱感知）。
 *
 * 原子性：全量 id 引用存在性预检先行，任一缺失整体拒绝、视图状态不变。
 */

function needSave() {
    const save = useSaveStore().save
    if(!save)
        throw new Error('当前没有已装载的存档')
    return save
}

/** select：先预检全部 id 引用，再清选区/并入、激活项与多选集合 */
export function applyToolSelect(p: ToolSelectPayload) {
    const save = needSave()
    const ptIds = p.ptIds ?? []
    const tagIds = p.textTagIds ?? []
    //引用存在性预检（与 saveOps 同哲学：不半应用）
    const ptOf = new Map<number, NonNullable<typeof save.points[number]>>()
    for(const id of p.activePtId !== undefined ? [...ptIds, p.activePtId] : ptIds){
        const pt = save.points.find(x => x.id === id)
        if(!pt)
            throw new Error(`select：找不到 point id=${id}`)
        ptOf.set(id, pt)
    }
    const tagOf = new Map<number, NonNullable<typeof save.textTags[number]>>()
    for(const id of p.activeTextTagId !== undefined ? [...tagIds, p.activeTextTagId] : tagIds){
        const tag = save.textTags.find(x => x.id === id)
        if(!tag)
            throw new Error(`select：找不到 textTag id=${id}`)
        tagOf.set(id, tag)
    }
    let activeLine = undefined
    if(p.activeLineId !== undefined){
        activeLine = save.lines.find(x => x.id === p.activeLineId)
        if(!activeLine)
            throw new Error(`select：找不到 line id=${p.activeLineId}`)
    }
    //多选集合：replace = 清空（释放协作锁）后按组重建；add = 并入
    const sel = useSelectionStore()
    if(p.mode !== 'add')
        sel.clear()
    sel.applyGroups([{ id: 0, ptIds, tagIds }])
    //激活项（站点搜索同款：激活点顺带 cursorPos；激活不加协作锁，与编辑器行为一致）
    const env = useEnvStore()
    if(p.activePtId !== undefined){
        const pt = ptOf.get(p.activePtId)!
        env.activePt = pt
        env.cursorPos = [pt.pos[0], pt.pos[1]]
    }
    if(p.activeLineId !== undefined)
        env.activeLine = activeLine
    if(p.activeTextTagId !== undefined)
        env.activeTextTag = tagOf.get(p.activeTextTagId)!
}

/** focusView：pos/ptId/lineId 三选一解析为逻辑坐标，统一走 focusViewToPos 居中 */
export function applyToolFocusView(p: ToolFocusViewPayload) {
    const save = needSave()
    let pos: Coord | undefined
    if('pos' in p){
        pos = [p.pos[0], p.pos[1]]
    }
    else if('ptId' in p){
        const pt = save.points.find(x => x.id === p.ptId)
        if(!pt)
            throw new Error(`focusView：找不到 point id=${p.ptId}`)
        pos = [pt.pos[0], pt.pos[1]]
    }
    else{
        const line = save.lines.find(x => x.id === p.lineId)
        if(!line)
            throw new Error(`focusView：找不到 line id=${p.lineId}`)
        const pts = useSaveStore().getPtsByIds(line.pts)
        if(pts.length === 0)
            throw new Error(`focusView：line id=${p.lineId} 没有可定位的点`)
        //线路代表点 = 其 pts 坐标质心
        const c: Coord = [0, 0]
        for(const pt of pts){ c[0] += pt.pos[0]; c[1] += pt.pos[1] }
        pos = [c[0] / pts.length, c[1] / pts.length]
    }
    useCvsFrameStore().focusViewToPos(pos)
}
