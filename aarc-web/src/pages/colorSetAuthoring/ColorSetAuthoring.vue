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
import { ref, computed, watch, onBeforeUpdate, type ComponentPublicInstance } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { UserFileDto, UserFileType } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import Loading from '@/components/common/Loading.vue';
import { buildUserFileContentUrl } from '@/utils/userFileUrl';
import { uploadUserFileGuarded } from '@/app/com/userFileUploadGuard';
import { userFileList } from '@/pages/files/routes/routesNames';
import ColorLineEditor from './ColorLineEditor.vue';
import {
    ColorSetEntry,
    emptyEntry, isEntryEmpty, parseColorSetFile, parseEntryContent, stringifyColorSetFile,
    buildEntryFromSaveFile, buildColorSetThumbBlob, maxColorSetFileItems, maxColorSetFileBytes,
} from './colorSetAuthoringModel';

const route = useRoute();
const router = useRouter();
const api = useApiStore();
const { showPop } = useUniqueComponentsStore();
const { isLogined, isLoginedTourist } = useUserInfoStore();

const fileId = computed<number | undefined>(() => {
    const id = Number(route.params.id);
    return Number.isInteger(id) && id > 0 ? id : undefined;
});

const loading = ref(false);
const notFound = ref(false);
const saving = ref(false);
const existingFile = ref<UserFileDto>();
const displayName = ref('');
const intro = ref('');
const entries = ref<ColorSetEntry[]>([emptyEntry()]);

watch(fileId, () => { init(); }, { immediate: true });

function init() {
    loading.value = false;
    notFound.value = false;
    existingFile.value = undefined;
    displayName.value = '';
    intro.value = '';
    entries.value = [emptyEntry()];
    if (fileId.value) {
        void loadExisting(fileId.value);
    }
}

/** 分页拉取自己名下所有配色资源，按 id 找到正在编辑的那个 */
async function findOwnFileById(id: number): Promise<UserFileDto | undefined> {
    const pageSize = 50;
    let skip = 0;
    while (true) {
        const batch = await api.userFile.get(skip, pageSize, undefined, undefined, UserFileType.ColorSet);
        if (!batch || batch.length === 0)
            return undefined;
        const found = batch.find(x => x.id === id);
        if (found)
            return found;
        if (batch.length < pageSize)
            return undefined;
        skip += batch.length;
    }
}

async function loadExisting(id: number) {
    loading.value = true;
    try {
        const file = await findOwnFileById(id);
        if (!file) {
            notFound.value = true;
            return;
        }
        existingFile.value = file;
        displayName.value = file.displayName || '';
        intro.value = file.intro || '';
        const url = file.uniqueName
            ? buildUserFileContentUrl(file.uniqueName)
            : (import.meta.env.VITE_ApiUrlBase || window.location.origin) + file.urlOriginal;
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        const items = parseColorSetFile(await res.text());
        entries.value = items.map(item => ({
            name: item.name,
            pri: item.pri,
            ...parseEntryContent(item.content),
        }));
        if (entries.value.length === 0)
            entries.value = [emptyEntry()];
    } catch (e) {
        console.error('加载颜色库资源失败', e);
        showPop(`加载失败：${e instanceof Error ? e.message : '未知错误'}`, 'failed');
        notFound.value = true;
    } finally {
        loading.value = false;
    }
}

function addEntry() {
    entries.value.push(emptyEntry());
}

/** 从存档文件（.save.json）导入：读取其中的线路名与颜色，生成一个新的颜色集 */
async function onImportSaveFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file)
        return;
    try {
        const entry = buildEntryFromSaveFile(await file.text(), file.name);
        // 页面初始自带的那个空颜色集如果仍是空的，直接替换成导入结果
        if (entries.value.length === 1 && isEntryEmpty(entries.value[0]))
            entries.value[0] = entry;
        else
            entries.value.push(entry);
        showPop(`已导入 ${entry.lines.length} 条线路为颜色集「${entry.name}」`, 'success');
    } catch (err) {
        console.error('从存档导入失败', err);
        showPop(`导入失败：${err instanceof Error ? err.message : '未知错误'}`, 'failed');
    } finally {
        input.value = '';
    }
}
function removeEntry(idx: number) {
    entries.value.splice(idx, 1);
    if (entries.value.length === 0)
        entries.value.push(emptyEntry());
}
function addLine(entry: ColorSetEntry) {
    entry.lines.push({ text: '', color: '' });
}
function removeLine(entry: ColorSetEntry, idx: number) {
    entry.lines.splice(idx, 1);
}

// AuColorPicker 的"点击外部关闭"由宿主实现：容器 @click 统一 close 全部取色器，
// 取色器内部带 panel-click-stop-propagation + entry-respond-delay（见 ColorLineEditor）
const linePickers: InstanceType<typeof ColorLineEditor>[] = [];
function collectLinePicker(el: Element | ComponentPublicInstance | null) {
    if (el)
        linePickers.push(el as InstanceType<typeof ColorLineEditor>);
}
onBeforeUpdate(() => { linePickers.length = 0; });
function closeAllPickers() {
    for (const p of linePickers)
        p?.close();
}

