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
import { PinyinConvertConfig } from 'aarc-core/models/config';
import { PinyinCaseType, PinyinVariantType, PinyinUStyle } from 'aarc-core/components/composables/pinyinConverter';
import { ref } from 'vue';

/**
 * 拼音转换设置表格（存档默认设置与各个预设共用）。
 * 直接就地改写 settings 的字段，不做 v-model —— 与 config.pinyinConvert 的写法一致。
 */
defineProps<{
    settings:PinyinConvertConfig
}>()

const rulesNoteExpanded = ref(false)

/** 分隔号缺省 true（未设置过字段的旧存档/预设），勾选态显示为开，改动时落显式布尔值 */
function setVowelApostrophe(e: Event, settings: PinyinConvertConfig){
    settings.vowelApostrophe = (e.target as HTMLInputElement).checked
}
</script>

<template>
<tbody>
    <tr>
        <td style="min-width: 50px;">大小写</td>
        <td>
            <select v-model="settings.caseType">
                <option :value="PinyinCaseType.Pascal">每字首字母大写</option>
                <option :value="PinyinCaseType.FirstUpper">整体首字母大写</option>
                <option :value="PinyinCaseType.WordsFirstUpper">每词首字母大写</option>
                <option :value="PinyinCaseType.AllUpper">全大写</option>
                <option :value="PinyinCaseType.AllLower">全小写</option>
            </select>
        </td>
    </tr>
    <tr>
        <td style="min-width: 50px;">方言</td>
        <td>
            <select v-model="settings.variantType">
                <option :value="PinyinVariantType.Mandarin">普通话</option>
                <option :value="PinyinVariantType.Cantonese">广东话</option>
            </select>
        </td>
    </tr>
    <tr>
        <td>字间<br/>空格</td>
        <td>
            <input v-model="settings.spaceBetweenChars" type="checkbox">
        </td>
    </tr>
    <tr>
        <td>中英<br/>空格</td>
        <td>
            <input v-model="settings.spaceBetweenMixed" type="checkbox">
        </td>
    </tr>
    <tr>
        <td>元音前<br/>分隔符</td>
        <td>
            <input type="checkbox" :checked="settings.vowelApostrophe ?? true" @change="setVowelApostrophe($event, settings)">
        </td>
    </tr>
    <tr>
        <td>绿</td>
        <td>
            <select v-model="settings.uStyle">
                <option :value="undefined">默认</option>
                <option :value="PinyinUStyle.U">lu</option>
                <option :value="PinyinUStyle.Umlaut">lü</option>
                <option :value="PinyinUStyle.V">lv</option>
            </select>
        </td>
    </tr>
    <tr>
        <td>略</td>
        <td>
            <select v-model="settings.ueStyle">
                <option :value="undefined">默认</option>
                <option :value="PinyinUStyle.U">lue</option>
                <option :value="PinyinUStyle.Umlaut">lüe</option>
                <option :value="PinyinUStyle.V">lve</option>
            </select>
        </td>
    </tr>
    <tr>
        <td>
            自定义<br/>规则
        </td>
        <td>
            <textarea v-model="settings.rules"></textarea>
        </td>
    </tr>
    <tr>
        <td colspan="2">
            <button class="lite" @click="rulesNoteExpanded = !rulesNoteExpanded">
                {{ rulesNoteExpanded ? '收起自定义规则说明': '展开自定义规则说明' }}
            </button>
            <div v-show="rulesNoteExpanded" class="smallNote">
                <p>根据个人需求添加更多翻译规则，例如:</p>
                <p class="example-p">大学:University、会展中心:Expo Center</p>
                <p class="example-p">南站:South Rwy Sta、城市名:城市英文名</p>
                <p>^表示开头处、$表示结尾处，例如:</p>
                <p class="example-p">^省:provincial、站$:Rwy Sta</p>
                <p>^$在右侧同样可以使用，例如:</p>
                <p class="example-p">北$:^North、东$:^East</p>
                <p class="example-p">李家村东→East LiJiaCun</p>
                <p>值首尾的下划线表示强制空格，“中英空格”关闭时仍生效:</p>
                <p class="example-p">公园:_Park、北$:^North_</p>
            </div>
        </td>
    </tr>
</tbody>
</template>

<style lang="scss" scoped>
textarea{
    width: 180px;
    height: 180px;
}
.smallNote{
    text-align: left;
}
.example-p{
    margin-left: 10px;
}
</style>
