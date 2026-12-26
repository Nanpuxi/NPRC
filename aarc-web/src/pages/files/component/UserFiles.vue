<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->

<script lang="ts" setup>
import { ref } from 'vue';
import { UserFileDto, UserFileType, UserFavoriteType, AuthGrantOn, AuthGrantTypeOfUserFile } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { storeToRefs } from 'pinia';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import UserFavoriteStar from '@/pages/components/UserFavoriteStar.vue';
import AuthGrantEdit from '@/pages/components/AuthGrantEdit.vue';
import SideBar from 'aarc-core/components/common/SideBar.vue';
import { isSvg } from '@/utils/fileUtils/ext';
import { buildUserFileContentUrl } from '@/utils/userFileUrl';
import { useNowTicker, timeAgoText, parseServerTimeString } from '@/utils/timeAgo';
import { userFileTypeOptions } from '../userFileTypeOptions';
import { colorSetAuthoringName } from '@/pages/colorSetAuthoring/routes/routesNames';
import copy from 'copy-to-clipboard';
import linkIcon from '@/assets/ui/chain.svg';
import settingsIcon from '@/assets/ui/gear.svg';
import penIcon from '@/assets/ui/pen.svg';

const props = defineProps<{
    files: UserFileDto[],
    emptyText?: string,
    allowEdit?: boolean,
    /** 为 true 时在类型徽标位置显示"x天前"（替代"新增x人收藏"徽标） */
    showTimeAgo?: boolean
}>()

const emit = defineEmits<{
    updated: [],
    searchOwner: [name: string],
    selectType: [type: UserFileType]
}>()

const api = useApiStore()
const { showPop } = useUniqueComponentsStore()
const { userInfo } = storeToRefs(useUserInfoStore())
const urlBase = import.meta.env.VITE_ApiUrlBase

function typeLabel(t?: UserFileType) {
    return userFileTypeOptions.find(o => o.value === t)?.label ?? '资源'
}

function alertPrivate() {
    window.alert('未对所有人公开，不会出现在其他用户的资源广场')
}

function alertIntro(intro?: string) {
    if (intro)
        window.alert(intro)
}

// 收藏状态变化后即时更新收藏人数（仅正式及以上账号的收藏会计入，游客不增减）
function onFavUpdated(file: UserFileDto, val: boolean) {
    if (file.isFavorited !== val && !userInfo.value.isTourist) {
        file.favoriteCount = Math.max(0, (file.favoriteCount ?? 0) + (val ? 1 : -1))
    }
    file.isFavorited = val
}

// "最新"排序下的"x天前"显示（共享逻辑见 utils/timeAgo）
const now = useNowTicker()
function timeAgoOf(lastActive?: string) {
    return timeAgoText(now.value, parseServerTimeString(lastActive))
}

const editSidebar = ref<InstanceType<typeof SideBar>>()
const editingFile = ref<UserFileDto>()
const editingName = ref('')
const editingIntro = ref('')

async function copyImageLink(file: UserFileDto) {
    // 存量资源没有 uniqueName，退回复制旧的 md5 静态链接
    const imageUrl = file.uniqueName
        ? buildUserFileContentUrl(file.uniqueName)
        : `${window.location.origin}${file.urlOriginal}`;
    const success = await copy(imageUrl);
    if (success) {
        showPop('已复制链接', 'success');
    } else {
        showPop('链接复制失败，请改用正规浏览器', 'failed');
    }
}

function startEditing(file: UserFileDto) {
    editingFile.value = file
    editingName.value = file.displayName || ''
    editingIntro.value = file.intro || ''
    editSidebar.value?.extend()
}

async function doneEditing() {
    if (!editingFile.value) return
    const res = await api.userFile.edit(editingFile.value.id ?? 0, editingName.value, editingIntro.value)
    if (res) {
        showPop('保存成功', 'success')
        editSidebar.value?.fold()
        emit('updated')
    }
}

