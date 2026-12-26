// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect } from 'vitest'
import { TextTag } from 'aarc-core/models/save'
import { collectTagInfo } from 'aarc-core/models/cvs/tagStyle/collect'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { createEmptySave } from '../../helpers/saveFactory'

/**
 * 标签图标宽度决议（collectTagInfo）：TextTag.iconWidth 按使用处覆盖
 * 图标资源的全局宽度（TextTagIcon.width），缺省 50、下限 10。
 */

ensureDomStub()

function mkTag(overrides: Partial<TextTag>): TextTag {
    return { id: 1, pos: [0, 0], text: '标签', ...overrides }
}

function setup(textTag: TextTag, icons: { id: number, width?: number }[]) {
    createTestPinia()
    useSaveStore().save = createEmptySave({
        meta: { textTagIconsVersion: 1 },
        textTags: [textTag],
        textTagIcons: icons.map(i => ({ ...i, name: `图标${i.id}`, url: `/icons/${i.id}.svg` }))
    })
    return collectTagInfo(textTag, false)
}

describe('标签图标宽度按使用处覆盖（TextTag.iconWidth）', () => {
    it('iconWidth 覆盖图标资源的全局宽度', () => {
        const info = setup(mkTag({ icon: 5, iconWidth: 80 }), [{ id: 5, width: 40 }])
        expect(info.icon?.width).toBe(80)
    })
    it('未设置 iconWidth 时用图标资源的全局宽度', () => {
        const info = setup(mkTag({ icon: 5 }), [{ id: 5, width: 40 }])
        expect(info.icon?.width).toBe(40)
    })
    it('双方都未设置时缺省 50', () => {
        const info = setup(mkTag({ icon: 5 }), [{ id: 5 }])
        expect(info.icon?.width).toBe(50)
    })
    it('下限钳制 10（覆盖值与全局值同口径）', () => {
        expect(setup(mkTag({ icon: 5, iconWidth: 5 }), [{ id: 5, width: 40 }]).icon?.width).toBe(10)
        expect(setup(mkTag({ icon: 5 }), [{ id: 5, width: 5 }]).icon?.width).toBe(10)
    })
    it('标签未启用图标时不产生 icon 上下文（iconWidth 无效果）', () => {
        const info = setup(mkTag({ iconWidth: 80 }), [{ id: 5, width: 40 }])
        expect(info.icon).toBeUndefined()
    })
})
