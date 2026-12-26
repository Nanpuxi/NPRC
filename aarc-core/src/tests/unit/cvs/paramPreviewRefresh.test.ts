// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { TextTag } from 'aarc-core/models/save'
import { useSaveStore } from 'aarc-core/models/stores/saveStore'
import { useConfigStore } from 'aarc-core/models/stores/configStore'
import { useEnvStore } from 'aarc-core/models/stores/envStore'
import { useTextTagCvsWorker } from 'aarc-core/models/cvs/workers/textTagCvsWorker'
import { clearTagRecCache } from 'aarc-core/models/cvs/tagStyle/recCache'
import { unregisterTagStyle } from 'aarc-core/models/cvs/tagStyle/registry'
import { tagStyleClaimNotesForTag } from 'aarc-core/models/cvs/tagStyle/cascadeDescribe'
import { rerenderForParamPreview } from 'aarc-core/models/cvs/sandboxParamPreview'
import {
    SandboxedTagStyle, TagStyleSessionLike, createSandboxedTagStyle
} from 'aarc-core/models/cvs/tagStyle/sandboxHost'
import { CvsContext } from 'aarc-core/models/cvs/common/cvsContext'
import { createTestPinia } from '../../helpers/piniaTestHelper'
import { ensureDomStub } from '../../helpers/domStub'
import { resetIdCounter, createEmptySave } from '../../helpers/saveFactory'

/**
 * 参数面板预览刷新链路测试（2026-12-09）：
 * - 认领探针新鲜度：参数写后缓存陈旧 → 'pending'（判定中）；重渲染 + 录制到达
 *   → 'claiming'（面板 watch 自愈与 recsVersion 响应式刷新的机制基础）
 * - rerenderForParamPreview：首帧 rerender（含编辑语义）+ 沙箱录制排空后
 *   rerenderNonEditing 补帧——绕过"激活在位时到达渲染被门控挂起"的窗口；
 *   无在途录制时不补帧
 */

const created: SandboxedTagStyle[] = []
function mkSession(_code: string, _onFatal: (m: string) => void): TagStyleSessionLike {
    return {
        invoke(path: string, ...args: unknown[]){
            return Promise.resolve().then(() => {
                if(path === 'tagStyleHost.styleMeta')
                    return { id: 'fake', displayName: 'Fake',
                        params: [{ name: 'size', type: 'number', default: 10 }] }
                if(path === 'tagStyleHost.drawTags')
                    return (args[0] as unknown[]).map(() => [
                        { op: 'set', p: 'fillStyle', v: '#123456' },
                        { op: 'call', m: 'fillRect', args: [0, 0, 4, 4] }
                    ])
                if(path === 'tagStyleHost.styleMetas')
                    return (args[0] as unknown[]).map(() => ({}))
                throw new Error('未知调用: ' + path)
            })
        },
        terminate(){}
    }
}
function mkCtx(): CvsContext {
    const noop = () => {}
    const ctx: Record<string, unknown> = {
        save: noop, restore: noop, translateBy: noop, rotate: noop, scale: noop,
        beginPath: noop, closePath: noop, fill: noop, stroke: noop,
        moveTo: noop, lineTo: noop, fillRect: noop, strokeRect: noop,
        fillText: noop, strokeText: noop, setLineDash: noop, drawImage: noop,
        rotateAround: noop, measureText: () => ({ width: 10 }), getUnderlyingCanvas: () => ({})
    }
    for(const p of ['lineJoin', 'lineCap', 'lineWidth', 'strokeStyle', 'fillStyle', 'globalAlpha', 'font', 'textAlign', 'textBaseline'])
        ctx[p] = undefined
    return ctx as unknown as CvsContext
}
const flush = async () => { await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0)) }

async function setupStyleWithTag(){
    const style = await createSandboxedTagStyle('// x', 'pv-style', {
        sessionFactory: mkSession, onUpdate: () => {}
    })
    created.push(style)
    const tag: TextTag = { id: 1, pos: [100, 100], text: '甲' }
    useSaveStore().save = createEmptySave({ meta: { textTagIconsVersion: 1 }, textTags: [tag] })
    useConfigStore().config.tagStyleChain = ['pv-style']
    return { style, tag }
}

beforeEach(() => { ensureDomStub(); resetIdCounter(); createTestPinia() })
afterEach(() => {
    useConfigStore().config.tagStyleChain = []
    for(const s of created.splice(0)){ unregisterTagStyle(s.id); s.dispose() }
    clearTagRecCache()
})

describe('认领探针新鲜度（面板"判定中"自愈的机制基础）', () => {
    it('渲染+到达后 claiming；参数写后缓存陈旧 pending；重渲染+到达后恢复 claiming', async () => {
        const { tag } = await setupStyleWithTag()
        //载入渲染 + 到达：探针命中
        useTextTagCvsWorker().renderOneTextTag(mkCtx(), tag)
        await flush()
        expect(tagStyleClaimNotesForTag(tag)['pv-style']?.claim).toBe('claiming')
        //参数写（面板 setTagParam）：缓存签名陈旧 → 判定中
        ;(tag.tagStyleParams ??= {})['size'] = 20
        expect(tagStyleClaimNotesForTag(tag)['pv-style']?.claim).toBe('pending')
        //补一帧渲染（面板 watch 自愈的行为）→ 请求 → 到达 → 恢复
        useTextTagCvsWorker().renderOneTextTag(mkCtx(), tag)
        expect(tagStyleClaimNotesForTag(tag)['pv-style']?.claim).toBe('pending')
        await flush()
        expect(tagStyleClaimNotesForTag(tag)['pv-style']?.claim).toBe('claiming')
    })
})

describe('rerenderForParamPreview（激活在位时预览不被门控吞掉）', () => {
    it('首帧 rerender + 在途录制排空后 rerenderNonEditing 补帧；无在途录制不补帧', async () => {
        const { tag } = await setupStyleWithTag()
        const envStore = useEnvStore()
        let renders = 0
        let nonEditingRenders = 0
        envStore.rerender = () => { renders++ }
        envStore.rerenderNonEditing = () => { nonEditingRenders++ }
        //制造在途录制（模拟首帧渲染对参数变化的沙箱样式发起请求）
        useTextTagCvsWorker().renderOneTextTag(mkCtx(), tag)
        rerenderForParamPreview()
        expect(renders).toBe(1)
        expect(nonEditingRenders).toBe(0)
        await flush()
        //排空后补帧（rerenderNonEditing：纯回放刷新，无编辑语义）
        expect(nonEditingRenders).toBe(1)
        //无在途录制时：只首帧，不补帧
        rerenderForParamPreview()
        expect(renders).toBe(2)
        await flush()
        expect(nonEditingRenders).toBe(1)
    })
})