function deleteFile() {
    const id = editingFile.value?.id
    if (!id) return
    if (!window.confirm('删除资源后，使用它的画布将无法再正常加载它，是否继续？'))
        return
    api.userFile.delete(id).then((res) => {
        if (res) {
            showPop('删除成功', 'success')
            editSidebar.value?.fold()
            emit('updated')
        }
    })
}
</script>

<template>
    <div v-if="files.length === 0" class="empty-state">
        <p>{{ emptyText ?? '暂无资源' }}</p>
    </div>
    <div v-else class="file-list">
        <div v-for="file in files" :key="file.id" class="file-item">
            <div class="file-preview">
                <div v-if="isSvg(file.storeName) && Number(file.size) > 100*1000" class="svg-placeholder">
                    <span class="svg-icon">SVG</span>
                </div>
                <img v-else
                  :src="urlBase + file.urlThumb" 
                  :alt="file.displayName" 
                  class="preview-image" 
                  loading="lazy"
                />
            </div>
            <div class="file-info">
                <h3 class="file-name">{{ file.displayName || '未命名文件' }}</h3>
                <div class="file-sub">
                    <span
                        class="type-badge clickable"
                        title="只看该类型"
                        @click="file.type !== undefined && emit('selectType', file.type)"
                    >{{ typeLabel(file.type) }}</span>
                    <span
                        v-if="file.isPrivate"
                        class="type-badge private-badge clickable"
                        title="未对所有人公开，不会出现在其他用户的资源广场"
                        @click="alertPrivate()"
                    >私有</span>
                    <span v-if="showTimeAgo && timeAgoOf(file.lastActive)" class="type-badge">
                        {{ timeAgoOf(file.lastActive) }}
                    </span>
                    <span v-else-if="file.recentFavoriteCount && !file.isPrivate" class="type-badge">
                        新增{{ file.recentFavoriteCount }}人收藏
                    </span>
                    <span v-if="file.intro" class="file-intro" :title="file.intro" @click="alertIntro(file.intro)">{{ file.intro }}</span>
                </div>
                <div class="file-footer">
                    <div
                        class="file-owner"
                        :class="{ clickable: !!file.ownerUserName }"
                        :title="file.ownerUserName ? '查看该用户的资源' : undefined"
                        @click="file.ownerUserName && emit('searchOwner', file.ownerUserName)"
                    >
                        {{ file.ownerUserName || '未知用户' }}
                    </div>
                    <div class="file-op">
                        <img :src="linkIcon" @click="copyImageLink(file)" title="复制原图片链接" />
                        <template v-if="!file.favHidden">
                            <UserFavoriteStar
                                class="file-op-fav-star"
                                :type="UserFavoriteType.UserFile"
                                :objectId="file.id!"
                                :isFavorited="file.isFavorited"
                                @updated="(val) => onFavUpdated(file, val)"
                            />
                            <span v-if="file.favoriteCount" class="fav-count" title="收藏人数（正式及以上账号）">
                                {{ file.favoriteCount }}
                            </span>
                        </template>
                        <img v-if="allowEdit !== false" :src="settingsIcon" @click="startEditing(file)" title="编辑"/>
                        <RouterLink
                            v-if="allowEdit !== false && file.type === UserFileType.ColorSet"
                            :to="{ name: colorSetAuthoringName, params: { id: file.id } }"
                            title="编辑颜色库内容" style="background-color: #999;"
                        >
                            <img :src="penIcon" />
                        </RouterLink>
                    </div>
                </div>
            </div>
        </div>
    </div>
    <SideBar ref="editSidebar">
        <h1>编辑资源</h1>
        <table class="fullWidth"><tbody>
            <tr>
                <td>名称</td>
                <td>
                    <input v-model="editingName" />
                </td>
            </tr>
            <tr>
                <td>简介</td>
                <td>
                    <input v-model="editingIntro" />
                </td>
            </tr>
            <tr>
                <td colspan="2">
                    <button @click="doneEditing">确认</button>
                </td>
            </tr>
        </tbody></table>
        <h1 style="margin-top: 30px;">授权管理</h1>
        <div class="auth-grant-section">
            <AuthGrantEdit :on="AuthGrantOn.UserFile" :on-id="editingFile?.id ?? 0" :type="AuthGrantTypeOfUserFile.View"/>
            <div class="smallNote">
                注：此处设置仅对当前资源有效，如果需要对全部资源生效，请使用“顶部栏-用户-资源授权管理”。
            </div>
            <div class="smallNoteVital">
                “私有”标记仅会在页面刷新后更新。
            </div>
        </div>
        <div class="delete-btn-container">
            <button @click="deleteFile" class="minor">删除资源</button>
        </div>
    </SideBar>
