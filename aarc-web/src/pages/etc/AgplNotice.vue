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
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

const showBody = ref(false)
const showForDev = ref(false)
const router = useRouter()

function backToHome(){
    router.push('/')
}

const show = ref(false)
onMounted(()=>window.setTimeout(()=>{show.value = true}, 10))
</script>

<template>
    <div v-show="show" class="derive-page agpl-notice">
        <header class="hero">
            <h1 class="hero-title">你的心血应该永久有效</h1>
            <p class="hero-desc">
                <strong>软件自由</strong>比你想象的更重要
            </p>
        </header>

        <section class="section" v-if="!showBody">
            <p class="article-text" style="text-align: center;">
                你希望自己创作的存档永久有效，不会某天变得无法正常编辑？
            </p>
            <div class="selections">
                <button @click="backToHome" class="off">不关心</button>
                <button @click="showBody=true">是的没错</button>
            </div>
        </section>

        <template v-if="showBody">

        <section class="section">
            <p class="article-text">
                当你看到一款软件时，第一反应可能是“它免费吗”。这种关心固然合理，但未能关注到真正的重点。
                就像货币的价值往往依赖政府和公共制度的稳定性，你用某软件创作的作品，其长期价值，也依赖该软件是否是<strong>自由软件</strong>。此处的“自由”和“免费”是两个无关的概念，<strong>也不涉及任何政治话题（与“言论自由”/“新自由主义”等名词毫无关联）</strong>，接下来我会充分解释它是什么，以及为什么重要。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">一个具体的例子：.ai 文件</h2>
            <p class="article-text">
                假设你是一名设计师，过去十年里用 Adobe Illustrator 做了大量作品：品牌标识、海报、插画、产品包装。这些作品都保存在 <code class="inline-code">.ai</code> 文件里。
            </p>
            <p class="article-text">
                表面上，这些文件属于你。它们在你的硬盘里，在你的备份盘里，也在你的云盘中。但问题在于：<strong>你能否在未来继续打开、编辑、导出这些文件，<b>并不完全由你决定。</b></strong>
            </p>
            <p class="article-text">
                .ai 是 Adobe Illustrator 的专有文件格式。要完整保留图层、效果、文字、画板和编辑能力，最可靠的方式仍然是使用 Illustrator 本身。虽然 Inkscape 等开源工具可以打开部分 AI 文件，但对复杂特性、新版本功能或专有效果的支持并不完备。也就是说，开源工具能缓解一部分风险，却不能保证完全等价地恢复原始编辑能力。
            </p>
            <p class="article-text">
                于是，你不得不面对以下问题：
            </p>
            <ul class="article-list">
                <li>如果订阅价格大幅上涨，或者“学习版”因监管收紧被封杀失效，你是否还能承担继续打开自己作品的成本？</li>
                <li>如果软件停止维护，你的旧工程文件是否还能在新版操作系统的设备中正常使用？</li>
                <li>你是否只是“拥有文件”，却从未拥有过“操作文件的能力”（只是在借用/租用）？</li>
                <li>你的心血会不会在某一天突然付诸东流？</li>
            </ul>
            <p class="article-text">
                这并非在预测某个组织/个人一定会怎么做，而是在说明一个结构性风险：<strong>当编辑工具由单一主体控制时，你的作品长期可用性（10年后能不能打开）就变成了一个外部决策，再多的备份都无法缓解这一点。</strong>
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">自由软件提供“永远有出口”的保障</h2>
            <p class="article-text">
                自由软件这个概念并不承诺某个项目永远不涨价，也不承诺官方永远不会改变路线。它真正提供的是另一种保障：
                如果官方停止运营、改变策略、取消免费/提高价格，或者做出其他你无法接受的决定，仍然有人可以基于已有版本的源代码继续维护并运营它，可以是你，也可以是其他人。
            </p>
            <p class="article-text">
                这个“出口”非常重要。它意味着：
            </p>
            <ul class="article-list">
                <li>项目不会被单一主体的决策完全锁死；</li>
                <li>用户不会被捆绑在订阅体系里，不必在“接受条件”和“放弃作品”之间二选一；</li>
                <li>社区（你或者其他人）可以在官方退出后继续修复问题、适配新操作系统、翻译成其他语言；</li>
                <li>你的创作成果<strong>不会因为任何原因而变得无法编辑。</strong></li>
            </ul>
            <p class="article-text">
                这也就是为什么自由软件强调源代码可获取、可修改、可再分发。没有这些权利，“工程文件的长期可用性”就只是轻飘飘的口头承诺；只有用户实际拥有了这些权利，长期可用才具备现实基础。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">自由软件是全人类共有的财富</h2>
            <p class="article-text">
                以苹果 App Store 为例。App Store 上曾有许多优秀的游戏和工具，却因为长期不更新或开发者无力维护而被下架。苹果可以在“有理由或无理由”的情况下让一个应用消失，用户即使曾经下载过、付费过，也可能再也无法重新安装、更新或迁移数据。 一旦开发者停止维护，或者平台改变规则，这些软件就会像从未出现过一样，从你我的设备里灰飞烟灭。
            </p>
            <p class="article-text">
                这并不只是某个开发者的损失，也不只是某个公司的商业决策问题。很多应用承载了用户的工作流、创作成果和长期使用习惯。当它们因为某种原因彻底消失时，消失的其实是一部分公共可用的数字能力。
            </p>
            <p class="article-text">
                自由软件则提供了另一种可能。因为源代码公开、许可证允许复制和再分发，即使原作者离开、服务器关闭、平台下架，其他人仍然可以基于已有代码让它复活。它不会因为某个应用商店的一次下架决定而彻底消失，也不会因为某个开发者无力续费服务器而永远沉默。
                所以，软件自由的价值不在于“免费使用”，而是让软件的存在不再完全依附于某一家公司、某一个平台或某一个人的生存状态。它把软件从“被许可使用的商品”，变成了“可以被人类共同延续的财富”。
            </p>
            <p class="article-text">
                正因如此，自由软件的所有用户都<strong>真正拥有</strong>编辑作品的能力。承载着那些能力的源代码在 github 上永久存在，随用随取，谁也无法让它们消失，包括作者本人。即使作者将 github 仓库改为闭源甚至删除，属于其他人的自动同步镜像也会保留它。
                作为反例，illustrator 并非“全人类共有财富”，而是 Adobe 独享的财富。当你的 Adobe 订阅过期时，你就能意识到上述“能力”不过是从 Adobe 那里租来的，硬盘里存着的 .ai 文件不过是用来捆住你的枷锁。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">怎么判断自己使用的是否是自由软件？</h2>
            <p class="article-text">
                判断标准不在是否免费，也不在于开发者口头上的承诺，而在于你被<strong>源代码中附带的许可证</strong>书面授予的实际权利：
            </p>
            <ul class="article-list">
                <li>你能在本地不受限制地<strong>出于任何目的运行</strong>它的所有功能，运行权限不需要持续向某个特定主体付费或申请许可来获取，不会有“付费解锁”的功能；</li>
                <li>你能无偿获得它所有功能的<strong>完整源代码</strong>，包括远程服务端的部分，而不是只能拿到编译后的黑盒（exe、dll、Minified JS 等）或是某种阉割过的版本；</li>
                <li>你能<strong>研究和修改</strong>它，许可证不禁止你这么做；</li>
                <li>你能<strong>再分发</strong>它，把原版或者你修改后的版本供任何人使用；</li>
            </ul>
            <p class="article-text">
                简单说：如果哪天开发者停止运营、改变策略、取消免费或提高价格，你仍然能继续使用、研究并延续它——它对你来说就是自由软件。反之，<strong>无论它今天多么“免费”</strong>，只要你拿不到完整源代码，或者上述权利不在你手里，长期可用性就仍然取决于外部因素：
                你的存档（工程文件）随时可能因为“关服”、“会员过期”、“锁区”、“封号”，或者其他的什么狗屁原因，无法再被有效地编辑，长期积攒的成果随之化为泡影。
            </p>
            <p class="article-text">
                正如之前 .ai 文件的例子，如果使用的是非自由软件，你打开成果的能力只是<strong>借来的</strong>，从未真正拥有过，而借来的东西随时可以被收回。
                如果你玩过一些冷门网络游戏，应该知道我在说什么：游戏收入太差，难以为继，制作组发了“一个艰难的决定”，不管你多么喜欢那款游戏，多么喜欢你在里面造出来或者练出来的什么东西，你都不得不与它告别了，无法继续玩下去。
            </p>
            <p class="article-text">
                相反的，软件自由的实现方式决定了它提供的能力是永久赠与的，就像泼出去的水一样不可收回，被它的用户牢牢掌握在自己手中。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">这也正是我选择更严格许可证的原因</h2>
            <p class="article-text">
                本项目曾经采用 Apache-2.0 许可证。这是一个非常宽松的许可证，允许广泛使用、修改和再分发，使用它的软件确实是（FSF 定义下的）自由软件。但它并不能防止一种情况：有人基于我的代码提供网络服务或衍生产品，他们的用户却失去了“软件自由”。这是我无法容忍的，我必须确保这种事再也不会发生。
            </p>
            <p class="article-text">
                因此，我决定将后续新版本的许可证改为 <b><a href="/LICENSE.txt" target="_blank" rel="noopener">AGPL-3.0（GNU Affero General Public License v3.0）</a></b>。这样做的目的不是限制合理使用，而是确保一个更基本的原则：
            </p>
            <blockquote class="quote-card">
                任何本项目的修改版本，也应当捍卫用户的软件自由，充分保护用户基于该软件创作的心血，即向用户提供完整源代码（包括服务端部分）并授予用户运行、研究、修改、分发的权利。
            </blockquote>
            <p class="article-text">
                如果有人把我的项目部署成公开服务，却闭源修改了它，用户就无法知道自己正在使用什么版本、是否存在隐私问题、是否被加入了额外限制，以及最重要的，10年后还能不能打开存档。而 AGPL 要求在这种情况下提供完整源码，意味着用户和社区仍然保有检查、学习、维护和分叉的能力。
                对于将自己的作品视为珍宝的创作者，这是一颗<strong>强效定心丸</strong>：工程文件不可能“废掉”，作品的价值能因此得到永久性的保障，谁也无法夺走。
            </p>
            <p class="article-text">
                有些项目使用 AGPL 是为了以“胡萝卜加大棒”的方式售卖商业授权，即一边使用该许可证作为与“未授权的使用者”对簿公堂的武器，一边售卖“不去起诉你”的豁免。<strong>而本项目显然不是这个目的</strong>：你可以看到，我这里并没有什么商业授权在售卖。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">旧版本仍然可用，新版本开始新的规则</h2>
            <p class="article-text">
                需要说明的是，许可证变更只对新版本生效。此前已经以 Apache-2.0 发布的版本，仍然可以按照 Apache-2.0 的条款继续使用（仅需保留版权标记，无强制开源要求）。就像旧许可证中承诺的那样，我不会追溯性地收回已有授权。
            </p>
            <p class="article-text">
                但基于新版本的本项目的公开服务、修改版本和衍生部署，都必须遵守同样的开放原则，以 AGPLv3 许可证开源。因为我不仅希望自己的项目自由，也希望任何面向公众使用的分支仍然保持这种自由，所以我采取实际行动来确保这一点。
            </p>
        </section>

        <section class="section">
            <h2 class="section-title">给开发者的警告：AGPLv3 的强传染性</h2>
            <button v-if="!showForDev" @click="showForDev = true" class="fold-button minor">开发者请点击展开</button>
            <template v-if="showForDev">
            <p class="article-text">
                需要特别提醒开发者：AGPLv3 的传染性不仅适用于“基于新版本的分叉”。只要你的项目中以任何形式吸收了 AGPLv3 版本的代码，同样触发 AGPLv3 的全部义务。
            </p>
            <ul class="article-list risk-list">
                <li>基于新版本创建分叉（fork）并继续开发；</li>
                <li>从本仓库的新版本<strong>合并更改</strong>（merge）到你现有的项目；</li>
                <li>从新版本<strong>cherry-pick</strong>部分提交；</li>
                <li>直接<strong>复制</strong>新版本的源代码文件或片段到你的项目中。</li>
            </ul>
            <p class="article-text">
                无论以哪种方式，只要你的项目中包含了 AGPLv3 版本的代码，对应的衍生作品就必须：<strong>以 AGPLv3 许可证向任何用户公开完整源代码（包括服务端部分）。</strong>
            </p>
            <p class="article-text">
                这与“旧版本仍按 Apache-2.0 授权”并不冲突：它只针对包含了<strong>新版本（源码根目录 LICENSE 为 AGPLv3 许可证的）</strong>代码的作品。如果你希望继续保持宽松授权，请只使用以 Apache-2.0 发布的旧版本代码，而<b>不要</b>从新版本合并、cherry-pick 或复制任何代码，以避免法律风险。
            </p>
            </template>
        </section>

        <section class="section">
            <h2 class="section-title">结语</h2>
            <p class="article-text">
                如果有相关需求，请支持自由软件运动：
            </p>
            <ul class="article-list">
                <li>Microsoft Office → LibreOffice（文档、表格、PPT）</li>
                <li>Adobe Illustrator → Inkscape（矢量图）</li>
                <li>Adobe Photoshop / SAI → Krita（位图/绘画）</li>
                <li>AutoDesk 3DS MAX / AutoDesk Maya → Blender（3D 建模和动画）</li>
                <li>Unity / Unreal → Godot（游戏引擎）</li>
                <li>MATLAB → GNU Octave（科学计算）</li>
            </ul>
            <p class="article-text">
                祝你创作愉快。
            </p>
            <p class="article-text inscribe">
                aarc 创始人 Au<br/>18971501210@189.cn<br/>2026/10/30
            </p>
        </section>

        <footer class="footer">
            <p>
                本项目以 AGPLv3 提供 <a href="/LICENSE.txt" target="_blank" rel="noopener">查看许可证全文</a>
            </p>
            <p class="copyright">
                版权所有© 2024-2026 Au(<a href="https://github.com/Aurouscia" target="_blank">Aurouscia</a>/<a href="https://gitee.com/au114514" target="_blank">au114514</a>)
            </p>
            <p>
                获取完整源代码：
                <a href="https://github.com/Aurouscia/aarc" target="_blank">Github</a>&nbsp;
                <a href="https://gitee.com/au114514/aarc" target="_blank">Gitee</a>
            </p>
        </footer>

        <a class="fsf-badge" href="https://www.gnu.org/philosophy/free-sw.html" target="_blank">
            <img src="https://static.fsf.org/nosvn/images/badges/fsfs_icons_beige-bg.png"/>
        </a>
        <a class="fsf-link" href="https://www.gnu.org/philosophy/free-sw.html" target="_blank">
            了解“自由软件”哲学
        </a>
        <a class="fsf-link" href="https://www.gnu.org/philosophy/open-source-misses-the-point.html" target="_blank">
            “开源”与“自由”的联系和区别
        </a>

        </template>
    </div>
