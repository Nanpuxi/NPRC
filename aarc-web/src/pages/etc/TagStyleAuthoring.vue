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
import { computed, onMounted, ref } from 'vue'
import { staStyleAuthoringName } from './routes/routesNames'

interface DialogueTurn {
    role: 'user' | 'agent'
    text: string
}

interface AuthoringExample {
    title: string
    description: string
    dialogue: DialogueTurn[]
    /** 实际效果展示图（public 目录下的根绝对路径），显示在对话结尾处 */
    image?: string
}

const examples: AuthoringExample[] = [
    {
        title: '示例一：线路标签左侧竖杠',
        description: '以下是样式"风格-线路竖杠"（仅处理线路标签：主文本左侧画一道 8px 宽竖杠、颜色用线路色引用随淡化联动；主文本缺省回退线路名、副文本回退线路副名画在主文本正下方；非线路标签、带 icon、带角度、限宽换行的场景一律委托默认）的实际创作过程节选：',
        image: '/tagStyleShowcase/1-line-bar.png',
        dialogue: [
            {
                role: 'user',
                text: '请创建一个新的标签样式，仅接管线路标签（forLine 存在时；纯文本、带 icon、带角度、限宽换行等场景一律委托默认样式）：在主文本的左侧画一道竖杠，颜色跟随线路色。',
            },
            {
                role: 'agent',
                text: '已创作样式"风格-线路竖杠"：主文本左侧画 8px 宽竖杠，主/副文本沿用默认决议的颜色，lab 校验通过并出图。',
            },
            {
                role: 'user',
                text: '效果图上文字完全看不见，只有一根竖杠。修复。',
            },
            {
                role: 'agent',
                text: '排查发现主文本用了 lineText 决议色——那是"线路带"上的文字色（白字），竖杠样式没有底衬，白字直接融进背景。已改为：优先标签自身 textOp.color，其次线路指定的 tagTextColor，兜底取 palette 的 textTagFontColorHex 深色，重新出图确认文字清晰。',
            },
            {
                role: 'user',
                text: '竖杠的高度只有主文本那么高，有副文本时副文本露在竖杠外面。让竖杠盖住主文本和副文本整列。',
            },
            {
                role: 'agent',
                text: '竖杠高度从主文本行高扩展为主行高 + 间距 + 副文本行高的整列；无副文本时仍只覆盖主文本行高，重新校验出图。',
            },
            {
                role: 'user',
                text: '在编辑器里点这个标签时，选中框偏了：竖杠在框外面。',
            },
            {
                role: 'agent',
                text: '原因是 hitRect 之前只按文本宽度居中计算，漏掉了竖杠宽度与竖杠到文本的间隙；已改为覆盖"竖杠 + 间隙 + 主文本 + 副文本"整体，点选框选均正好框住。',
            },
            {
                role: 'user',
                text: '把线路淡化（调低存在感）之后，竖杠应该跟着变灰才对。',
            },
            {
                role: 'agent',
                text: '确认竖杠与副文本均使用 $colorRef line 颜色引用而非写死色值，淡化时随线路一起变灰；主文本因走 textOp/tagTextColor 自定义色不随淡化，属预期行为。画廊 forline-downplayed 格重新出图确认。',
            },
        ],
    },
    {
        title: '示例二：圆角胶囊标签',
        description: '以下是样式"风格-胶囊标签"（仅接管线路标签：胶囊底色跟随线路色、文字取 lineText 决议；纯文本标签等场景一律委托默认样式；支持声明 params 让使用者调整内边距、圆角、字重、副文本开关与间距，旧宿主回落默认值）的实际创作过程节选：',
        image: '/tagStyleShowcase/2-capsule.png',
        dialogue: [
            {
                role: 'user',
                text: '请创建一个新的标签样式，仅接管线路标签（纯文本标签等场景一律委托默认样式）：把标签文本画在一个圆角胶囊里，底色用线路色。',
            },
            {
                role: 'agent',
                text: '已创作样式"风格-胶囊标签"：roundRect 画全圆头胶囊，底色/文字色取 line 与 lineText 决议（随淡化联动），非线路标签一律委托默认样式，lab 校验通过并出图。',
            },
            {
                role: 'user',
                text: '文字贴着胶囊的内壁，左右两边加一点空隙。',
            },
            {
                role: 'agent',
                text: '用 OffscreenCanvas 的 measureText 实测文本宽度，胶囊在文本两侧各扩出固定内边距；长短文本均完整包裹且不贴边，重新出图。',
            },
            {
                role: 'user',
                text: '把圆角改成方角看看效果。……还是改回全圆头吧，另外我希望以后能自己在编辑器里调圆角程度。',
            },
            {
                role: 'agent',
                text: '已提取 roundFactor 参数（0~0.5，0.5=全圆头、0=方角），圆角半径 = 胶囊高度 × roundFactor；画廊页参数面板可实时拖动预览，默认 0.5 与之前效果一致。',
            },
            {
                role: 'user',
                text: '有副文本时，副文本和胶囊下缘贴得太近了。',
            },
            {
                role: 'agent',
                text: '新增 subGapFactor 参数控制主副间距（默认 0.15 倍主字号），顺带把副文本开关做成 showSub 参数——关闭后副文本不绘制。',
            },
            {
                role: 'user',
                text: '旧版本的宿主没有参数透传功能，这个样式在旧版里会不会直接报错？',
            },
            {
                role: 'agent',
                text: '不会。drawTag/meta 内对 params 逐项做 ?? 兜底，全部回落到声明的默认值；用默认参数渲染与参数化之前的版本逐像素一致。旧宿主画廊复验通过。',
            },
            {
                role: 'user',
                text: '选中框又没有框住全部内容——这次是没包含下面的副文本。',
            },
            {
                role: 'agent',
                text: 'hitRect 高度扩展到胶囊 + 间距 + 副文本行高的整体，宽度取胶囊与副文本的较大者；showSub 关闭时随副文本消失收缩回主胶囊，重新校验确认。',
            },
        ],
    },
]

