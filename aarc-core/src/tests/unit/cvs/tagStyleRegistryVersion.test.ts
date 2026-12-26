// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====
import { describe, it, expect, beforeEach } from 'vitest'
import { computed, ref } from 'vue'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { Save, TextTag, Line } from 'aarc-core/models/save'
import { registerTagStyle, unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { getTagStyleForTag, clearTagCascadeMemo } from 'aarc-core/models/cvs/tagStyle/cascade'
import { TagStyle } from 'aarc-core/models/cvs/tagStyle/types'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'

const mkStyle = (id: string): TagStyle => ({
    id,
    displayName: id,
    claims: () => 1,
    drawTag: () => ({ hit: true }),
} as unknown as TagStyle)

const mkSave = (): Save => ({
    meta: { textTagIconsVersion: 1 },
    textTags: [{ id: 1, forId: 11, pos: [0, 0], text: '1号线' }] as TextTag[],
    lines: [{ id: 11, name: '1号线', nameSub: '', color: '#000000', type: 0, pts: [] }] as unknown as Line[],
    tagStyles: [{ id: 1, name: '线样式', code: '' }],
} as unknown as Save)

describe('标签注册表版本响应式（面板 computed 陈旧修复回归）', () => {
    beforeEach(() => {
        ensureDomStub()
        createTestPinia()
        clearTagCascadeMemo()
        unregisterTagStyle('res:1')
        const cfg = useConfigStore()
        cfg.config.tagStyleChain = ['res:9']
        cfg.config.tagStyleParams = {}
    })
    it('样式已注册时：面板 computed 正确取到线路级样式', () => {
        useSaveStore().save = mkSave()
        const line = useSaveStore().save!.lines![0]
        line.tagStyleChain = ['res:1']
        registerTagStyle(mkStyle('res:1'))
        const tag = useSaveStore().save!.textTags![0]
        const editing = ref(tag)
        const rows = computed(() => getTagStyleForTag(editing.value).id)
        expect(rows.value).toBe('res:1')
        line.tagStyleChain = undefined
        expect(rows.value).toBe('default')
    })
    it('样式后注册时：面板 computed 随注册表版本响应（陈旧 bug 修复验证）', () => {
        useSaveStore().save = mkSave()
        const line = useSaveStore().save!.lines![0]
        line.tagStyleChain = ['res:1']
        const tag = useSaveStore().save!.textTags![0]
        const editing = ref(tag)
        const rows = computed(() => getTagStyleForTag(editing.value).id)
        expect(rows.value).toBe('default')  // 加载中：截断落到兜底
        registerTagStyle(mkStyle('res:1'))
        expect(rows.value).toBe('res:1')    // 注册后面板同步
        unregisterTagStyle('res:1')
        expect(rows.value).toBe('default')  // 注销（样式重载间隙）同样同步
    })
})
