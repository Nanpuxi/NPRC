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
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import ConfigSection from './shared/ConfigSection.vue';
import { useEnvStore } from 'aarc-core/models/stores/envStore';
import { useConfigStore } from 'aarc-core/models/stores/configStore';
import { storeToRefs } from 'pinia';
import { useNameEditStore } from 'aarc-core/models/stores/nameEditStore';
import { onMounted, onUnmounted, ref } from 'vue';
import { useBrowserInfoStore } from 'aarc-core/app/globalStores/browserInfo';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import { inspectSave, sanitizeSave, SaveAnomaly } from 'aarc-core/models/save/saveSanitize';

const saveStore = useSaveStore()
const envStore = useEnvStore() //envStore.rerender() 默认会自动造成“阻止未保存离开”
const configStore = useConfigStore()
const { showPop } = useUniqueComponentsStore()
const { config } = storeToRefs(configStore)
const nameEditStore = useNameEditStore()

function removeDanglingPointLinks(){
    saveStore.removeDanglingPointLinks()
    envStore.rerender([], [])
}
function removeRepeatPt(){
    envStore.removeRepeatPtOnLines()
}
const browserInfoStore = useBrowserInfoStore()
const { browserInfo } = storeToRefs(browserInfoStore)
const visibilityChangedTimes = ref(0)
function visibilityChangedHandler(){
    if(document.visibilityState==='visible'){
        visibilityChangedTimes.value += 1
    }
}

const anomalies = ref<SaveAnomaly[]>([])
const anomaliesChecked = ref(false)
function checkAnomalies(){
    anomalies.value = inspectSave(saveStore.save)
    anomaliesChecked.value = true
}
const anomalyDisplayLimit = 8
function repairSave(){
    const found = inspectSave(saveStore.save)
    anomalies.value = found
    anomaliesChecked.value = true
    if(found.length === 0){
        showPop('无需执行', 'success')
        return
    }
    const preview = found.slice(0, anomalyDisplayLimit).map(a => a.path).join('\n')
    const more = found.length > anomalyDisplayLimit ? `\n……等 ${found.length} 处` : ''
    if(!window.confirm(
        `即将从存档中清除 ${found.length} 处异常字段/元素：\n${preview}${more}\n\n清除后需要保存存档才会生效。确定执行？`))
        return
    const removed = sanitizeSave(saveStore.save)
    // 运行中的 configStore 是存档 config 的"活副本"，其中残留的异常字段会在保存时
    // 经 writeConfigToSave 写回存档导致其"复活"，这里同步剔除
    configStore.purgeUnknownConfigKeys()
    envStore.rerender([], [])
    anomalies.value = inspectSave(saveStore.save)
    window.alert(`已清除 ${removed.length} 处异常字段/元素，请保存存档使其生效`)
}

onMounted(()=>{
    document.addEventListener('visibilitychange', visibilityChangedHandler)
    checkAnomalies()
})
onUnmounted(()=>{
    document.removeEventListener('visibilitychange', visibilityChangedHandler)
})
</script>

<template>
<ConfigSection :title="'杂项'">
<table class="fullWidth">
    <tbody>
    <tr>
        <td>
            暂停<br/>使用
            <!-- <button @click="removeNoLinePoints">执行</button> -->
        </td>
        <td>
            <b>清除无线路车站</b>
            <div class="explain">仅限无站名的车站</div>
        </td>
    </tr>
    <tr>
        <td>
            <button @click="removeDanglingPointLinks">执行</button>
        </td>
        <td>
            <b>清除残留车站连线</b>
        </td>
    </tr>
    <tr>
        <td>
            <button @click="removeRepeatPt">执行</button>
        </td>
        <td>
            <b>修复线路节点重复问题</b>
        </td>
    </tr>
    <tr>
        <td>
            <button @click="nameEditStore.optimizeAllNamePos()">执行</button>
        </td>
        <td>
            <b>重置所有站名位置</b>
        </td>
    </tr>
    <tr>
        <td>
            <button :class="{ off: anomaliesChecked && anomalies.length === 0 }" @click="repairSave">执行</button>
        </td>
        <td>
            <b>修复存档（清除异常字段）</b>
            <div class="explain">
                当存档混入数据结构之外的异常字段时（历史版本遗留、手动修改JSON、导入合并等都可能引入），
                会导致保存失败（典型报错：数组长度不为2）。此操作移除所有不在当前数据结构内的字段，
                并清除 pts 长度异常的残留车站连线；执行后需要保存存档才会生效。
                仅所有者的保存不受影响，因此建议仅存档所有者在必要时使用。
            </div>
            <div class="explain" v-if="anomaliesChecked">
                <template v-if="anomalies.length === 0">未发现异常字段</template>
                <template v-else>
                    发现 {{ anomalies.length }} 处异常：
                    <div v-for="(a, i) in anomalies.slice(0, anomalyDisplayLimit)" :key="i">
                        {{ a.path }}<span v-if="a.detail">（{{ a.detail }}）</span>
                    </div>
                    <div v-if="anomalies.length > anomalyDisplayLimit">……等 {{ anomalies.length }} 处</div>
                </template>
            </div>
        </td>
    </tr>
    <tr>
        <td>线路<br/>延长<br/>手柄<br/>长度</td>
        <td>
            正<input v-model="config.lineExtensionHandleLengthVert" style="width: 80px;"/><br/>
            斜<input v-model="config.lineExtensionHandleLengthInc" style="width: 80px;"/><br/>
            <div class="explain">
                可填固定值，例如 200 <br/>
                可填倍率，例如 *1.5<br/>
                斜着的填写例如^200，则识别为直角边为200的等腰直角三角形的斜边
            </div>
        </td>
    </tr>
    <tr v-if="browserInfo">
        <td colspan="2" class="browserInfo">
            <div>
                软件 {{ browserInfo.browser.name }}
                <span class="ver">{{ browserInfo.browser.version }}</span>
            </div>
            <div>
                引擎 {{ browserInfo.engine.name }}
                <span class="ver">{{ browserInfo.engine.version }}</span>
            </div>
            <div>
                平台 {{ browserInfo.platform.type }}
                <span class="ver">{{ browserInfo.platform.model }}</span>
            </div>
            <div>
                系统 {{ browserInfo.os.name }}
                <span class="ver">{{ browserInfo.os.version }}</span>
            </div>
            <div>
                <span class="ver">{{ browserInfoStore.ua }}</span>
                <br/>
                <span class="ver">是百度app：{{ browserInfoStore.isBaiduApp }}</span>
                <br/>
                <span class="ver">是QQ内置：{{ browserInfoStore.isQQBuiltIn }}</span>
            </div>
        </td>
    </tr>
    <tr>
        <td colspan="2">
            visibilityChanged：
            {{ visibilityChangedTimes }}
        </td>
    </tr>
    <tr>
        <td colspan="2">
            <button class="lite" @click="configStore.writeConfigToSave();console.log({...saveStore.save})">打印存档到控制台</button>
        </td>
    </tr>
</tbody></table>
</ConfigSection>
</template>

<style scoped lang="scss">
.browserInfo{
    text-align: left;
    &>div{
        margin: 10px 0px 10px 0px;
    }
    .ver{
        font-size: 14px;
        color: gray;
    }
}
</style>