const fileJson = computed(() => stringifyColorSetFile(entries.value));
const fileBytes = computed(() => new Blob([fileJson.value]).size);
const fileStatsText = computed(() =>
    `${entries.value.length} 个颜色集 / ${(fileBytes.value / 1024).toFixed(1)}KB（数据源上限 ${maxColorSetFileItems} 个 / ${maxColorSetFileBytes / 1024}KB）`);

/** 收集校验错误；通过时返回 undefined */
function validate(): string | undefined {
    if (!displayName.value.trim())
        return '请输入显示名称';
    if (displayName.value.trim().length >= 64)
        return '显示名称过长（需小于 64 字符）';
    if (intro.value.length >= 128)
        return '简介过长（需小于 128 字符）';
    const valid = entries.value.filter(e => !isEntryEmpty(e));
    if (valid.length === 0)
        return '至少需要 1 个颜色集';
    for (let i = 0; i < valid.length; i++) {
        if (!valid[i].name.trim())
            return `第 ${i + 1} 个颜色集缺少名称`;
        if (!Number.isInteger(valid[i].pri))
            return `颜色集「${valid[i].name}」的优先级必须是整数`;
    }
    if (valid.length > maxColorSetFileItems)
        return `颜色集过多（${valid.length} 个），数据源上限 ${maxColorSetFileItems} 个`;
    if (fileBytes.value > maxColorSetFileBytes)
        return `文件过大（${(fileBytes.value / 1024).toFixed(1)}KB），数据源上限 ${maxColorSetFileBytes / 1024}KB`;
    return undefined;
}

