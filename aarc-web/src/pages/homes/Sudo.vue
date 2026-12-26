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
import { useApiStore } from '@/app/com/apiStore';
import { ref } from 'vue';

const api = useApiStore()
const masterKey = ref<string>()
const mode = ref<keyof typeof api.sudo>()

const initAdminUserName = ref<string>()
const initAdminResMsg = ref<string>()
async function initAdmin() {
    initAdminResMsg.value = undefined
    initAdminResMsg.value = await api.sudo.initAdmin(initAdminUserName.value, masterKey.value)
}

const initUsersCsv = ref<string>()
const initUsersResMsg = ref<string>()
async function initUsersFromCsv() {
    initUsersResMsg.value = undefined
    initUsersResMsg.value = await api.sudo.initUsersFromCsv(initUsersCsv.value, masterKey.value)
}

const runBackupCleanupResMsg = ref<string>()
async function runBackupCleanup() {
    runBackupCleanupResMsg.value = undefined
    runBackupCleanupResMsg.value = await api.sudo.runBackupCleanup(masterKey.value)
}

const migrateDbResMsg = ref<string>()
async function migrateDb() {
    migrateDbResMsg.value = undefined
    migrateDbResMsg.value = await api.sudo.migrateDb(masterKey.value)
}

const removeAllPublicSaveEditAuthGrantsMsg = ref<string>()
async function removeAllPublicSaveEditAuthGrants() {
    removeAllPublicSaveEditAuthGrantsMsg.value = undefined
    removeAllPublicSaveEditAuthGrantsMsg.value = await api.sudo.removeAllPublicSaveEditAuthGrants(masterKey.value)
}

const setUserAsAdminUserId = ref<number>()
const setUserAsAdminResMsg = ref<string>()
async function setUserAsAdmin() {
    setUserAsAdminResMsg.value = undefined
    setUserAsAdminResMsg.value = await api.sudo.setUserAsAdmin(setUserAsAdminUserId.value, masterKey.value)
}

const unbindEmailAddr = ref<string>()
const unbindEmailResMsg = ref<string>()
async function unbindEmail() {
    unbindEmailResMsg.value = undefined
    unbindEmailResMsg.value = await api.sudo.unbindEmail(unbindEmailAddr.value, masterKey.value)
}

const maxSaveIdResMsg = ref<string>()
async function getMaxSaveId() {
    maxSaveIdResMsg.value = undefined
    maxSaveIdResMsg.value = await api.sudo.getMaxSaveId(masterKey.value)
}
</script>

<template>
<div style="padding: 20px;">
    <div class="modes">
        <button :class="mode=='initAdmin'?'confirm':'minor'"
            @click="mode='initAdmin';initAdminResMsg = undefined">
            初始化管理员账号
        </button>
        <button :class="mode=='initUsersFromCsv'?'confirm':'minor'"
            @click="mode='initUsersFromCsv';initUsersResMsg = undefined">
            批量初始化用户
        </button>
        <button :class="mode=='runBackupCleanup'?'confirm':'minor'"
            @click="mode='runBackupCleanup';runBackupCleanupResMsg = undefined">
            运行备份清理
        </button>
        <button :class="mode=='migrateDb'?'confirm':'minor'"
            @click="mode='migrateDb';migrateDbResMsg = undefined">
            更新数据库架构
        </button>
        <button :class="mode=='removeAllPublicSaveEditAuthGrants'?'confirm':'minor'"
            @click="mode='removeAllPublicSaveEditAuthGrants';removeAllPublicSaveEditAuthGrantsMsg = undefined">
            移除所有“允许所有人编辑”授权
        </button>
        <button :class="mode=='setUserAsAdmin'?'confirm':'minor'"
            @click="mode='setUserAsAdmin';setUserAsAdminResMsg = undefined">
            设置用户为管理员
        </button>
        <button :class="mode=='unbindEmail'?'confirm':'minor'"
            @click="mode='unbindEmail';unbindEmailResMsg = undefined">
            解绑邮箱
        </button>
        <button :class="mode=='getMaxSaveId'?'confirm':'minor'"
            @click="mode='getMaxSaveId';maxSaveIdResMsg = undefined">
            统计数据
        </button>
    </div>
    <div class="inputs"> 
        <template v-if="mode=='initAdmin'">
            <input v-model="initAdminUserName" placeholder="账号用户名">
            <input v-model="masterKey" placeholder="masterKey">
            <button v-if="!initAdminResMsg" @click="initAdmin" class="ok">初始化账号</button>
            <div v-else>{{ initAdminResMsg }}</div>
        </template>
        <template v-if="mode=='initUsersFromCsv'">
            <textarea v-model="initUsersCsv" placeholder="用户名,密码,UserType" rows="12" cols="60"></textarea>
            <input v-model="masterKey" placeholder="masterKey">
            <button v-if="!initUsersResMsg" @click="initUsersFromCsv" class="ok">批量初始化</button>
            <div v-else>{{ initUsersResMsg }}</div>
        </template>
        <template v-if="mode=='runBackupCleanup'">
            <input v-model="masterKey" placeholder="masterKey">
            <button v-if="!runBackupCleanupResMsg" @click="runBackupCleanup" class="ok">运行</button>
            <div v-else>{{ runBackupCleanupResMsg }}</div>
        </template>
        <template v-if="mode=='migrateDb'">
            <input v-model="masterKey" placeholder="masterKey">
            <button v-if="!migrateDbResMsg" @click="migrateDb" class="ok">更新</button>
            <div v-else>{{ migrateDbResMsg }}</div>
        </template>
        <template v-if="mode=='removeAllPublicSaveEditAuthGrants'">
            <input v-model="masterKey" placeholder="masterKey">
            <button v-if="!removeAllPublicSaveEditAuthGrantsMsg" @click="removeAllPublicSaveEditAuthGrants" class="ok">执行</button>
            <div v-else>{{ removeAllPublicSaveEditAuthGrantsMsg }}</div>
        </template>
        <template v-if="mode=='setUserAsAdmin'">
            <input v-model.number="setUserAsAdminUserId" placeholder="用户Id" type="number">
            <input v-model="masterKey" placeholder="masterKey">
            <button v-if="!setUserAsAdminResMsg" @click="setUserAsAdmin" class="ok">执行</button>
            <div v-else>{{ setUserAsAdminResMsg }}</div>
        </template>
        <template v-if="mode=='unbindEmail'">
            <input v-model="unbindEmailAddr" placeholder="邮箱">
            <input v-model="masterKey" placeholder="masterKey">
            <button v-if="!unbindEmailResMsg" @click="unbindEmail" class="ok">解绑</button>
            <div v-else>{{ unbindEmailResMsg }}</div>
        </template>
        <template v-if="mode=='getMaxSaveId'">
            <input v-model="masterKey" placeholder="masterKey">
            <button v-if="!maxSaveIdResMsg" @click="getMaxSaveId" class="ok">查询</button>
            <div v-else>{{ maxSaveIdResMsg }}</div>
        </template>
    </div>
</div>
</template>

<style lang="scss" scoped>
.modes{
    display: flex;
    align-items: center;
    justify-content: flex-start;
    margin-bottom: 10px;
    height: 50px;
    button{
        transition: 0s;
    }
}
.inputs{
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
}
</style>