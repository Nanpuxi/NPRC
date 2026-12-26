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
import { onMounted, ref, useTemplateRef } from 'vue'
import { TopbarModel } from '@/app/topbar/topbarModel';
import { getTopbarData } from '@/app/topbar/topbarData';
import itemsImg from '@/assets/ui/items.svg';
import defaultAvatar from '@/assets/defaultAvatar.svg'
import TopbarBodyHorizontal from './TopbarBodyHorizontal.vue';
import TopbarBodyVertical from './TopbarBodyVertical.vue';
import { storeToRefs } from 'pinia';
import { useRouter } from 'vue-router';
import { useUserInfoStore } from '@/app/globalStores/userInfo';
import { useSavesRoutesJump } from '@/pages/saves/routes/routesJump';

const topbarModel = ref<TopbarModel>();
const { userInfo } = storeToRefs(useUserInfoStore())
const router = useRouter();
const { mySavesRoute } = useSavesRoutesJump()
onMounted(async()=>{
    topbarModel.value = await getTopbarData();
})

const topbarBodyVert = useTemplateRef("topbarBodyVert")
function toggleFold(){
    topbarBodyVert.value?.toggleFold();
}
</script>

<template>
<div class="topbarParent">
    <div class="logo" @click="router.push('/')">
        <img src="/aarc-logo.svg" alt="aarcLogo" />
        <div class="logoText">
            <div class="logoText1">AARC</div>
            <div class="logoText2">线路图画布</div>
        </div>
    </div>
    <div v-if="topbarModel" class="topbarHori">
        <TopbarBodyHorizontal :data="topbarModel"></TopbarBodyHorizontal>
    </div>
    <div class="right">
        <RouterLink v-if="!!userInfo?.id" :to="mySavesRoute()" class="avt">
            <img :src="defaultAvatar"/>
        </RouterLink>
        <div class="foldBtn">
            <img :src="itemsImg" @click="toggleFold"/>
        </div>
    </div>
</div>
<div class="topbarParentShadow"></div>
<div v-if="topbarModel" class="topbarVert">
    <TopbarBodyVertical :data="topbarModel" ref="topbarBodyVert"></TopbarBodyVertical>
</div>
</template>

<style scoped lang="scss">
@use '@/styles/globalValues';
@use 'aarc-core/styles/safeArea.scss' as safe;

$topbar-logo-area-width : 110px;

.notifExists{
    position: absolute;
    top:-1px;right: -1px;
}
.logo{
    width: $topbar-logo-area-width;
    height: 42px;
    position: absolute;
    left: 10px;
    display: flex;
    align-items: center;
    gap:5px;
    cursor: pointer;
    img{
        object-fit: contain;
        height: 40px;
        width: 40px;
    }
    .logoText{
        flex-grow: 1;
        margin-right: 10px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        text-align: center;
        gap: 0px;
        color: #333;
        .logoText1{
            font-size: 18px;
            height: 23px;
        }
        .logoText2{
            font-size: 10px;
        }
    }
}

.topbarParent{
    position: fixed;
    top: 0px;
    left: 0px;
    right: 0px;
    height: globalValues.$topbar-height-total;
    padding: safe.$safe-top safe.$safe-right 0 safe.$safe-left;
    box-sizing: border-box;
    z-index: 1000;
    display: flex;
    justify-content: left;
    align-items: center;
    background-color: white;
}
.topbarParentShadow{
    position: fixed;
    top: 0px;
    left: 0px;
    right: 0px;
    height: globalValues.$topbar-height-total;
    z-index: 900;
    box-shadow: 0px 0px 10px 0px rgba(0,0,0,0.7);
}

.right{
    position: absolute;
    right: calc(10px + #{safe.$safe-right});
    display: flex;
    justify-content: right;
    gap: 7px;
    align-items: center;
    .avt{
        img{
            width: 35px;
            height: 35px;
            border-radius: 1000px;
            object-fit: contain;
        }
    }
    .foldBtn{
        height: 25px;
        width: 25px;
        padding: 5px;
        border-radius: 1000px;
        background-color: #eee;
        cursor: pointer;
        position: relative;
        img{
            width: 25px;
            height: 25px;
            object-fit: contain;
        }
    }
    img{
        cursor: pointer;
    }
}

.topbarHori{
    display: none;
    margin-left: calc($topbar-logo-area-width + 10px);
}
@media screen and (min-width: 650px){
    .foldBtn{
        display: none;
    }
    .topbarHori{
        display: block;
    }
    .topbarVert{
        display: none;
    }
}
</style>