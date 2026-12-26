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
import { computed, ref } from 'vue';
import Prompt from '../../common/Prompt.vue';
import { CustomToolResource } from 'aarc-core/models/save';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { useCustomToolStore } from 'aarc-core/models/stores/customToolStore';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { useUserFileFavoriteStore } from 'aarc-core/models/stores/utils/userFileFavoriteStore';
import { useResourceAccessStore } from 'aarc-core/models/stores/utils/resourceAccessStore';
import { customToolRegistryKeyOf } from 'aarc-core/models/customTool/registry';
import { precheckCustomToolCode } from 'aarc-core/models/customTool/sandboxHost';
import { customToolAvatarFromImageFile, customToolAvatarSize } from 'aarc-core/models/customTool/avatar';
import { uploadCustomToolAsResource } from 'aarc-core/models/save/customToolResourceOps';
import { hasUserFileUploader } from 'aarc-core/models/save/lineStyleResourceOps';
import { storeToRefs } from 'pinia';

/**
 * 自定义工具管理入口（docs/diy-custom-tool/README.md §7，2026-11-18 拍板改型）：
 * 工具本体不入存档（save.customTools 只存 {id, name, url} 引用，像 icon 那样
 * 动态加载），因此管理入口不再有"本地新建/编辑脚本"——主路径是"从收藏添加"
 * （写引用入存档）与"上传为资源"（工具 JSON 文件 + 自选方形头像 → UserFile，
 * 之后去文件页收藏即可被任意存档引用）；条目可启用/禁用（config.customToolDisabled）
 * 与删除。加载中/加载失败/超时由工具箱区域标题展示（CustomToolSection 状态徽标）。
 */

const saveStore = useSaveStore()
const { save } = storeToRefs(saveStore)
const configStore = useConfigStore()
const toolStore = useCustomToolStore()
const envStore = useEnvStore()
const { showPop } = useUniqueComponentsStore()
const userFileFavoriteStore = useUserFileFavoriteStore()
const { uploadAccessNotice } = storeToRefs(useResourceAccessStore())

const manageShow = ref(false)

const entries = computed(() => save.value?.customTools ?? [])
const disabledKeys = computed(() => new Set(configStore.config.customToolDisabled ?? []))
function keyOf(entry: CustomToolResource) { return customToolRegistryKeyOf(entry.id) }
function enabledOf(entry: CustomToolResource) { return !disabledKeys.value.has(keyOf(entry)) }
async function setEnabled(entry: CustomToolResource, v: boolean) {
    const key = keyOf(entry)
    const arr = [...configStore.config.customToolDisabled]
    const idx = arr.indexOf(key)
    if (v && idx >= 0)
        arr.splice(idx, 1)
    else if (!v && idx < 0)
        arr.push(key)
    configStore.config.customToolDisabled = arr
    await toolStore.ensureAllLoaded()
    envStore.rerender()
}

// ===== 从收藏添加（icon 式：写引用入存档；同名确认覆盖保 id）=====
async function pickFromFavorites() {
    userFileFavoriteStore.openFavoritesSidebar({
        fileType: 'customTool',
        closeOnSelect: true,
        onSelected: async (f, contentUrl) => {
            if (!contentUrl) {
                showPop('该资源缺少固定链接，无法取用', 'failed')
                return
            }
            if (!save.value) return
            const name = f.displayName?.trim()
            if (!name) {
                showPop('该资源没有名称，无法引用', 'failed')
                return
            }
            save.value.customTools ??= []
            const existing = save.value.customTools.find(x => x.name === name)
            if (existing) {
                if (!window.confirm(`已存在同名工具"${name}"，确认要改用这个新链接吗？`))
                    return
                existing.url = contentUrl
            } else {
                save.value.customTools.push({
                    id: saveStore.getNewId(),
                    name,
                    url: contentUrl
                })
            }
            await toolStore.ensureAllLoaded()
            envStore.rerender()
        }
    })
}

// ===== 删除（弹窗确认）=====
const deleteTarget = ref<CustomToolResource>()
function confirmDelete() {
    const entry = deleteTarget.value
    deleteTarget.value = undefined
    if (!entry || !save.value?.customTools) return
    const idx = save.value.customTools.findIndex(x => x.id === entry.id)
    if (idx < 0) return
    save.value.customTools.splice(idx, 1)
    toolStore.ensureAllLoaded().then(() => envStore.rerender())
}

