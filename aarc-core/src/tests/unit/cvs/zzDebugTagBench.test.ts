// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====
import { describe, it, expect, beforeEach } from 'vitest'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { createSandboxedTagStyle } from 'aarc-core/models/cvs/tagStyle/sandboxHost'
import { tagStyleRegistryKeyOf, unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { getTagStyleForTag, resolveTagCascadeOwners, cascadeEntriesForTag } from 'aarc-core/models/cvs/tagStyle/cascade'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { localSessionFactory } from '../../lab/tagStyleLabDriver'
import * as fs from 'node:fs'
import * as path from 'node:path'

describe('debug tag-style-bench 决议', () => {
    beforeEach(() => {
        ensureDomStub()
        createTestPinia()
    })
    it('解析组级链', async () => {
        const raw = JSON.parse(fs.readFileSync(path.resolve('../perfLab/saves/tag-style-bench.json'), 'utf8'))
        const save = normalizeSave(raw)
        useSaveStore().save = save
        const loaded: string[] = []
        for (const entry of save.tagStyles ?? []) {
            const style = await createSandboxedTagStyle(entry.code, tagStyleRegistryKeyOf(entry.id), {
                sessionFactory: localSessionFactory,
                onUpdate: () => {}
            })
            loaded.push(style.id)
            console.log('loaded style:', style.id, 'state:', style.state)
        }
        const tag1 = save.textTags.find(t => t.id === 1)!
        const tag51 = save.textTags.find(t => t.id === 51)!
        console.log('owners tag1:', resolveTagCascadeOwners(tag1).group?.id, 'tag51:', resolveTagCascadeOwners(tag51).group?.id)
        console.log('entries tag1:', cascadeEntriesForTag(tag1).map(e => e.key))
        console.log('entries tag51:', cascadeEntriesForTag(tag51).map(e => e.key))
        console.log('style tag1:', getTagStyleForTag(tag1).id)
        console.log('style tag51:', getTagStyleForTag(tag51).id)
        //模拟 perfLab 预热：画一帧（积累录制请求）→ 等 microtask → 再画看是否命中
        const { RecCanvasRecorder } = await import('aarc-core/models/cvs/recordCanvas/adapters')
        const { collectTagInfo, getTagPalette } = await import('aarc-core/models/cvs/tagStyle/collect')
        const frame = { exporting: false, palette: getTagPalette() }
        const draw = (t: typeof tag51) => {
            const rec = new RecCanvasRecorder<never>()
            const ret = getTagStyleForTag(t).drawTag(collectTagInfo(t, false), rec as never, frame as never)
            return { ret, n: rec.instructions.length, sample: JSON.stringify(rec.instructions.slice(0, 3)) }
        }
        console.log('tag51 1st:', JSON.stringify(draw(tag51)))
        await new Promise(r => setTimeout(r, 0))
        await new Promise(r => setTimeout(r, 0))
        console.log('tag51 2nd:', JSON.stringify(draw(tag51)))
        console.log('tag1 2nd:', JSON.stringify(draw(tag1)))
        expect(true).toBe(true)
        for (const id of loaded)
            unregisterTagStyle(id)
    })
})
