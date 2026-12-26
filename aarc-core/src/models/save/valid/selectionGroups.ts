// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Save, SelectionGroup } from "aarc-core/models/save"

export function ensureValidSelectionGroups(save: Partial<Save>) {
    if(save.selectionGroups === undefined)
        return
    if(!(save.selectionGroups instanceof Array)){
        console.warn('[规范化]selectionGroups不是数组，已丢弃')
        delete save.selectionGroups
        return
    }
    const existingPtIds = new Set(save.points?.map(p=>p.id) ?? [])
    const existingTagIds = new Set(save.textTags?.map(t=>t.id) ?? [])
    const beforeCount = save.selectionGroups.length
    const validGroups: SelectionGroup[] = []
    for(const g of save.selectionGroups){
        if(!g || typeof g !== 'object')
            continue
        const group = g as Partial<SelectionGroup>
        if(typeof group.id !== 'number')
            continue
        const ptIds = [...new Set(
            (group.ptIds instanceof Array ? group.ptIds : [])
                .filter(id=>existingPtIds.has(id))
        )]
        const tagIds = [...new Set(
            (group.tagIds instanceof Array ? group.tagIds : [])
                .filter(id=>existingTagIds.has(id))
        )]
        if(ptIds.length === 0 && tagIds.length === 0)
            continue
        const valid: SelectionGroup = { id: group.id, ptIds, tagIds }
        if(typeof group.name === 'string')
            valid.name = group.name
        validGroups.push(valid)
    }
    save.selectionGroups = validGroups
    const afterCount = validGroups.length
    if(afterCount < beforeCount){
        console.warn(`[规范化]已移除${beforeCount - afterCount}个异常选区组`)
    }
}