// ===== 上传为资源：选择工具 JSON 文件 + 自选头像 → 握手预检 → 上传 =====
const uploadModalShow = ref(false)
const jsonInput = ref<HTMLInputElement>()
const thumbInput = ref<HTMLInputElement>()
const draftName = ref('')
const draftCode = ref('')
const draftMeta = ref<{ summary?: string, copyrightOwner?: string, license?: string, caveats?: string, description?: string }>({})
const jsonError = ref('')
const thumbBlob = ref<Blob>()
const thumbUrl = ref<string>()
const thumbState = ref<'idle' | 'processing' | 'ok' | 'error'>('idle')
const thumbError = ref('')
const uploading = ref(false)
let thumbRunToken = 0

type MetaKey = keyof typeof draftMeta.value
const metaFieldLabels: [MetaKey, string][] = [
    ['summary', '简短描述'],
    ['copyrightOwner', '版权所有者'],
    ['license', '许可证'],
    ['caveats', '注意事项'],
]

/** 解析工具条目 JSON（宽容：数组包装取首元素 / 直取对象；须含非空 code） */
function parseToolEntryJson(text: string) {
    let parsed: unknown
    try {
        parsed = JSON.parse(text)
    } catch (e) {
        throw new Error(`JSON 解析失败：${e instanceof Error ? e.message : String(e)}`)
    }
    const item = Array.isArray(parsed) ? parsed[0] : parsed
    if (!item || typeof item !== 'object')
        throw new Error('顶层应为工具条目对象（{ "name"?, "code", ... }）')
    const rec = item as Record<string, unknown>
    if (typeof rec.code !== 'string' || !rec.code.trim())
        throw new Error('缺少 code 字段（工具脚本本体）')
    draftName.value = typeof rec.name === 'string' ? rec.name : ''
    draftCode.value = rec.code
    draftMeta.value = {}
    for (const [k] of metaFieldLabels)
        if (typeof rec[k] === 'string' && (rec[k] as string).trim())
            (draftMeta.value as Record<string, unknown>)[k] = rec[k]
    if (typeof rec.description === 'string' && rec.description.trim())
        draftMeta.value.description = rec.description
}

async function onJsonPicked(file: File) {
    jsonError.value = ''
    try {
        const buf = await file.arrayBuffer()
        parseToolEntryJson(new TextDecoder().decode(buf))
    } catch (e) {
        draftName.value = ''
        draftCode.value = ''
        draftMeta.value = {}
        jsonError.value = e instanceof Error ? e.message : String(e)
    }
}
function handleJsonChange(e: Event) {
    const input = e.target as HTMLInputElement
    if (input.files && input.files.length > 0)
        void onJsonPicked(input.files[0])
    input.value = ''
}

async function onThumbPicked(file: File) {
    const token = ++thumbRunToken
    thumbState.value = 'processing'
    thumbError.value = ''
    try {
        const blob = await customToolAvatarFromImageFile(file)
        if (token !== thumbRunToken) return
        if (thumbUrl.value) URL.revokeObjectURL(thumbUrl.value)
        thumbBlob.value = blob
        thumbUrl.value = URL.createObjectURL(blob)
        thumbState.value = 'ok'
    } catch (e) {
        if (token !== thumbRunToken) return
        thumbState.value = 'error'
        thumbError.value = e instanceof Error ? e.message : String(e)
    }
}
function handleThumbChange(e: Event) {
    const input = e.target as HTMLInputElement
    if (input.files && input.files.length > 0)
        void onThumbPicked(input.files[0])
    input.value = ''
}

function openUpload() {
    draftName.value = ''
    draftCode.value = ''
    draftMeta.value = {}
    jsonError.value = ''
    thumbRunToken++
    if (thumbUrl.value) URL.revokeObjectURL(thumbUrl.value)
    thumbBlob.value = undefined
    thumbUrl.value = undefined
    thumbState.value = 'idle'
    thumbError.value = ''
    uploadModalShow.value = true
}

async function uploadDraft() {
    if (uploading.value) return
    if (!draftCode.value.trim()) {
        showPop('请先选择工具 JSON 文件', 'failed')
        return
    }
    if (!thumbBlob.value) {
        showPop('请先选择头像图片（建议选择接近正方形的图片）', 'failed')
        return
    }
    uploading.value = true
    try {
        await precheckCustomToolCode(draftCode.value)
        const res = await uploadCustomToolAsResource({
            name: draftName.value || undefined,
            code: draftCode.value,
            ...draftMeta.value
        }, thumbBlob.value)
        if (res === 'ok') {
            showPop('上传成功，可前往"文件"页收藏，再经"从收藏添加"引入存档', 'success')
            uploadModalShow.value = false
        }
        else if (res === 'failed')
            showPop('上传失败', 'failed')
        // canceled（覆盖确认等环节主动取消）不打扰
    } catch (e) {
        showPop(`工具脚本不可用：${e instanceof Error ? e.message : e}`, 'failed')
    } finally {
        uploading.value = false
    }
}
</script>