</template>

<style scoped lang="scss">
.empty-state {
    text-align: center;
    padding: 60px 0px;
    color: #666;
    p{
        margin-bottom: 10px;
    }
}

.file-list {
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
}

.file-item {
    width: 200px;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    background-color: #fff;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
    transition: transform 0.2s, box-shadow 0.2s;
}

.file-item:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 8px rgba(0, 0, 0, 0.15);
}

.file-preview {
    flex-shrink: 0;
    width: 100%;
    aspect-ratio: 1 / 1;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: #f5f5f5;
    overflow: hidden;
}

.file-op-fav-star {
    :deep(.user-favorite-star) {
        width: 16px;
        height: 16px;
        padding: 0;
    }
}

.preview-image {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.svg-placeholder {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: #f0f0f0;
}

.svg-icon {
    font-size: 14px;
    font-weight: bold;
    color: #666;
    padding: 4px 8px;
    border: 2px solid #666;
    border-radius: 4px;
}

.file-info {
    padding: 7px;
    text-align: center;
    background-color: #fff;
    box-sizing: border-box;
}

.file-sub {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: -4px 0 6px 0;
    .type-badge {
        flex-shrink: 0;
        font-size: 11px;
        line-height: 16px;
        color: #888;
        border: 1px solid #ddd;
        border-radius: 4px;
        padding: 0 4px;
        &.private-badge {
            color: #b7791f;
            border-color: #d69e2e;
        }
        &.clickable {
            cursor: pointer;
            &:hover {
                color: #333;
                border-color: #999;
            }
        }
    }
    .file-intro {
        font-size: 12px;
        color: #B3B3B3;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
        &:hover {
            text-decoration: underline;
        }
    }
}

.file-name {
    margin: 0 0 8px 0;
    font-size: 14px;
    font-weight: 500;
    color: #333;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.file-footer{
    display: flex;
    justify-content: space-between;
    align-items: center;
    .file-owner {
        margin: 0;
        font-size: 12px;
        color: #B3B3B3;
        max-width: calc(100% - 50px);
        white-space: nowrap;
        text-overflow: ellipsis;
        overflow: hidden;
        &.clickable {
            cursor: pointer;
            &:hover {
                text-decoration: underline;
            }
        }
    }
    .file-op{
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
        img{
            width: 16px;
            height: 16px;
            object-fit: contain;
            cursor: pointer;
            flex-shrink: 0;
        }
        .fav-count{
            font-size: 12px;
            color: #B3B3B3;
            margin-left: -3px;
        }
    }
}

.delete-btn-container {
    display: flex;
    justify-content: center;
    margin-top: 30px;
}

.auth-grant-section {
    margin-top: 10px;
    .smallNote {
        margin-top: 10px;
        font-size: 14px;
    }
}

@media (max-width: 768px) {
    .file-list{
        justify-content: space-between;
        row-gap: 14px;
        column-gap: 0px;
    }
    .file-item {
        width: calc((100% - 14px) / 2);
    }
}
</style>
