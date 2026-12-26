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
import { UserDto } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import Prompt from 'aarc-core/components/common/Prompt.vue';
import { ref, computed, onMounted, useTemplateRef } from 'vue';

const api = useApiStore()

const nameSearch = ref('')
const users = ref<UserDto[]>([])
const selectedIndex = ref(-1)
const inputRef = useTemplateRef<HTMLInputElement>('inputRef')

const hasUsers = computed(() => users.value.length > 0)

async function load(){
    users.value = []
    selectedIndex.value = -1
    if(!nameSearch.value) return
    const res = await api.user.quickSearch(nameSearch.value)
    if(res)
        users.value = res
}
let callLoadTimer = 0
function callLoad(){
    window.clearTimeout(callLoadTimer)
    callLoadTimer = window.setTimeout(load, 600)
}
async function selectUser(u:UserDto|undefined) {
    emit('select', u)
}
function selectCurrentUser() {
    if (selectedIndex.value >= 0 && selectedIndex.value < users.value.length) {
        selectUser(users.value[selectedIndex.value])
    }
}
function handleKeydown(e: KeyboardEvent) {
    if (!hasUsers.value) return
    
    switch (e.key) {
        case 'ArrowDown':
            e.preventDefault()
            selectedIndex.value = (selectedIndex.value + 1) % users.value.length
            break
        case 'ArrowUp':
            e.preventDefault()
            selectedIndex.value = selectedIndex.value <= 0 
                ? users.value.length - 1 
                : selectedIndex.value - 1
            break
        case 'Enter':
            e.preventDefault()
            selectCurrentUser()
            break
    }
}
const emit = defineEmits<{
    (e:'select', u:UserDto|undefined): void
}>()

onMounted(() => {
    inputRef.value?.focus()
})
</script>

<template>
<Prompt @close="selectUser(undefined)" :bg-click-close="true">
    <div class="user-select-title">用户选择器</div>
    <div class="user-select">
        <input 
            ref="inputRef"
            v-model="nameSearch" 
            placeholder="搜索用户名" 
            @input="callLoad"
            @keydown="handleKeydown"
        />
        <div class="user-select-res">
            <div 
                v-for="(user, index) in users" 
                :key="user.id" 
                @click="selectUser(user)"
                @mouseenter="selectedIndex = index"
                :class="{ 'selected': index === selectedIndex }"
            >
                {{ user.name }}
            </div>
        </div>
    </div>
</Prompt>
</template>

<style scoped lang="scss">
.user-select-title{
    font-size: 18px;
    font-weight: bold;
    margin-bottom: 8px;
    text-align: center;
}
.user-select{
    width: 240px;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 10px;
    input{
        align-self: center;
    }
    .user-select-res{
        height: 300px;
        overflow-y: auto;
        &>div{
            padding: 5px;
            margin-bottom: 5px;
            border-radius: 5px;
            cursor: pointer;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            &:hover, &.selected{
                background-color: #ddd;
            }
        }
    }
}
</style>