async function save() {
    const err = validate();
    if (err) {
        showPop(err, 'failed');
        return;
    }
    // 过滤完全空白的条目，保证保存的内容与校验一致
    entries.value = entries.value.filter(e => !isEntryEmpty(e));
    if (entries.value.length === 0)
        entries.value = [emptyEntry()];
    const blob = new Blob([fileJson.value], { type: 'application/json' });
    const thumb = await buildColorSetThumbBlob(entries.value);
    saving.value = true;
    try {
        const id = fileId.value;
        if (id) {
            // 覆盖已有资源：内容走 overwriteId 上传，名称/简介走 Edit
            await api.userFile.upload(
                { data: blob, fileName: 'colorset.json' },
                thumb ? { data: thumb, fileName: 'thumb.webp' } : undefined,
                displayName.value.trim(), intro.value.trim(),
                UserFileType.ColorSet, id);
            await api.userFile.edit(id, displayName.value.trim(), intro.value.trim());
            showPop('已保存并覆盖原资源', 'success');
        } else {
            const res = await uploadUserFileGuarded({
                file: blob,
                fileName: 'colorset.json',
                thumb,
                displayName: displayName.value.trim(),
                intro: intro.value.trim(),
                type: UserFileType.ColorSet,
            });
            if (res === 'ok') {
                showPop('上传成功', 'success');
                const existing = await api.userFile.findExisting(displayName.value.trim(), UserFileType.ColorSet);
                if (existing?.id)
                    router.replace({ name: route.name, params: { id: existing.id } });
            } else if (res === 'canceled') {
                showPop('已取消上传', 'info');
            } else {
                showPop('上传失败', 'failed');
            }
        }
    } catch (e) {
        console.error('保存颜色库失败', e);
        showPop('保存失败，请检查登录状态后重试', 'failed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <h1 class="h1WithBtns">
        {{ fileId ? '编辑颜色库' : '新建颜色库' }}
        <div v-if="isLogined && !isLoginedTourist">
            <button :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存并上传' }}</button>
        </div>
    </h1>

    <div v-if="!isLogined" class="notice">
        <p>请先登录后再创建或编辑颜色库。</p>
    </div>
    <div v-else-if="isLoginedTourist" class="notice">
        <p>游客用户无法上传资源，转正为"正式用户"后即可创建颜色库。</p>
        <p>你也可以在<RouterLink :to="{ name: userFileList }">"我的资源"</RouterLink>中查看他人公开的颜色库资源。</p>
    </div>
    <Loading v-else-if="loading"></Loading>
    <div v-else-if="notFound" class="notice">
        <p>未找到指定的颜色库资源（可能不属于你或已被删除）。</p>
        <button @click="router.push({ name: route.name, params: {} })">改为新建</button>
    </div>

    <div v-else class="authoring" @click="closeAllPickers">
        <section class="meta">
            <div class="metaRow">
                <label>显示名称</label>
                <input v-model="displayName" maxlength="63" placeholder="例如：xx的架空颜色库" />
            </div>
            <div class="metaRow">
                <label>简介</label>
                <input v-model="intro" maxlength="127" placeholder="可选" />
            </div>
            <div class="metaRow stats">{{ fileStatsText }}</div>
        </section>

        <section class="importBar">
            <span class="importLabel">从存档导入：</span>
            <label class="importBtn">
                选择存档文件（.json）
                <input type="file" accept=".json,application/json" @change="onImportSaveFile" />
            </label>
            <span class="importHint">读取存档中的线路名称与颜色，生成一个新的颜色集（伪线不导入）</span>
        </section>

        <p class="hint">
            保存并收藏后可在编辑器"数据源"中从收藏添加本资源来使用它，在线路列表顶部切换开关，即可使用颜色库中的颜色填充。
            添加数据源时开启“自动加载+覆盖同名”，即可在此处更新后，自动更新存档内的颜色库。
        </p>

        <section v-for="(entry, eIdx) in entries" :key="eIdx" class="entry">
            <div class="entryHead">
                <input v-model="entry.name" class="entryName" placeholder="颜色集名称" />
                <label class="priField">
                    优先级
                    <input v-model.number="entry.pri" type="number" step="1" />
                </label>
                <button class="cancel" @click="removeEntry(eIdx)">删除此颜色集</button>
            </div>
            <input v-model="entry.keywordsLine" class="keywords" placeholder="关键词，用 / 分隔" />
            <div class="lines">
                <div v-for="(line, lIdx) in entry.lines" :key="lIdx" class="line">
                    <input v-model="line.text" class="lineName" placeholder="线路名" />
                    <span class="colon">:</span>
                    <input v-model="line.color" class="lineColor" placeholder="#RRGGBB" />
                    <ColorLineEditor :ref="collectLinePicker" :line="line"/>
                    <button class="minor lineRemove" @click="removeLine(entry, lIdx)">×</button>
                </div>
                <button class="lite addLine" @click="addLine(entry)">+ 添加线路</button>
            </div>
        </section>

        <button class="addEntry" @click="addEntry">+ 添加颜色集</button>

        <button class="saveBottom" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存并上传颜色库' }}</button>
    </div>
</template>

<style scoped lang="scss">
.notice {
    text-align: center;
    color: #666;
    padding: 40px 0px;
    p {
        margin-bottom: 10px;
    }
    a {
        color: cornflowerblue;
    }
}

.authoring {
    display: flex;
    flex-direction: column;
    gap: 14px;
    // 底部留出充足空间，避免页面末尾的取色器面板被视口裁掉
    padding-bottom: 300px;

    .hint {
        color: #666;
        font-size: 13px;
        line-height: 1.7;
        margin: 0;
        code {
            background: #f3f4f6;
            border-radius: 4px;
            padding: 0 4px;
        }
    }
}

.meta {
    display: flex;
    flex-direction: column;
    gap: 8px;
    .metaRow {
        display: flex;
        align-items: center;
        gap: 8px;
        label {
            width: 64px;
            flex-shrink: 0;
            color: #666;
            font-size: 13px;
        }
        input {
            flex: 1;
            margin: 0;
        }
        &.stats {
            color: #999;
            font-size: 12px;
            padding-left: 72px;
        }
    }
}

.importBar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    .importLabel {
        color: #666;
        font-size: 13px;
        white-space: nowrap;
    }
    .importBtn {
        display: inline-block;
        padding: 4px 12px;
        border: 1px dashed #aaa;
        border-radius: 6px;
        color: #666;
        font-size: 13px;
        cursor: pointer;
        input[type='file'] {
            display: none;
        }
        &:hover {
            border-color: cornflowerblue;
            color: cornflowerblue;
        }
    }
    .importHint {
        color: #999;
        font-size: 12px;
    }
}

.entry {
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: #fff;

    .entryHead {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        .entryName {
            flex: 1;
            margin: 0;
            font-weight: 600;
        }
        .priField {
            display: flex;
            align-items: center;
            gap: 4px;
            color: #666;
            font-size: 13px;
            white-space: nowrap;
            input {
                width: 72px;
                margin: 0;
            }
        }
    }

    .keywords {
        margin: 0;
        color: #333;
    }

    .lines {
        display: flex;
        flex-direction: column;
        gap: 6px;
        .line {
            display: flex;
            align-items: center;
            gap: 6px;
            .lineName {
                flex: 2;
                margin: 0;
                min-width: 0;
            }
            .colon {
                color: #666;
            }
            .lineColor {
                flex: 1;
                margin: 0;
                min-width: 0;
            }
            .lineRemove {
                flex-shrink: 0;
                padding: 2px 8px;
            }
        }
        .addLine {
            align-self: flex-start;
        }
    }
}

.addEntry {
    align-self: flex-start;
}

.saveBottom {
    align-self: center;
    min-width: 220px;
    margin-top: 10px;
    font-size: 15px;
    font-weight: 600;
}

@media (max-width: 600px) {
    .authoring .meta .metaRow {
        flex-wrap: wrap;
        &.stats {
            padding-left: 0;
        }
    }
    .authoring .entry .entryHead {
        // 移动端：颜色集名称独占一行，优先级与删除按钮换行排布
        .entryName {
            flex-basis: 100%;
        }
        .priField {
            flex: 1;
        }
    }
}
</style>
