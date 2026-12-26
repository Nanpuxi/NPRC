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
import { computed, onMounted, ref } from 'vue'

const giteeUrl = 'https://gitee.com/au114514/aarc.git'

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
        title: '示例一：换乘站用换乘图标覆盖（北京）',
        description: '以下是样式"风格-北京地铁官图"（单站 = 细黑圈，换乘站/换乘团 = 粗黑圈双弧形箭头）的实际创作过程节选，供参考对话节奏：',
        image: '/staStyleShowcase/1-beijing.png',
        dialogue: [
    {
        role: 'user',
        text: '请按图片编写一个车站样式。仅考虑单站和单点换乘站，不考虑车站团。然后告诉我如何查看效果。',
    },
    {
        role: 'agent',
        text: '已创作样式脚本并注册进 staStyleLab 工作区，跑通校验并生成效果图自证。你可以通过三种方式查看效果：①画廊页（访问 localhost:5173/#/StaStyleLab）看全场景网格与真实存档渲染；②lab 生成的画廊 PNG；③在编辑器中把脚本上传为资源并加入样式链。',
    },
    {
        role: 'user',
        text: '效果是错误的。实际上，我要的效果中的普通车站是一个较细的黑色圆圈，内部填充背景色；换乘站应该是一个较粗的黑色圆圈，内部有两段黑色的弧形，各 60 度，且弧形一侧的末端有个三角，共同组成两个弧形箭头。',
    },
    {
        role: 'agent',
        text: '已重写符号：普通站 = 细黑圈 + 背景色填充；换乘站 = 粗黑圈 + 两段 60° 弧形 + 末端三角箭头。用独立画布渲染多个比例变体对比后确定了弧半径、弧宽与三角尺寸，修复了一个分界方向的几何错误，重新校验并出图确认。',
    },
    {
        role: 'user',
        text: '换乘站：减小外圈粗细到 60%，减小箭头圆的直径和粗细到 80%，其他的维持不变。',
    },
    {
        role: 'agent',
        text: '已按当前尺寸折算修改系数（外圈 0.6 倍、弧圆直径与弧宽 0.8 倍），重新校验出图。',
    },
    {
        role: 'user',
        text: '箭头弧长加大到 120 度，箭头三角形加大到现在的 150%。',
    },
    {
        role: 'agent',
        text: '弧长 60°→120°，三角箭头长宽放大到 150%，重新校验出图。',
    },
    {
        role: 'user',
        text: '请把画这种换乘站的过程提取为一个函数，我希望后续能方便地整体等比例调整其大小，以及在其他地方使用。',
    },
    {
        role: 'agent',
        text: '已提取为 drawBeijingTransferMark(ctx, x, y, R, W)：内部尺寸全部由外圈半径 R 与线宽 W 推导，整体等比缩放只需同比例调整这两个参数，可在其他样式脚本中复用。',
    },
    {
        role: 'user',
        text: '我希望车站团也这样渲染。首先找到车站团的最小包围圆，然后根据这个包围圆的圆心和半径，为其渲染出同样的图标。',
    },
    {
        role: 'agent',
        text: '已新增最小包围圆求解（点对直径圆 + 三点外接圆取最小），换乘团在其圆心/半径处用同一函数绘制同款图标；默认轮廓层显式画空以免回落默认外观，重新校验出图。',
    },
    {
        role: 'user',
        text: '我能看到车站团内，车站本身的渲染，溢出到车站团圆圈外面来了。让车站团内的车站不要进行自身的渲染即可解决该问题。',
    },
    {
        role: 'agent',
        text: '已将团内点的绘制改为显式不画（原先为委托默认渲染），成员站不再有点级渲染，统一由团的图标呈现，重新校验确认溢出消失。',
    },
        ],
    },
    {
        title: '示例二：站名画在换乘站内（成都）',
        description: '以下是样式"风格-枢纽站名居中框"（多线车站/换乘团的站名改为黑框白底、居中粗体并关闭内置站名渲染；车站连线改为黑色、粗线减半）的实际创作过程节选：',
        image: '/staStyleShowcase/2-name-inside-junction.png',
        dialogue: [
    {
        role: 'user',
        text: '请制作一个新样式：对于线路数量>1的车站，或是车站团，找到其包围矩形及中心，在中心处渲染它的主站名（文本左右上下都居中，粗体；车站团内多个有名字的情况，使用字典排序的第一个）。然后测量文本宽度和高度，如果大于包围矩形，则将矩形均匀地向各方向撑开。矩形使用黑色线条，内部使用背景色填充，内边缘与文本保持 1/3 字体大小的空隙，圆角为 1/2 字体大小。被接管的车站都不以内置行为渲染站名。',
    },
    {
        role: 'agent',
        text: '已创作样式"风格-枢纽站名居中框"：多线车站与车站团的包围矩形中心渲染粗体主站名，外罩黑描边、背景色填充的圆角框（间隙 1/3 字号、圆角 1/2 字号，文本超出时均匀撑开），并经 meta.noStaName 关闭内置站名；其余单元委托默认样式。已在 lab 工作区注册并用真实存档整帧渲染出图自证。',
    },
    {
        role: 'user',
        text: '修改新样式：对于无站名的情况，填充硬编码的"换乘站"三个字。',
    },
    {
        role: 'agent',
        text: '已加无名兜底：被接管的多线车站或车站团内没有任何站名时，填充"换乘站"照常画框；并在预览存档中补充无名多线站、无名车站团两个场景，整帧渲染确认效果。',
    },
    {
        role: 'user',
        text: '请继续编辑这个样式，添加"车站连线"的支持，行为与内置样式保持一致，但灰色部分改为黑色，粗线类型的粗细减小一半。在实战存档内添加一根类型为粗线的车站连线，便于查看效果。',
    },
    {
        role: 'agent',
        text: '已为样式添加 drawLink：复刻内置默认连线行为（端点收缩、自动虚线等几何一致），灰色部分改硬编码黑色、粗线类型整体粗细减半；实战存档新增东门—绿园粗线连线，画廊连线样例与实战渲染均已出图确认。',
    },
    {
        role: 'user',
        text: '东门和绿园（不是多线站，但由于粗线的连接而成为了车站团成员）同时渲染了自己的站名和内置站名。请让这种车站也不要渲染内置站名。',
    },
    {
        role: 'agent',
        text: '点链接端点会被渲染成团（伪集群/链接团），输入信息中的 inLinkCluster 标记可以识别这类点；已把它与 inCluster 一并纳入站名接管与 noStaName 抑制判定，这类车站不再双重渲染站名。',
    },
        ],
    },
    {
        title: '示例三：朝向站名方向的凸起（上海）',
        description: '以下是样式"风格-站名方向短线tick"，上海地铁官图风格，地铁通版的改成用背景色画即可。（单线车站 = 从站点中心指向站名侧的一根短线，垂直于线路、与线路同宽、长度为 1.5 倍线宽；无站名位置时固定到线路某一侧）的实际创作过程节选，包含创作前对输入数据的确认：',
        image: '/staStyleShowcase/3-name-dir-tick.png',
        dialogue: [
    {
        role: 'user',
        text: '当前传入沙盒的信息中，对于绘制一个站点的情况，是否提供了"线路方向"？',
    },
    {
        role: 'agent',
        text: '提供了，而且有两层：relatedLines[].tangent 是几何切线方向（prev/next 单位向量，prev=点序列索引更小的一侧、next=索引更大的一侧）；relatedLines[].runningDir 是线路上声明的运行方向（forward=沿索引增大）。另外还有派生字段 nameNormal（站名所在一侧、垂直于线路的单位向量）。',
    },
    {
        role: 'user',
        text: '当站名位置不存在时，站名坐标（以及那个垂直方向）会如何提供？',
    },
    {
        role: 'agent',
        text: '都不会提供——nameP 与 nameNormal 会一起缺省，没有兜底值（nameNormal 是 nameP 的派生物，nameP 不在它必然不在）。样式需要自行决定摆放，可用输入是 pos、relatedLines[].tangent 与 info.size。',
    },
    {
        role: 'user',
        text: '请创建一个车站样式，仅处理"单线车站"的情况，绘制一个向站名方向（垂直于线路）的短线条，宽度与线路宽度一致，长度为1.5倍线路宽度（从站点中心处开始计算）。对于无车站坐标的情况，取线路方向的右侧（面向下一站，右转90度）。',
    },
    {
        role: 'agent',
        text: '已创作样式"风格-站名方向短线tick"：单线车站画一根指向站名侧的方头短线（线宽=线路实际线宽、长度=1.5倍线宽、从站点中心起、线路色引用随淡化联动）。方向优先级：nameNormal → nameP 归一化 → 无站名坐标时取 tangent.next（面向下一站）右转90°；恰好一条相关线路且为车站才处理，多线/无线路/非车站委托默认，换乘团统一交给默认渲染（团成员不点级绘制），lab 校验与实战存档渲染均通过。',
    },
    {
        role: 'user',
        text: '请把短线改为方头的',
    },
    {
        role: 'agent',
        text: '已显式设置 lineCap=\'butt\'：短线两端平齐，长度精确等于 1.5 倍线宽，不再像圆帽那样两端各外扩半个线宽。',
    },
    {
        role: 'user',
        text: '请把"右转90度"改为"左转90度"。',
    },
    {
        role: 'agent',
        text: '已将无站名坐标时的方向向量由 [-dy,dx] 改为 [dy,-dx]（屏幕坐标 y 向下）：短线固定到面向下一站的左侧，重新校验出图确认。',
    },
        ],
    },
    {
        title: '示例四：线路编号胶囊',
        description: '以下是样式"风格-线路编号胶囊"（单线站 = 横向胶囊，左半格线路简称、右半格车站编号；多线站/换乘团 = 按线路短名字典序纵向堆叠的同款胶囊）的实际创作过程节选：',
        image: '/staStyleShowcase/4-capsule.png',
        dialogue: [
    {
        role: 'user',
        text: '请创建一个新的车站样式，暂时只处理单线站。要求：绘制一个横向的胶囊形状的东西，外部勾线使用线路色（勾线使用 2px 粗细），内部填充用背景色，文本用主站名色。胶囊正中部有一道竖向分割线，左侧部分的正中写线路短名，右侧正中写属于该线的车站编号。',
    },
    {
        role: 'agent',
        text: '已创作样式"风格-线路编号胶囊"：单线车站画横向全圆角胶囊——背景色填充（兼挖空盖住线路）、线路色 2px 勾线（颜色引用随淡化联动）、正中竖向分割线，左半格写线路简称、右半格写该线车站编号，文本用主站名色；非车站/无线路/数据缺失的单元委托默认样式。已在 lab 工作区注册，校验全绿并用画廊头像图自证。',
    },
    {
        role: 'user',
        text: '请把胶囊尺寸扩大到 180%，字体大小 200%，线条粗细不变。',
    },
    {
        role: 'agent',
        text: '胶囊高度基准乘 1.8（宽度随高等比），字号调整为相对初版恰好 200%，勾线仍为固定 2px；重新校验出图，文字清晰、线条粗细不变。',
    },
    {
        role: 'user',
        text: '请这样处理多线站和车站团：不进行单个站点的胶囊绘制，而是纵向堆叠胶囊，中间不留空隙。从上到下的顺序为线路短名字典排序。',
    },
    {
        role: 'agent',
        text: '多线车站与换乘团（含点链接生成的伪集群）统一改为纵向堆叠胶囊：各线路胶囊竖直紧邻、整体居中，从上到下按线路短名字典排序（短名缺失视为空串排最前）；支线与主线同族只画一枚；团成员与链接端点的点级绘制显式关闭以防双重绘制，团级统一画在 core 槽。重新校验出图，头像图中多线站呈"A 上 C 下"等字典序堆叠。',
    },
    {
        role: 'user',
        text: '目前上下两个胶囊之间的线条重叠了，请在"不留空隙"的同时，避免这种情况发生（让线条正好紧靠着）。',
    },
    {
        role: 'agent',
        text: '原因是 2px 勾线沿胶囊边缘居中绘制、向外溢出 1px，盒模型紧邻时上下两条勾线重合。已将堆叠盒间距设为 2px（等于勾线宽），两侧各留 1px 线宽，两条勾线外缘正好相贴；重新校验并放大出图确认缝隙干净、线条相贴不重合。',
    },
        ],
    },
]

