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
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import { UserFileDto, UserFileType, UserFavoriteType } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { storeToRefs } from 'pinia';
import { useHomePageLocalConfigStore } from '@/app/localConfig/homePageLocalConfig';
import UserFavoriteStar from './UserFavoriteStar.vue';
import Loading from '@/components/common/Loading.vue';
import { isSvg } from '@/utils/fileUtils/ext';
import { useNowTicker, timeAgoText, parseServerTimeString } from '@/utils/timeAgo';
import { userFileTypeOptions } from '../files/userFileTypeOptions';
import { userFileMarket } from '../files/routes/routesNames';
import { staStyleAuthoringName } from '../etc/routes/routesNames.ts';

// 首页热门资源横排：一次性查询（无实时更新），
// 排序方式记忆于 homePageLocalConfig，默认"收藏暴增"
const api = useApiStore()
const { userInfo } = storeToRefs(useUserInfoStore())
const homePageLocalConfig = useHomePageLocalConfigStore()
const urlBase = import.meta.env.VITE_ApiUrlBase

const TAKE = 20
const orderby = ref(homePageLocalConfig.hotUserFilesOrderby)
const selectedType = ref<UserFileType | null>(homePageLocalConfig.hotUserFilesType)
const list = ref<UserFileDto[]>()
const isTimeMode = computed(() => orderby.value === 'time')

// "最近更新"模式下显示相对时间（共享逻辑见 utils/timeAgo）
const now = useNowTicker()
function timeAgoOf(lastActive?: string){
    return timeAgoText(now.value, parseServerTimeString(lastActive))
}
const listRef = useTemplateRef('listRef')

/** 滚动位置：不在最左/最右端时，对应侧显示阴影提示可继续滚动 */
const scrolledFromLeft = ref(false)
const scrolledFromRight = ref(false)
function updateScrollEdges(){
    const el = listRef.value
    if(!el){
        scrolledFromLeft.value = false
        scrolledFromRight.value = false
        return
    }
    scrolledFromLeft.value = el.scrollLeft > 1
    scrolledFromRight.value = el.scrollLeft < el.scrollWidth - el.clientWidth - 1
}

async function load(){
    const res = await api.userFile.search(
        undefined, orderby.value, 0, TAKE, selectedType.value, false, !isTimeMode.value)
    if(res){
        list.value = res
        // 列表渲染完成后更新滚动阴影状态
        setTimeout(updateScrollEdges, 0)
    }
}

// 收藏状态变化后即时更新收藏人数（游客收藏不计入统计，不增减）
function onFavUpdated(file: UserFileDto, val: boolean){
    if(file.isFavorited !== val && !userInfo.value.isTourist){
        file.favoriteCount = Math.max(0, (file.favoriteCount ?? 0) + (val ? 1 : -1))
    }
    file.isFavorited = val
}

watch(orderby, (newVal) => {
    homePageLocalConfig.hotUserFilesOrderby = newVal
    list.value = undefined
    load()
})

watch(selectedType, (newVal) => {
    homePageLocalConfig.hotUserFilesType = newVal
    list.value = undefined
    load()
})

onMounted(() => {
    load()
    window.addEventListener('resize', updateScrollEdges)
})

onUnmounted(() => {
    window.removeEventListener('resize', updateScrollEdges)
})
</script>

