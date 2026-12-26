// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { localConfigKeyPrefix } from "./common/keyPrefix";

export interface ExternalColorSetEntry {
    name: string
    pri: number
    data: string
}

export interface ExternalColorSetGroup {
    url: string
    items: ExternalColorSetEntry[]
    lastAccessed: number
}

export const useExternalColorSetsStore = defineStore('externalColorSets', () => {
    const groups = ref<Record<string, ExternalColorSetGroup>>({})

    const allEntries = computed<ExternalColorSetEntry[]>(() => {
        const res: ExternalColorSetEntry[] = []
        for (const g of Object.values(groups.value)) {
            res.push(...g.items)
        }
        return res
    })

    function getVisibleColorSets(urls: string[]): ExternalColorSetEntry[] {
        const res: ExternalColorSetEntry[] = []
        for (const url of urls) {
            const group = groups.value[url]
            if (group) {
                group.lastAccessed = Date.now()
                res.push(...group.items)
            }
        }
        return res
    }

    function getAllColorSets(): ExternalColorSetEntry[] {
        return allEntries.value
    }

    function getGroup(url: string): ExternalColorSetGroup | undefined {
        return groups.value[url]
    }

    function upsertColorSetGroup(url: string, items: ExternalColorSetEntry[]) {
        groups.value[url] = { url, items: [...items], lastAccessed: Date.now() }
    }

    function removeColorSetGroup(url: string) {
        delete groups.value[url]
    }

    function cleanupHidden(visibleUrls: string[], maxAgeMs: number): number {
        const now = Date.now()
        const visibleSet = new Set(visibleUrls)
        let count = 0
        for (const url of Object.keys(groups.value)) {
            if (visibleSet.has(url)) continue
            if (now - groups.value[url].lastAccessed > maxAgeMs) {
                delete groups.value[url]
                count++
            }
        }
        return count
    }

    return {
        groups,
        allEntries,
        getVisibleColorSets,
        getAllColorSets,
        getGroup,
        upsertColorSetGroup,
        removeColorSetGroup,
        cleanupHidden,
    }
}, {
    persist: {
        key: `${localConfigKeyPrefix}-externalColorSets`
    }
})
