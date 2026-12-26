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
import { ref } from 'vue';
import { useStaClusterStore } from 'aarc-core/models/stores/saveDerived/staClusterStore';
import { useSaveStore } from 'aarc-core/models/stores/saveStore';
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import ConfigSection from '../configs/shared/ConfigSection.vue';
import { LineType, ControlPointSta } from 'aarc-core/models/save';
import { removeConsecutiveSameItem } from "aarc-core/utils/lang/removeConsecutiveSameItem";
import copy from 'copy-to-clipboard';
import { useImageExport } from './composables/useImageExport';

const saveStore = useSaveStore()
const staClusterStore = useStaClusterStore()
const { showPop } = useUniqueComponentsStore()
const { triggerDownload, getExportFileName } = useImageExport()

const wikiMode = ref(false)
const staNameSplitChar = ref('')
const autoLineSuffix = ref(true)
const autoLineSuffixHaoxian = ref(false)
const removeZeroOnFirstChar = ref(true)
const exportColorInfo = ref(true)

function parseLineName(lname: string) {
    if (removeZeroOnFirstChar.value) {
        lname = lname.replace(/^0+/, '')
    }
    if (autoLineSuffix.value) {
        if (/^\d+$/.test(lname)) {
            //1号线
            lname += '号线'
        }
        if (/^[a-zA-Z]+$/.test(lname)) {
            //A线
            lname += '线';
        }
        // 检查是否是字母和数字的组合（至少包含一个字母）
        if (/^(?=.*[a-zA-Z])[a-zA-Z0-9]+$/.test(lname)) {
            if (autoLineSuffixHaoxian.value) {
                //S1号线
                lname += '号线'
            }
            else {
                //S1线
                lname += '线';
            }
        }
    }
    return lname
}

function buildLineListTxt(): string {
    let txt = '|线路|颜色|起点|终点|\n'
    saveStore.save?.lines.filter(l => l.type == LineType.common && !l.isFake).forEach(l => {
        let lname = parseLineName(l.name)
        txt += `|${lname}|`
        if(wikiMode.value)
            txt += `/-c-/`
        txt += `${l.color}|`
        let firstStaName = staClusterStore.getStaName(l.pts[0]).name
        let lastStaName = staClusterStore.getStaName(l.pts[l.pts.length - 1]).name
        if (firstStaName != lastStaName)
            txt += `${firstStaName}|${lastStaName}|`
        else {
            txt += `环行||`
        }
        txt += '\n'
    })
    return txt
}
function buildStaNameListTxt(): string {
    let txt = ''
    saveStore.save?.lines.filter(l => l.type == LineType.common && !l.isFake).forEach(l => {
        let lname = parseLineName(l.name)
        if (wikiMode.value) {
            if (exportColorInfo.value) {
                txt += `# ${lname} ${l.color}#\n`
            }
            else {
                txt += `# ${lname}\n`
            }
        }
        else {
            if (exportColorInfo.value) {
                txt += `${lname} ${l.color}\n`
            }
            else {
                txt += `${lname}\n`
            }
        }

        let stationNameList: string[] = []
        l.pts.forEach(p => {
            const pt = saveStore.getPtById(p)
            if (pt && pt.sta === ControlPointSta.sta) {
                stationNameList.push(staClusterStore.getStaName(p).name)
            }
        })
        stationNameList = removeConsecutiveSameItem(stationNameList)
        if (stationNameList.length > 1) {
            let splitChar = staNameSplitChar.value
            if (!splitChar) {
                splitChar = ' '
            }
            txt += stationNameList.join(splitChar) + '\n'
        }
    })
    return txt
}
async function copyLineListTxt() {
    copyText(buildLineListTxt())
}
async function copyStaNameListTxt() {
    copyText(buildStaNameListTxt())
}
async function downloadStaNameListTxt() {
    const txt = buildStaNameListTxt()
    const fileName = await getExportFileName('txt', 'stations')
    if (fileName) {
        triggerDownload(new Blob([txt], { type: 'text/plain' }), fileName)
    }
}
async function downloadLineListTxt() {
    const txt = buildLineListTxt()
    const fileName = await getExportFileName('txt', 'lines')
    if (fileName) {
        triggerDownload(new Blob([txt], { type: 'text/plain' }), fileName)
    }
}
async function copyText(txt: string) {
    const success = await copy(txt);
    if (success) {
        showPop(`复制成功，共${txt.length}字`, 'success');
    } else {
        showPop('复制失败，请改用正规浏览器', 'failed');
    }
}
</script>

<template>
    <ConfigSection :title="'导出作品信息'">
        <table class="fullWidth">
            <tbody>
                <tr>
                    <td>
                        用于ficCloud系统
                        <div class="smallNote">
                            http://wiki.jowei19.com
                        </div>
                    </td>
                    <td>
                        <input v-model="wikiMode" type="checkbox">
                    </td>
                </tr>
                <tr>
                    <td>
                        站名分隔符
                        <div class="smallNote">
                            默认为空格（可用\n换行）
                        </div>
                    </td>
                    <td>
                        <input v-model="staNameSplitChar" style="width: 3em;">
                    </td>
                </tr>
                <tr>
                    <td>
                        导出颜色信息
                    </td>
                    <td>
                        <input v-model="exportColorInfo" type="checkbox">
                    </td>
                </tr>
                <tr>
                    <td>
                        线路号移除首位“0”
                        <div class="smallNote">
                            02→2
                        </div>
                    </td>
                    <td>
                        <input v-model="removeZeroOnFirstChar" type="checkbox">
                    </td>
                </tr>
                <tr>
                    <td>
                        自动补全后缀
                        <div class="smallNote">
                            为数字/字母线路补全后缀<br/>
                            1→1号线，A→A线，S1→S1线
                        </div>
                    </td>
                    <td>
                        <input v-model="autoLineSuffix" type="checkbox">
                    </td>
                </tr>
                <tr :class={disabled:!autoLineSuffix}>
                    <td>
                        始终补全“号线”
                        <div class="smallNote">
                            S1→S1号线
                        </div>
                    </td>
                    <td>
                        <input v-model="autoLineSuffixHaoxian" type="checkbox" :disabled="!autoLineSuffix">
                    </td>
                </tr>
            </tbody>
        </table>
        <button @click="copyStaNameListTxt" class="minor">复制站名列表</button>
        <button @click="copyLineListTxt" class="minor">复制线路列表</button>
        <button @click="downloadStaNameListTxt" class="minor">下载站名列表</button>
        <button @click="downloadLineListTxt" class="minor">下载线路列表</button>
        <div class="smallNote" style="text-align: center;">下载文件的命名方式跟随图片导出设置</div>
    </ConfigSection>
</template>

<style scoped lang="scss">
button {
    display: block;
    margin: 10px auto;
}
.disabled, .disabled *{
    color: #aaa
}
</style>