<template>
<div v-if="list">
    <div class="configRow">
        <label>
            <select v-model="selectedType">
                <option :value="null">全部类型</option>
                <option v-for="opt in userFileTypeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>
        </label>
        <label>
            <select v-model="orderby">
                <option value="favRecent">收藏暴增</option>
                <option value="fav">收藏最多</option>
                <option value="time">最近更新</option>
            </select>
        </label>
    </div>
    <div v-if="list.length === 0" class="emptyTip">暂无资源</div>
    <div
        v-else
        class="scrollShadowWrap"
        :class="{ fromLeft: scrolledFromLeft, fromRight: scrolledFromRight }"
    >
    <div ref="listRef" class="hotFiles" @scroll="updateScrollEdges">
    <div v-for="f in list" :key="f.id" class="hotFileItem">
        <div class="thumb">
            <div v-if="isSvg(f.storeName) && Number(f.size) > 100*1000" class="svgPlaceholder">SVG</div>
            <img v-else :src="urlBase + f.urlThumb" :alt="f.displayName" loading="lazy" />
        </div>
        <div class="fileName">{{ f.displayName || '未命名文件' }}</div>
        <RouterLink
            v-if="f.ownerUserName"
            :to="{ name: userFileMarket, query: { search: `u:${f.ownerUserName}` } }"
            class="ownerName"
            :title="`在资源广场查看 ${f.ownerUserName} 的资源`"
        >—{{ f.ownerUserName }}—</RouterLink>
        <div v-else class="ownerName">—未知用户—</div>
        <div v-if="!f.favHidden" class="favRow">
            <UserFavoriteStar
                :type="UserFavoriteType.UserFile"
                :objectId="f.id!"
                :isFavorited="f.isFavorited"
                @updated="(val) => onFavUpdated(f, val)"
            />
            <span v-if="f.favoriteCount" class="favCount" title="收藏人数（正式及以上账号）">
                {{ f.favoriteCount }}
            </span>
        </div>
        <div v-if="isTimeMode && timeAgoOf(f.lastActive)" class="timeAgo">
            {{ timeAgoOf(f.lastActive) }}
        </div>
        <div v-else-if="f.recentFavoriteCount" class="recentFav" title="近期新增收藏人数（正式及以上账号）">
            新增{{ f.recentFavoriteCount }}人收藏
        </div>
    </div>
    </div>
    <div class="hint">
        点击★即可收藏并用于自己的存档<br/>
        前往<RouterLink :to="{name:userFileMarket}">资源广场</RouterLink>查看更多，或<RouterLink :to="{name:staStyleAuthoringName}">了解车站样式创作</RouterLink>
    </div>
    </div>
</div>
<Loading v-else></Loading>
</template>

<style scoped lang="scss">
.configRow{
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 6px;
    min-height: 24px;
    select{
        font-size: 14px;
        padding: 2px 4px;
        margin: 0px;
    }
}
.emptyTip{
    text-align: center;
    color: #666;
    padding: 20px 0px;
}
.scrollShadowWrap{
    position: relative;
    &::before, &::after{
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        width: 14px;
        pointer-events: none;
        z-index: 1;
        opacity: 0;
        transition: opacity 0.25s ease;
    }
    &::before{
        left: 0;
        background: linear-gradient(to right, rgba(0, 0, 0, 0.18), transparent);
    }
    &::after{
        right: 0;
        background: linear-gradient(to left, rgba(0, 0, 0, 0.18), transparent);
    }
    &.fromLeft::before{
        opacity: 1;
    }
    &.fromRight::after{
        opacity: 1;
    }
}
.hotFiles{
    display: flex;
    flex-direction: row;
    flex-wrap: nowrap;
    max-width: 100%;
    overflow-x: auto;
    justify-content: flex-start;
    gap: 15px;
    padding: 15px;
}
.hotFileItem{
    flex-shrink: 0;
    flex-grow: 0;
    width: 120px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    .thumb{
        width: 120px;
        aspect-ratio: 1 / 1;
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: #f5f5f5;
        border-radius: 8px;
        overflow: hidden;
        img{
            width: 100%;
            height: 100%;
            object-fit: cover;
        }
        .svgPlaceholder{
            font-size: 14px;
            font-weight: bold;
            color: #666;
            padding: 4px 8px;
            border: 2px solid #666;
            border-radius: 4px;
        }
    }
    .fileName, .ownerName{
        max-width: 90%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        user-select: none;
    }
    .ownerName{
        min-width: 80px;
        text-align: center;
        font-size: 0.8em;
        color: #666;
        font-weight: bold;
        text-decoration: none;
        &:hover{
            text-decoration: underline;
        }
    }
    .favRow{
        display: flex;
        align-items: center;
        gap: 2px;
        .favCount{
            font-size: 12px;
            color: #B3B3B3;
        }
    }
    .recentFav{
        font-size: 0.75em;
        color: #d4883a;
        white-space: nowrap;
        user-select: none;
    }
    .timeAgo{
        font-size: 0.8em;
        color: #666;
        white-space: nowrap;
        user-select: none;
    }
}
.hint{
    text-align: center;
    color: cornflowerblue;
    font-size: 14px;
    padding-bottom: 20px;
    a{
        color: cornflowerblue;
        text-decoration: underline;
    }
}
</style>
