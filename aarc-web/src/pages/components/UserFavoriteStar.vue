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
import { UserFavoriteType } from '@/app/com/apiGenerated';
import iconStarSolid from '@/assets/ui/starSolid.svg';
import iconStarHollow from '@/assets/ui/starHollow.svg';
import UserFavoriteGroupPrompt from './UserFavoriteGroupPrompt.vue';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { storeToRefs } from 'pinia';

const props = defineProps<{
    type: UserFavoriteType,
    objectId: number,
    isFavorited?: boolean
}>()

const emit = defineEmits<{
    (e: 'updated', isFavorited: boolean): void
}>()

const { userInfo } = storeToRefs(useUserInfoStore())
const showPrompt = ref(false)
const override = ref<boolean | undefined>(undefined)
const displayFavorited = computed(() => override.value ?? props.isFavorited ?? false)

function handleUpdated(newIsFavorited: boolean) {
    override.value = newIsFavorited
    emit('updated', newIsFavorited)
}
</script>

<template>
    <span v-if="userInfo.id" class="user-favorite-star-wrap">
        <img
            class="user-favorite-star"
            :src="displayFavorited ? iconStarSolid : iconStarHollow"
            @click.stop="showPrompt = true"
        />
        <UserFavoriteGroupPrompt
            v-if="showPrompt"
            :type="type"
            :objectId="objectId"
            :show="showPrompt"
            @close="showPrompt = false"
            @updated="handleUpdated"
        />
    </span>
</template>

<style lang="scss" scoped>
.user-favorite-star-wrap{
    display: inline-block;
    line-height: 0;
}
.user-favorite-star{
    width: 20px;
    height: 20px;
    padding: 6px;
    object-fit: contain;
    cursor: pointer;
    &:hover{
        filter: brightness(0.7);
    }
}
</style>