<template>
<div class="customToolsManage">
    <button class="minor" @click="manageShow = true">管理自定义工具</button>
</div>

<Prompt v-if="manageShow" :bg-click-close="true" @close="manageShow = false">
    <div class="ctmModal">
        <div class="ctmTitle">管理自定义工具</div>
        <div v-if="uploadAccessNotice" class="smallNote">{{ uploadAccessNotice }}</div>
        <div class="smallNote" style="text-align: center;">
            工具本体不保存在存档内，仅保存链接并在打开时动态加载<br/>
            自定义工具是会在沙箱中运行的脚本，请仅使用可信来源的工具
        </div>
        <div v-if="entries.length === 0" class="smallNote" style="text-align: center;">
            本存档还没有自定义工具，可从收藏添加
        </div>
        <div v-for="e in entries" :key="e.id" class="ctmItem">
            <div class="ctmItemHead">
                <label class="ctmEnabled" :title="enabledOf(e) ? '点击禁用' : '点击启用'">
                    <input type="checkbox" :checked="enabledOf(e)" @change="setEnabled(e, ($event.target as HTMLInputElement).checked)"/>
                    <span class="ctmName">{{ e.name || '未命名' }}</span>
                </label>
                <span class="ctmStatus" :class="enabledOf(e) ? toolStore.getStatusOf(e.id)?.state : 'disabled'">
                    {{ !enabledOf(e) ? '已禁用'
                        : toolStore.getStatusOf(e.id)?.state === 'ready' ? '已加载'
                        : toolStore.getStatusOf(e.id)?.state === 'errored' ? '出错'
                        : '加载中' }}
                </span>
            </div>
            <div v-if="enabledOf(e) && toolStore.getStatusOf(e.id)?.state === 'errored'" class="ctmError">
                {{ toolStore.getStatusOf(e.id)?.errorMessage }}
            </div>
            <div v-if="enabledOf(e) && toolStore.getStatusOf(e.id)?.state === 'loading'" class="ctmLoading">
                正在从链接加载…
            </div>
            <div class="ctmOps">
                <button class="lite cancel" @click="deleteTarget = e">删除</button>
            </div>
        </div>
        <div class="ctmOps">
            <button v-if="userFileFavoriteStore.hasOpenFavoritesSidebar" @click="pickFromFavorites">从收藏添加</button>
            <button v-if="hasUserFileUploader()" class="ok" @click="openUpload">上传为资源</button>
        </div>
    </div>
</Prompt>

<Prompt v-if="uploadModalShow" :bg-click-close="false" @close="uploadModalShow = false">
    <div class="ctmModal ctmUploadModal">
        <div class="ctmTitle">上传自定义工具为资源</div>
        <div class="ctmField">
            <button class="lite" @click="jsonInput?.click()">选择工具 JSON 文件</button>
            <input ref="jsonInput" type="file" accept=".json, application/json"
                style="display: none" @change="handleJsonChange"/>
            <span v-if="draftName || draftCode" class="ctmFileName" :title="draftName">{{ draftName || '未命名' }}</span>
        </div>
        <div v-if="jsonError" class="ctmPasteError">{{ jsonError }}</div>
        <div v-else-if="draftCode" class="ctmInfo">
            <div v-for="[k, label] in metaFieldLabels.filter(([k]) => draftMeta[k])" :key="k" class="ctmMetaRow">
                <span class="ctmMetaLabel">{{ label }}</span>
                <span class="ctmMetaValue">{{ draftMeta[k] }}</span>
            </div>
            <div v-if="draftMeta.description" class="ctmMetaRow">
                <span class="ctmMetaLabel">完整描述</span>
                <span class="ctmMetaValue">{{ draftMeta.description }}</span>
            </div>
        </div>
        <div class="ctmAvatar">
            <div class="ctmAvatarPreview">
                <img v-if="thumbUrl" :src="thumbUrl" :width="customToolAvatarSize / 2" :height="customToolAvatarSize / 2"/>
                <div v-else class="ctmAvatarPlaceholder">未选择</div>
            </div>
            <div class="ctmAvatarSide">
                <div class="smallNote">资源头像：选择一张图片，将裁剪为正方形并压缩（均等丢弃上下或左右多出的部分）</div>
                <div class="smallNote">建议选择接近正方形的图片</div>
                <button class="lite" @click="thumbInput?.click()">选择图片</button>
                <input ref="thumbInput" type="file" accept="image/png, image/jpeg, image/webp"
                    style="display: none" @change="handleThumbChange"/>
                <div v-if="thumbState === 'processing'" class="smallNote">处理中…</div>
                <div v-else-if="thumbState === 'error'" class="ctmAvatarError">{{ thumbError }}</div>
            </div>
        </div>
        <div class="ctmOps">
            <button class="minor" @click="uploadModalShow = false">取消</button>
            <button class="confirm" :disabled="uploading || !draftCode.trim() || thumbState !== 'ok'"
                @click="uploadDraft">
                {{ uploading ? '上传中...' : '上传' }}
            </button>
        </div>
    </div>