const show = ref(false)
onMounted(() => window.setTimeout(() => { show.value = true }, 10))

// 标题下方的图片墙：直接从案例数组中收集已有的效果图，不引入冗余数据
const galleryImages = computed(() =>
    examples.filter(e => e.image).map(e => ({ src: e.image!, alt: `${e.title}的实际效果` }))
)

// 示例的对话部分默认折起，点击图片上方"展开对话"按钮切换（图片不受折叠影响）
const dialogueOpen = ref<boolean[]>(examples.map(() => false))
function toggleDialogue(idx: number) {
    dialogueOpen.value[idx] = !dialogueOpen.value[idx]
}
</script>

<template>
    <div v-show="show" class="derive-page">
        <header class="hero">
            <h1 class="hero-title">创作任意标签样式✨</h1>
            <p class="hero-desc">文字标签的自定义渲染样式</p>
        </header>

        <section class="section">
            <p>
                标签样式的创作与车站样式大同小异，请参考
                <RouterLink :to="{ name: staStyleAuthoringName }">车站样式创作</RouterLink>
                页面。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">标签特有的注意事项</h2>
            <p>
                以下几点是标签侧独有（或表现不同）的坑，下方的实战示例对话中都有对应演示：
            </p>
            <ul class="tips">
                <li>
                    <b>建议从"仅处理线路标签"开始</b>：标签的场景比车站更碎——纯文本标签、
                    带 icon、带旋转角度、限宽换行等。初版样式建议只处理线路标签
                    （forLine 存在时，也是最好出效果的场景），其余场景一律委托默认样式；
                    有余力再逐步扩展。下面两个示例样式都是这么做的。
                </li>
                <li>
                    <b>lineText 是"白字靠底块衬底"的颜色</b>：它只适合有线路色底块的风格
                    （如胶囊）；竖杠、描边这类无底衬的样式用它画正文会融进背景不可见，
                    正文应改用线路指定的标签文字色或调色板深色（见示例一的翻车与修复）。
                </li>
                <li>
                    <b>点选/框选的命中范围需要自证</b>：标签的选中框来自样式自己声明的
                    hitRect。画了胶囊/竖杠这类与默认差异大的形状后，若发现"点不中、
                    选中框偏了"，让 agent 修 hitRect（两个示例都实际踩过）。
                </li>
                <li>
                    <b>要随淡化变灰就用颜色引用</b>：直接写死颜色快照不会跟随线路
                    "调低存在感"变灰；只有 <code>$colorRef: 'line'</code> 引用的部分
                    才自动联动（见示例一的最后一轮对话）。
                </li>
                <li>
                    <b>主/副文本的缺省回退</b>：主文本缺省时回退线路名、副文本缺省时回退
                    线路副名（如"示例线 / Example Line"）；描述需求时说明副文本的位置、
                    颜色与缺省行为。
                </li>
            </ul>
        </section>

        <div class="example-gallery">
            <img
                v-for="(img, imgIdx) in galleryImages"
                :key="imgIdx"
                class="gallery-img"
                :src="img.src"
                :alt="img.alt"
            />
        </div>

        <section v-for="(example, exIdx) in examples" :key="exIdx" class="section">
            <h2 class="section-title">{{ example.title }}</h2>
            <p>{{ example.description }}</p>
            <button type="button" class="dialogue-toggle" :class="{ open: dialogueOpen[exIdx] }" @click="toggleDialogue(exIdx)">
                <span class="toggle-arrow">{{ dialogueOpen[exIdx] ? '▾' : '▸' }}</span>
                {{ dialogueOpen[exIdx] ? '收起创作对话' : `展开创作对话（共 ${example.dialogue.length} 条）` }}
            </button>
            <div v-show="dialogueOpen[exIdx]" class="dialogue">
                <div v-for="(turn, turnIdx) in example.dialogue" :key="turnIdx" class="turn" :class="turn.role">
                    <span class="turn-role">{{ turn.role === 'user' ? '用户' : 'Agent' }}</span>
                    <p class="turn-text">{{ turn.text }}</p>
                </div>
            </div>
            <img v-if="example.image" class="example-image" :src="example.image" :alt="`${example.title}的实际效果`" />
        </section>
    </div>
</template>

<style scoped lang="scss">
@use './styles/derive-intro-pages.scss';
@use './styles/style-authoring-pages.scss';

.section p {
    text-align: center;
}
</style>
