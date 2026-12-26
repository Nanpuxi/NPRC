// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { saveSchema, SaveFieldSchema } from './saveSchema'

/**
 * 存档异常项（"修复存档"功能的检查/清除报告条目）
 */
export interface SaveAnomaly {
    /** 异常位置，如 points[3].key、config.bgRefImage.foo、pointLinks[2] */
    path: string
    /** removeField：白名单外的异常字段；removeElement：形状异常的整体元素（如 pointLinks 条目） */
    action: 'removeField' | 'removeElement'
    /** 人类可读说明 */
    detail: string
}

/**
 * 检查（dry run）：扫描存档中是否存在异常字段/元素，返回报告但不修改存档。
 * 用于 UI 展示当前存档是否存在异常数据以及字段名。
 */
export function inspectSave(save: unknown): SaveAnomaly[] {
    const issues: SaveAnomaly[] = []
    if(save === null || save === undefined)
        return issues
    healPointLinks(save, issues, true)
    walk(save, saveSchema, '', issues, true)
    return issues
}

/**
 * 修复：就地清除存档中白名单外的异常字段，并移除形状异常的元素（如 pts 长度不为 2
 * 的 pointLinks 条目），返回清除报告。
 * 调用方负责在事后保存存档（仅所有者的保存不触发服务端 Diff，故修复需由所有者保存生效）。
 */
export function sanitizeSave(save: unknown): SaveAnomaly[] {
    const issues: SaveAnomaly[] = []
    if(save === null || save === undefined)
        return issues
    healPointLinks(save, issues, false)
    walk(save, saveSchema, '', issues, false)
    return issues
}

/**
 * 按白名单递归遍历。dryRun 时只记录不修改。
 */
function walk(value: any, schema: SaveFieldSchema, path: string, issues: SaveAnomaly[], dryRun: boolean) {
    if(schema === 'leaf' || value === null || value === undefined)
        return
    if(Array.isArray(value)){
        value.forEach((item: any, i: number) => walk(item, schema, `${path}[${i}]`, issues, dryRun))
        return
    }
    if(typeof value !== 'object')
        return
    if('recordOf' in schema){
        for(const [key, child] of Object.entries<any>(value))
            walk(child, schema.recordOf, path ? `${path}.${key}` : key, issues, dryRun)
        return
    }
    for(const key of Object.keys(value)){
        const childPath = path ? `${path}.${key}` : key
        const childSchema = schema.props[key]
        if(childSchema === undefined){
            issues.push({ path: childPath, action: 'removeField', detail: `不在数据结构内的字段"${key}"` })
            if(!dryRun)
                delete value[key]
        }
        else
            walk(value[key], childSchema, childPath, issues, dryRun)
    }
}

/**
 * pointLinks 的 pts 必须为长度 2 的数字数组（服务端 Diff 的 PtLinkEqMark 依赖此形状，
 * 异常长度会直接令保存失败）；不满足的整条链接移除。
 */
function healPointLinks(save: any, issues: SaveAnomaly[], dryRun: boolean) {
    if(!Array.isArray(save.pointLinks))
        return
    const bad: number[] = []
    save.pointLinks.forEach((link: any, i: number) => {
        const pts = link?.pts
        const ok = Array.isArray(pts)
            && pts.length === 2
            && pts.every((p: any) => typeof p === 'number' && Number.isFinite(p))
        if(!ok)
            bad.push(i)
    })
    bad.forEach(i => issues.push({
        path: `pointLinks[${i}]`,
        action: 'removeElement',
        detail: 'pts 不是长度为 2 的数字数组',
    }))
    if(!dryRun && bad.length > 0)
        save.pointLinks = save.pointLinks.filter((_: any, i: number) => !bad.includes(i))
}