</Prompt>

<Prompt v-if="deleteTarget" :bg-click-close="false" @close="deleteTarget = undefined">
    <div class="ctmModal ctmDeleteModal">
        <div>确认删除自定义工具「{{ deleteTarget.name || '未命名' }}」？</div>
        <div class="smallNote">删除的只是本存档中的引用；工具参数设置会一并清除</div>
        <div class="ctmOps">
            <button class="cancel" @click="deleteTarget = undefined">取消</button>
            <button class="ok" @click="confirmDelete">确定</button>
        </div>
    </div>
</Prompt>
</template>

<style scoped lang="scss">
.customToolsManage{
    display: flex;
    justify-content: center;
}
.ctmModal{
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 70vw;
    max-width: 480px;
    .ctmTitle{
        font-weight: bold;
        font-size: 14px;
        text-align: center;
    }
}
.ctmItem{
    border-radius: 10px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    box-shadow: 0px 0px 5px 0px #ccc;
    background-color: #eee;
    .ctmItemHead{
        display: flex;
        justify-content: space-between;
        align-items: center;
        .ctmEnabled{
            display: flex;
            align-items: center;
            gap: 6px;
            cursor: pointer;
            min-width: 0;
        }
        .ctmName{
            font-weight: bold;
            font-size: 14px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ctmStatus{
            font-size: 12px;
            color: #666;
            flex-shrink: 0;
            &.ready{ color: #2a7; }
            &.errored{ color: #c22; }
        }
    }
    .ctmError{
        font-size: 12px;
        color: #c22;
        background: #ffebee;
        padding: 4px 6px;
        border-radius: 4px;
        word-break: break-all;
    }
    .ctmLoading{
        font-size: 12px;
        color: #a70;
    }
}
.ctmOps{
    display: flex;
    justify-content: center;
    gap: 6px;
}
.ctmMetaRow{
    display: flex;
    gap: 6px;
    font-size: 12px;
    align-items: baseline;
    .ctmMetaLabel{
        color: #888;
        flex-shrink: 0;
    }
    .ctmMetaValue{
        color: #333;
        word-break: break-all;
        white-space: pre-wrap;
    }
}
.ctmUploadModal{
    .ctmField{
        display: flex;
        align-items: center;
        gap: 8px;
        .ctmFileName{
            font-size: 13px;
            color: #333;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    }
    .ctmPasteError{
        font-size: 12px;
        color: #c22;
        background: #ffebee;
        padding: 4px 6px;
        border-radius: 4px;
        word-break: break-all;
    }
    .ctmInfo{
        display: flex;
        flex-direction: column;
        gap: 2px;
        max-height: 160px;
        overflow-y: auto;
    }
    .ctmAvatar{
        display: flex;
        align-items: flex-start;
        gap: 10px;
        .ctmAvatarPreview{
            width: 128px;
            height: 128px;
            border: 1px solid #ddd;
            border-radius: 4px;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            img{
                width: 128px;
                height: 128px;
                object-fit: cover;
                display: block;
            }
            .ctmAvatarPlaceholder{
                font-size: 12px;
                color: #999;
            }
        }
        .ctmAvatarSide{
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 4px;
            .ctmAvatarError{
                font-size: 12px;
                color: #c22;
                word-break: break-all;
            }
        }
    }
}
.ctmDeleteModal{
    width: auto;
    min-width: 260px;
    max-width: 420px;
    text-align: center;
}
</style>
