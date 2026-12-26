<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script setup lang="ts">
import { onBeforeMount, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import Cvs from 'aarc-core/components/Cvs.vue'
import Menu from 'aarc-core/components/Menu.vue'
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents'
import { initRouteGuardRegistrar, usePreventLeavingUnsavedStore } from 'aarc-core/utils/eventUtils/preventLeavingUnsaved'
import { useMainCvsDispatcher } from 'aarc-core/models/cvs/dispatchers/mainCvsDispatcher'
import { loadSaveIntoEditor, disposeEditor, prepareSavePayload } from 'aarc-core/app/editorSession'
import { markSaveDataSaved } from 'aarc-core/models/collab/saveDataRevision'
import { normalizeSave } from 'aarc-core/models/save/saveNormalize'
import { setCurrentSaveIdRaw } from 'aarc-core/models/save/currentSaveId'
import { storeToRefs } from 'pinia'
import { isFocusingInput } from 'aarc-core/utils/domUtils/focusingInput'

const router = useRouter()
const { showPop } = useUniqueComponentsStore()
const { preventLeaving, releasePreventLeaving } = usePreventLeavingUnsavedStore()
const { showUnsavedWarning, preventingLeaving } = storeToRefs(usePreventLeavingUnsavedStore())
const mainCvsDispatcher = useMainCvsDispatcher()
const loadComplete = ref(false)
const loadError = ref<string>()
const importInput = useTemplateRef<HTMLInputElement>('importInput')
const projectName = ref('aarc-project')
let skipNextRender = true

initRouteGuardRegistrar(guard => router.beforeEach(guard))
setCurrentSaveIdRaw('local')

function handleRendered() {
    if (skipNextRender) {
        skipNextRender = false
        return
    }
    preventLeaving()
}

async function loadProject(raw: unknown) {
    const alreadyLoaded = loadComplete.value
    if (alreadyLoaded)
        mainCvsDispatcher.initAfterMainCvsRendered(undefined)
    try {
        await loadSaveIntoEditor(raw, { visitorMode: false })
        markSaveDataSaved()
        releasePreventLeaving()
        loadComplete.value = true
    }
    finally {
        if (alreadyLoaded)
            mainCvsDispatcher.initAfterMainCvsRendered(handleRendered)
    }
}

async function importProject(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file)
        return
    if (preventingLeaving.value && !window.confirm('导入会替换当前工程，未保存的更改将丢失。继续吗？')) {
        input.value = ''
        return
    }
    try {
        const parsed: unknown = JSON.parse(await file.text())
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
            throw new Error('JSON 顶层必须是工程对象')
        await loadProject(parsed)
        projectName.value = file.name.replace(/\.(?:aarc\.)?json$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'aarc-project'
        showPop(`已导入 ${file.name}`, 'success')
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        showPop(`工程导入失败：${message}`, 'failed')
    }
    finally {
        input.value = ''
    }
}

function downloadProject() {
    try {
        const payload = prepareSavePayload()
        if (!payload) {
            showPop('没有可保存的工程数据', 'failed')
            return false
        }
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${projectName.value}.aarc.json`
        document.body.append(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        releasePreventLeaving()
        markSaveDataSaved()
        showPop('工程 JSON 已下载', 'success')
        return true
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        showPop(`下载工程失败：${message}`, 'failed')
        return false
    }
}

function onSaveData() {
    downloadProject()
}

function onLeave() {
    void router.push('/')
}

function onKeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !isFocusingInput()) {
        event.preventDefault()
        downloadProject()
    }
}

onBeforeMount(async () => {
    mainCvsDispatcher.initAfterMainCvsRendered(handleRendered)
    try {
        await loadProject(normalizeSave({}))
        document.addEventListener('keydown', onKeydown)
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        loadError.value = message
        showPop(`无法创建工程：${message}`, 'failed')
    }
})

onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeydown)
    disposeEditor()
})
</script>

<template>
    <div v-if="loadError" class="loadError">
        <p>无法创建工程：{{ loadError }}</p>
        <button @click="onLeave">返回首页</button>
    </div>
    <div v-else-if="loadComplete" class="localEditor">
        <Cvs />
        <Menu @save-data="onSaveData" @leave="onLeave" />
        <div class="workspaceTools">
            <button @click="importInput?.click()">打开工程 JSON</button>
            <button @click="downloadProject">下载 JSON</button>
            <button @click="onLeave">首页</button>
            <input ref="importInput" type="file" accept=".json,.aarc,application/json" @change="importProject" />
        </div>
        <div v-if="showUnsavedWarning" class="unsavedPrompt" role="dialog" aria-modal="true">
            <div class="promptCard">
                <p>当前工程尚未下载保存；刚才的导航已取消，下载后可继续编辑或重新执行离开操作。</p>
                <div>
                    <button class="primary" @click="downloadProject">下载工程</button>
                    <button @click="releasePreventLeaving(); onLeave()">丢弃并返回首页</button>
                    <button @click="showUnsavedWarning = false">继续编辑</button>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped lang="scss">
.loadError {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 12px;
    padding: 20px;
    box-sizing: border-box;
    color: #a22;
    text-align: center;

    button {
        min-height: 36px;
        padding: 0 14px;
    }
}

.localEditor {
    width: 100vw;
    height: 100vh;
}

.workspaceTools {
    position: fixed;
    z-index: 1003;
    top: calc(8px + env(safe-area-inset-top, 0px));
    right: calc(8px + env(safe-area-inset-right, 0px));
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    button {
        min-height: 36px;
        border: 1px solid #aaa;
        border-radius: 6px;
        padding: 0 12px;
        background: white;
        color: #333;
        cursor: pointer;
    }

    input {
        display: none;
    }
}

.unsavedPrompt {
    position: fixed;
    z-index: 10000;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 20px;
    background: #0008;
}

.promptCard {
    width: min(440px, 100%);
    padding: 22px;
    border-radius: 10px;
    background: white;

    p {
        margin: 0 0 18px;
        font-size: 18px;
    }

    div {
        display: flex;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 8px;
    }

    button {
        min-height: 36px;
        padding: 0 12px;
        border: 1px solid #aaa;
        border-radius: 5px;
        background: white;
        cursor: pointer;
    }

    .primary {
        border-color: #376e8b;
        background: #376e8b;
        color: white;
    }
}
</style>
