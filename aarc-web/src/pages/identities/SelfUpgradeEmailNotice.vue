<!--
===== AARC COPYRIGHT HEADER BEGIN =====
Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
完整的许可证文本见仓库根目录的 LICENSE 文件。
===== AARC COPYRIGHT HEADER END =====
-->
<!--
“自助转正仅支持QQ邮箱”的说明组件，邮箱绑定页与自助转正页共用，内容须保持一致。
文案中的“仅支持QQ邮箱”与后端白名单联动：AARC.WebApi/Services/App/Email/EmailConfig.cs
的 DefaultSelfUpgradeAllowedDomains（或 appsettings 的 Email:SelfUpgradeAllowedDomains 覆盖值），
改动白名单时必须同步本组件文案。
-->
<script setup lang="ts">
import { useUniqueComponentsStore } from 'aarc-core/app/globalStores/uniqueComponents';
import Notice from 'aarc-core/components/common/Notice.vue';
import copy from 'copy-to-clipboard';

const { showPop } = useUniqueComponentsStore()
const contactEmail = '1783826971@qq.com'
async function copyEmail() {
    const success = await copy(contactEmail)
    if (success)
        showPop('已复制该邮箱', 'success')
    else
        showPop('复制失败，请手动复制', 'failed')
}
</script>

<template>
    <Notice :type="'info'" :title="'关于自助转正与邮箱'">
        为遏止恶意注册，目前“自助转正”仅支持QQ邮箱，造成不便深表歉意<br/><br/>
        已经绑定其他邮箱，且未转正过的用户现支持改绑<br/><br/>
        如果无法使用QQ邮箱，请绑定邮箱并完成一副作品后，使用你绑定的邮箱发送“aarc转正申请”到
        <span class="email" @click="copyEmail">{{ contactEmail }}</span>（Au），
        在邮件中提供你的用户名，以及完整描述“为何无法使用qq邮箱”的理由，我会查看你的存档后手动为你转正
    </Notice>
</template>

<style scoped lang="scss">
.email {
    color: cornflowerblue;
    text-decoration: underline;
    cursor: pointer;
}
</style>
