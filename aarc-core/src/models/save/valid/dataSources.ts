// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { DataSource, Save } from "aarc-core/models/save"

export function deduplicateDataSources(dataSources: unknown[]): DataSource[] {
    const seenUrls = new Set<string>()
    return dataSources.filter((ds: unknown): ds is DataSource => {
        if (!ds || typeof ds !== 'object') return false
        const d = ds as Record<string, unknown>
        if (typeof d.url === 'string') {
            if (seenUrls.has(d.url)) return false
            seenUrls.add(d.url)
        }
        return true
    })
}

/** 已废弃的数据源域名（defaultDataSources.ts 中曾经的默认颜色库域名），normalize 时移除 */
const deprecatedDataSourceHosts = ['binshu.jowei19.com']

function isDeprecatedDataSource(ds: unknown): boolean {
    if (!ds || typeof ds !== 'object') return false
    const url = (ds as Record<string, unknown>).url
    if (typeof url !== 'string') return false
    return deprecatedDataSourceHosts.some(host => url.includes(host))
}

export function ensureValidDataSources(save: Partial<Save>) {
    if (save.dataSources instanceof Array) {
        const beforeCount = save.dataSources.length
        save.dataSources = deduplicateDataSources(save.dataSources)
        const afterDedupCount = save.dataSources.length
        if (afterDedupCount < beforeCount) {
            console.warn(`[规范化]已移除${beforeCount - afterDedupCount}个重复url的数据源`)
        }
        save.dataSources = save.dataSources.filter(ds => !isDeprecatedDataSource(ds))
        const afterDeprecateCount = save.dataSources.length
        if (afterDeprecateCount < afterDedupCount) {
            console.warn(`[规范化]已移除${afterDedupCount - afterDeprecateCount}个已废弃域名的数据源`)
        }
    }
}