</template>

<style scoped lang="scss">
@use './styles/derive-intro-pages.scss';

.agpl-notice {
    .section-title {
        text-align: center;
    }

    .selections {
        margin: 10px;
        display: flex;
        justify-content: center;
        gap: 10px;
    }

    .article-text {
        max-width: 720px;
        margin: 0 auto 16px;
        color: #374151;
        font-size: 1rem;
        line-height: 1.8;

        strong {
            color: #111827;
        }

        .inline-code {
            padding: 2px 8px;
            border-radius: 6px;
            background: #eef2f7;
            border: 1px solid #e5e7eb;
            font-family: Consolas, Monaco, monospace;
            font-size: 0.92em;
            color: #1f2937;
            vertical-align: bottom;
        }
    }

    .quote-card {
        max-width: 720px;
        margin: 20px auto;
        padding: 16px 20px;
        border: 1px solid #93c5fd;
        border-left: 4px solid #3b82f6;
        border-radius: 12px;
        background: #eff6ff;
        color: #1e3a8a;
        font-size: 1.05rem;
        font-weight: 600;
        line-height: 1.7;
    }

    .article-list {
        max-width: 720px;
        margin: 0 auto 16px;
        padding: 14px 18px 14px 40px;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        background: #f9fafb;
        color: #374151;

        li {
            margin-bottom: 8px;
            line-height: 1.7;

            &:last-child {
                margin-bottom: 0;
            }
        }

        &.freedom-list {
            border-color: #86efac;
            background: #f0fdf4;

            li::marker {
                color: #16a34a;
            }
        }
    }

    @media (max-width: 768px) {
        .article-text,
        .quote-card,
        .article-list {
            max-width: none;
        }
    }

    a {
        color: cornflowerblue;
        text-decoration: underline;
    }

    b, b a {
        color: red;
    }

    .footer{
        .copyright {
            &, a {
                font-size: 11px;
            }
        }
    }

    .inscribe{
        text-align: right;
        color: #666;
    }

    .fold-button{
        display: block;
        margin: 10px auto;
    }

    .fsf-badge{
        display: block;
        margin: 20px auto;
        width: 200px;
        img{
            width: 100%;
            filter: saturate(1.2);
        }
    }

    .fsf-link{
        color: #999;
        display: block;
        text-align: center;
        text-decoration: underline;
        &:hover{
            color: #333;
        }
    }
}
</style>
