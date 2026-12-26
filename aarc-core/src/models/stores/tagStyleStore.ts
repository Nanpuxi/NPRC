// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from "pinia";
import { ref } from "vue";
import { useSaveStore } from "./saveStore";
import {
    createSandboxedTagStyle, CreateSandboxedTagStyleOptions, SandboxedTagStyle,
    tagStyleUpdateRerender
} from "../cvs/tagStyle/sandboxHost";
import { tagStyleRegistryKeyOf, unregisterTagStyle } from "../cvs/tagStyle/registry";

let sessionFactoryOverride: CreateSandboxedTagStyleOptions['sessionFactory']
/** 测试注入的会话工厂（替代真实 iframe 沙箱）；生产环境勿用 */
export function setTagStyleSessionFactory(f: CreateSandboxedTagStyleOptions['sessionFactory']) {
    sessionFactoryOverride = f
}

export interface TagStyleEntryStatus {
    key: string
    entryId: number
    state: 'loading' | 'ready' | 'errored'
    errorMessage?: string
}

/**
 * 文本标签样式资源加载器（docs/diy-tag-style/README.md §6 批次 D）。
 * 把 save.tagStyles 条目同步到样式注册表：新/改条目经 createSandboxedTagStyle
 * 加载（注册 key 为派生 key res:{条目id}），移除的条目 dispose + 注销。
 * 逐条失败互不影响（errored 状态供 UI 展示）；重复调用经代码快照比对跳过未变条目。
 * （与 staStyleStore 同构）
 */
export const useTagStyleStore = defineStore('tagStyleStore', () => {
    const saveStore = useSaveStore()
    /** 已加载样式：注册 key → 实例与加载时的代码快照（变化检测用） */
    const loaded = new Map<string, { style: SandboxedTagStyle, code: string }>()
    /** 各条目状态（UI 展示用，响应式） */
    const statuses = ref<TagStyleEntryStatus[]>([])
    let ensureChain: Promise<void> = Promise.resolve()

    function setStatus(s: TagStyleEntryStatus) {
        const idx = statuses.value.findIndex(x => x.key === s.key)
        if (idx >= 0)
            statuses.value[idx] = s
        else
            statuses.value.push(s)
    }
    function removeStatus(key: string) {
        statuses.value = statuses.value.filter(x => x.key !== key)
    }

    async function doEnsureAllLoaded() {
        const entries = saveStore.save?.tagStyles ?? []
        const wanted = new Map(entries.map(e => [tagStyleRegistryKeyOf(e.id), e] as const))
        for (const [key, it] of [...loaded]) {
            if (!wanted.has(key)) {
                it.style.dispose()
                unregisterTagStyle(key)
                loaded.delete(key)
                removeStatus(key)
            }
        }
        await Promise.all([...wanted].map(async ([key, entry]) => {
            const existing = loaded.get(key)
            if (existing && existing.code === entry.code)
                return
            if (existing) {
                existing.style.dispose()
                unregisterTagStyle(key)
                loaded.delete(key)
            }
            setStatus({ key, entryId: entry.id, state: 'loading' })
            let styleRef: SandboxedTagStyle | undefined
            try {
                const style = await createSandboxedTagStyle(entry.code, key, {
                    sessionFactory: sessionFactoryOverride,
                    onUpdate: () => {
                        const s = styleRef
                        if (s) {
                            const st = statuses.value.find(x => x.key === key)
                            if (st) {
                                st.state = s.state
                                st.errorMessage = s.errorMessage
                            }
                        }
                        tagStyleUpdateRerender()
                    }
                })
                styleRef = style
                loaded.set(key, { style, code: entry.code })
                setStatus({ key, entryId: entry.id, state: style.state, errorMessage: style.errorMessage })
            } catch (e) {
                console.warn(`[tagStyle] 样式"${entry.name ?? entry.id}"加载失败：`, e)
                setStatus({ key, entryId: entry.id, state: 'errored', errorMessage: e instanceof Error ? e.message : String(e) })
            }
        }))
    }

    /** 串行化的全量同步（新/改/删条目 → 注册表）；加载/远程 op/快照装填后调用 */
    function ensureAllLoaded(): Promise<void> {
        ensureChain = ensureChain.then(doEnsureAllLoaded)
        return ensureChain
    }

    function disposeAll() {
        for (const [key, it] of loaded) {
            it.style.dispose()
            unregisterTagStyle(key)
        }
        loaded.clear()
        statuses.value = []
    }
    /** 对齐 resetterStore 的 clearItems 约定 */
    function clearItems() {
        disposeAll()
    }

    function getStatusOf(entryId: number) {
        return statuses.value.find(s => s.entryId === entryId)
    }

    return { statuses, ensureAllLoaded, disposeAll, clearItems, getStatusOf }
})
