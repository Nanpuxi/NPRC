// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Line } from "aarc-core/models/save"
import { useSaveStore } from "aarc-core/models/stores/saveStore"
import { useStaClusterStore } from "aarc-core/models/stores/saveDerived/staClusterStore"

/**
 * sliceEditor 站点列表行的收集（docs/diy-custom-tool/README.md §11 拍板：
 * staLists 派生切片与 sliceEditor UI 显示信息完全一致，同一口径只允许一份
 * 实现）。自 SliceEditorTable.vue 的 stations computed 抽取，UI 与该函数
 * 共用后两边永远同源。每次调用返回全新纯数据（无响应式 Proxy），可直接
 * 结构化克隆/JSON 序列化。
 */

export interface StaListStationRow {
    /** 该行对应的线路点 id（line.pts 元素） */
    ptId: number
    /** 团决议后的显示站名（无名时为 "#编号" fallback） */
    name: string
    nameSub: string
    /** 实际持有名称的点 id（团内名称代表点，可与 ptId 不同） */
    namePtId: number
    /** 无实际名称（显示 "#编号" fallback）——与 sliceEditor 下划线提示同口径 */
    isFallbackName: boolean
}

/** 某线路的站点列表行（顺序 = line.pts 顺序，与 sliceEditor 表格行一一对应） */
export function collectLineStaListStations(line: Line): StaListStationRow[] {
    const saveStore = useSaveStore()
    const staClusterStore = useStaClusterStore()
    return line.pts.map(ptId => {
        const staNameInfo = staClusterStore.getStaName(ptId, true)
        const namePt = saveStore.getPtById(staNameInfo.ptId)
        return {
            ptId,
            name: staNameInfo.name,
            nameSub: staNameInfo.nameSub,
            namePtId: staNameInfo.ptId,
            isFallbackName: !namePt?.name
        }
    })
}