const show = ref(false)
onMounted(()=>window.setTimeout(()=>{show.value = true}, 10))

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
            <h1 class="hero-title">创作任意车站样式✨</h1>
            <p class="hero-desc">
                借助 coding agent（AI 编程助手），直接描述你想要的车站外观<br/>几分钟内即可产出可在编辑器中使用的自定义车站样式。
            </p>
        </header>

        <div class="example-gallery">
            <img
                v-for="(img, imgIdx) in galleryImages"
                :key="imgIdx"
                class="gallery-img"
                :src="img.src"
                :alt="img.alt"
            />
        </div>

        <section class="section">
            <h2 class="section-title">车站样式能做到什么？</h2>
            <p>
                车站样式是一段运行在<b>沙盒</b>中的脚本：样式逻辑基于纯计算（几何、三角函数、排序、包围圆……），
                配合一套画布绘制指令（路径、圆弧、填充、描边、文字）输出画面。  
            </p>
            <p>
                由于可以执行任意计算，<b>理论上任何效果都可以实现</b>——
                形状、配色、层级、按线路数据变化的自适应符号、按站名文本长度自适应的框，都只靠描述即可尝试。
                例如换乘站中间的环状换乘符号（多个弧形箭头拼成）、单线站朝向站名方向的凹坑等。
            </p>
            <p>
                你可以复刻现实中已有的某种样式，也可以自己设计全新的样式。
                样式可以自己使用，也可以分享给其他人使用。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">为什么这么麻烦？</h2>
            <p>
                创作车站样式的最佳工作方式，是让 agent 直接在本项目的<b>源代码目录</b>中工作。
                这样可以最顺畅地支持创作的核心循环：
            </p>
            <ol class="steps">
                <li>agent 在本地编写/修改样式代码；</li>
                <li>项目检测到代码更改，自动重新渲染出图；</li>
                <li>你（或 agent 自己）查看渲染效果；</li>
                <li>agent 根据图片效果，或者你的调整指令，继续修改代码，如此往复，直到满意。</li>
            </ol>
            <p>
                如果脱离了源码环境（例如只在网页编辑器里贴脚本），"改代码 → 看图"的每一步都要手动搬运，
                agent 也无法自动校验和自证效果，创作体验和效率都会低很多。
            </p>
            <p>
                另外，agent 在源码目录中能完整看到所有文档和代码实现，如果遇到问题，它能快速自行研究解决，无需外部帮助。
            </p>
            <p>
                如果你希望通过 <b>QQ 机器人</b>之类的远程方式进行车站创作，理论上是可以的——
                只要确保你的 agent 拥有<b>自己的工作空间</b>（能保存项目源码和样式文件、运行校验）
                和<b>发送图片</b>的能力（把渲染效果图发给你看）即可。
                部分手机 APP（例如 Kimi）也支持具有云端工作空间的对话，如果感兴趣请自行尝试。
            </p>
            <p>
                如果想使用其他样式但没有创作条件，请在资源广场搜索并收藏他人的车站样式。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">准备工作</h2>
            <ol class="steps">
                <li>
                    准备一台硬盘空间充足、能联网的电脑（Windows/MacOS/Linux）
                </li>
                <li>
                    确保有多模态的本地 agent 可用（能在你的电脑上编辑文件、运行命令）。如果没有安装过，考虑尝试<a href="https://qoder.cn" target="_blank">QoderCN（可免费使用）</a>、<a href="https://www.deepseek.com/harness" target="_blank">DeepSeek Harness</a>、<a href="https://www.kimi.com/code" target="_blank">Kimi Code（需付费）</a>
                </li>
                <li>
                    运行本项目需要 <b>Node.js 24</b>：请访问
                    <a href="https://nodejs.org/zh-cn/download" target="_blank" rel="noopener">nodejs.org/zh-cn/download</a>，
                    在页面上选择<b>下载安装程序</b>，版本选择 <b>24.x.x</b>（Windows 用户会得到一个 .msi 文件），
                    下载后双击、一路"下一步"即可完成安装。页面上同时也提供 choco 等命令行安装方式，
                    那是为习惯命令行的用户准备的——如果你不太熟悉这些，完全不用理会，下安装包就能搞定。
                </li>
                <li>
                    安装 <b>Git</b>（版本管理工具，下一步获取/更新本项目源码时要用到）：请访问
                    <a href="https://git-scm.com/install/windows" target="_blank" rel="noopener">git-scm.com/install/windows</a>，
                    点击页面上的<b>"Click here to download the latest (...) x64 version of Git for Windows"</b>，
                    下载后双击安装包、一路"下一步"即可完成安装。
                </li>
                <li>
                    如果你<b>已获取过</b>本项目源码：在项目根目录打开 coding agent，让它 git pull 更新到最新版本。
                </li>
                <li>
                    如果你<b>未获取过</b>本项目源码：在一个合适的目录打开 coding agent，并把以下链接发给它，让它获取本项目源码：
                    <a :href="giteeUrl" target="_blank" rel="noopener">{{ giteeUrl }}</a>
                </li>
                <li>
                    告诉 agent："请按我的描述创作一个车站样式。"
                    agent 会：阅读项目内的创作指南，在工作区中编写、校验并自证渲染效果，然后告诉你如何查看效果，你只需要看图并向 agent 反馈问题。
                </li>
            </ol>
        </section>

        <section class="section">
            <h2 class="section-title">如何描述你想要的车站样式</h2>
            <ul class="tips">
                <li>
                    有参考图就贴图，没有图时用文字描述形状、颜色与比例
                    （例如“较细的黑色圆圈，内部填充背景色”）。
                </li>
                <li>
                    按<b>单元类型</b>分别说明：普通车站、换乘站（单点多线）、换乘团、点链接，各自长什么样。
                </li>
                <li>
                    调整大小用<b>百分比</b>表述（例如"外圈粗细减小到 60%"、"三角加大到 150%"），
                    agent 会按当前尺寸折算。
                </li>
                <li>
                    <b>循序渐进</b>：可以先从“仅单线站”开始，再扩展到换乘站和车站团的情况。
                </li>
                <li>
                    <b>量力而行</b>：如果某些场景样式不想处理（例如过大/病态的换乘团、单向车站、车站编号、点连接等），
                    可以选择不支持（会自动使用内置样式），并<b>告知 agent 在样式的"描述"中写明"本样式无法支持 xxx"，
                    提醒该样式的使用者。</b>
                </li>
                <li>
                    连接车站和较远的站名的线条称为“站名引导线”，对于较大的枢纽站，可要求 agent 不绘制这根引导线（仅在实际使用中能检查效果）
                </li>
            </ul>
            <p>
                下方是几个实战案例，均在几分钟内快速完成，后续可进一步细化，使其更美观，或者适配更多使用场景。
            </p>
            <p>
                实战案例的创作使用的是 Kimi K2.7 Coding 模型。
            </p>
        </section>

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

        <section class="section">
            <h2 class="section-title">用真实存档进行渲染测试</h2>
            <p>
                可以用自己的<b>真实存档</b>做渲染测试：
            </p>
            <ol class="steps">
                <li>
                    把一个小存档放到项目根的 <code>staStyleLab/preview.save.json</code>
                    （勿过大，仅用于关注局部效果）。
                </li>
                <li>
                    让 agent 编辑代码后查看实战效果图；
                    或者你自己启动画廊页，切换到<b>实战存档</b>模式目检。
                </li>
                <li>
                    反馈问题即可（例如"团内车站的渲染溢出到团圆圈外了"），agent 修改后重跑验证。
                </li>
            </ol>
        </section>

        <section class="section">
            <h2 class="section-title">发现样式问题后如何修复完善</h2>
            <p>
                如果在实际使用中发现样式在某些情况下渲染不对，可以做一个<b>最小还原</b>，
                然后进入前面所说的"编辑 → 渲染 → 检查"循环：
            </p>
            <ol class="steps">
                <li>
                    在编辑器中<b>创建一个新存档</b>，用最简单的方式还原会让样式出问题的情况——
                    只保留触发问题所需的车站、线路和连线，越小越好（小存档渲染快，
                    问题在效果图中也一眼可见）。
                </li>
                <li>
                    <b>导出该存档的工程文件</b>（保存为 .save.json）。
                </li>
                <li>
                    把它放到项目根的 <code>staStyleLab/preview.save.json</code>，
                    即上一节所说的"实战存档"位置。
                </li>
                <li>
                    告诉 agent 问题的现象，让它开始"修改样式 → 重新渲染出图 → 查看效果"的循环，
                    直到修复为止。
                </li>
            </ol>
            <p>
                当你修复完成后，重新上传同名的车站样式（见“完成创作”章节），使用你样式的用户如果开启了数据源的“自动更新”和“覆盖同名”，就会在下次打开样式时立即收到更新，看到新的效果。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">编辑器里的半透明站名是怎么回事</h2>
            <p>
                某些样式会接管车站的站名渲染（例如把站名画进自定义的框里），并要求宿主
                <b>不再渲染内置站名</b>。这时你在编辑器中仍会看到一个<b>半透明的站名</b>——
                这不是显示错误，而是刻意设计：站名数据仍然属于这座车站，需要能被看到、
                选中并拖动调整位置。它仅在编辑器中以 40% 的不透明度显示，
                <b>导出的图片中不会出现</b>。选中这类车站时，右侧面板顶部也会有相应提示。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">QoderCN 怎么免费使用？</h2>
            <p>
                截至本页面创建时，QoderCN 内存在额度消耗速度为 0.00x 的模型（无需额度即可使用），请选择它们以免费使用。
            </p>
            <p>
                命令行版中使用 /model 命令来切换模型，UI 版本中使用下拉框切换模型。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">关于颜色的取舍</h2>
            <p>
                样式里用到的颜色有两种取法，直接影响使用者的体验：
            </p>
            <ul class="tips">
                <li>
                    <b>使用 palette（环境色板）色</b>：样式从编辑器设置界面已有的颜色配置中取色
                    （例如背景色、车站填充色、换乘描边色、线路色）。
                    使用者在设置界面调整这些颜色时，你的样式会<b>自动跟随变化</b>，
                    与其他内置样式的观感保持一致。
                </li>
                <li>
                    <b>硬编码（写死）颜色</b>：直接在脚本里写固定色值（例如固定黑色 <code>#222</code>）。
                    这样的颜色在任何用户的编辑器里都长一个样，使用者<b>无法调整</b>——
                    如果它是你样式标志性的部分（例如某种符号的专属配色），这反而是优点；
                    但如果它只是"顺手用了某个颜色"，写死会让使用者的个性化设置对你失效。
                </li>
            </ul>
            <p>
                请根据自己的需要选择如何向 agent 描述：可以说"用背景色填充、用线路色描边"（palette），
                也可以说"符号固定用黑色，不跟随设置"（硬编码）。
                不确定该用哪种时，直接向 agent 询问具体细节即可。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">安全性</h2>
            <p>
                车站样式是一段在浏览器里运行的脚本，"运行任意代码"听起来有风险，
                但该机制在设计上把脚本的能力限制得很小，因此<b>相对安全</b>：
            </p>
            <ul class="tips">
                <li>
                    <b>浏览器级隔离</b>：脚本运行在独立的沙箱容器（iframe）中，
                    与编辑器页面相互隔离，拿不到页面里的 DOM、其他 js 对象和你的账号信息。
                </li>
                <li>
                    <b>摸不到真画布</b>：脚本拿到的"画布"是一个录制器——
                    脚本调用的每个绘制指令只是被<b>记录下来</b>，由宿主校验后再回放
                    到真实画布上。脚本无法直接改写编辑器画面，更无法借此触碰画面以外的东西。
                </li>
                <li>
                    <b>能获取的只有画面数据</b>：脚本只能读到宿主为渲染而传入的车站几何、
                    线路与配色等画面数据——这正是它绘制所需的一切，除此之外它既不知道、
                    也无法主动索取你的其他信息。
                </li>
                <li>
                    <b>输出经宿主校验</b>：录制结果回到宿主时会经过校验器检查
                    （指令名白名单、数值必须有限、指令条数上限等），非法输出会被拒绝，
                    一个坏样式污染不了画布。
                </li>
                <li>
                    <b>超时与强杀</b>：脚本的每次调用都有超时限制，死循环或卡死会被强制终止。
                </li>
                <li>
                    <b>错误只降级、不破坏</b>：脚本出错、超时或输出非法时，只有该样式回退为
                    内置默认样式并在侧边栏给出提示，编辑器本身和其他样式不受影响。
                </li>
            </ul>
        </section>

        <section class="section">
            <h2 class="section-title">遇到问题找谁</h2>
            <p>
                未成功搭建环境：请向任意 ai app 提问，例如“node是什么东西？”、“有哪些coding agent推荐？”
            </p>
            <p>
                已成功搭建环境：请直接向你的 agent 询问，它会自动查找并阅读源代码目录中的相关文件，并回答你的疑问。
            </p>
            <p>
                这是个较为庞大复杂的更新，遇到问题敬请谅解。如果确定遇到 aarc 本身的行为异常（与文档不符），或需要扩充 API，请 QQ 私聊：<b>1783826971（Au）</b>。
                或者：如果你知道 PR 是什么，可考虑直接修改 aarc 本身的源码，在行为尽量不变的情况下修复问题，然后提 PR，成为 aarc 项目代码贡献者。
            </p>
            <p>
                agent 会自动在开始创作前 git pull 一次，确保你的创作环境已经获取任何问题修复或者api/文档更新。
            </p>
            <p>
                少数情况下，vite 开发服务器会出现网络挂起问题（导致渲染超时），这往往是杀毒软件扫描或者浏览器三方注入模块导致的，添加扫描排除目录或临时更换浏览器即可解决。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">完成创作</h2>
            <p>
                创作完成后，向 agent 询问“样式文件在哪？”，去那个位置 ctrl+A ctrl+C 复制其内部所有文本，然后可在编辑器的"车站样式"配置中把样式上传为资源（仅正式用户可以上传资源）。
                为资源设置“允许所有人”即可向他人分享，他人收藏了资源后就能在自己的存档中使用你的车站样式。
                资源也可以自己私下使用（默认）。
            </p>
            <p>
                如果你对版权很在意，可以让 agent 往样式中写入版权所有者和许可证（例如 MIT、CC BY 等）。
            </p>
            <p>
                完成后可以在 aarc 交流群（QQ 962984700）中分享，也可以发到 QQ 频道“AARC绘图器”。
            </p>
            <p>
                如果不再需要创作车站样式，请删除 aarc 源码目录，然后在命令行运行 pnpm store prune 以释放硬盘空间，最后卸载 node 和 git。
            </p>
        </section>

        <footer class="footer">
        </footer>
    </div>
</template>

<style scoped lang="scss">
@use './styles/derive-intro-pages.scss';
@use './styles/style-authoring-pages.scss';

.section p {
    text-align: left;
}
</style>
