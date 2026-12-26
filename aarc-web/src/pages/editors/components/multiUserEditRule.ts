// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import type { SaveDto } from '@/app/com/apiGenerated'

/** 多人存档管理规定：进入开放他人编辑的存档时展示。
 * updated 变化后，即使曾勾选"不再显示本条"，也会再次弹出 */
export const multiUserEditRule = {
    updated: '2026-10-09',
    rules: [
        "为了良好的创作体验，请在使用多人存档前，先仔细阅读以下规定",
        "1.禁止任何敏感涉政、黄赌毒、寻衅滋事等不良内容。",
        "2.禁止将存档作为聊天室/贴吧/论坛使用，仅允许有关存档发展的留言。建议在图中留下你的团队QQ群号，便于交流讨论。",
        "3.禁止炸图（大批量删除元素、大批量胡乱移动元素）",
        "本应用有改动记录功能，非存档所有者的操作均会留下详细记录。",
        "如发现违反上述规定的情况，请向网站管理员举报，相关责任用户将被转为游客。",
        "除非存档所有者另行说明，否则存档主保留对整个作品的所有权利，有权进行任何更改（包括炸自己的图）。如希望添加存档内部的\"规矩\"，请与存档所有者协商约定。",
        "对于存档内部的非炸图纠纷，例如\"侵犯势力范围\"，\"乱动我的东西\"等，应由存档所有者裁定处理（添加设置拒绝特定用户编辑），不应联系网站管理员。",
        "上述规定解释权归网站管理团队所有，祝你创作愉快。",
        "另外：点击离开按钮退出编辑页面，才会释放锁定状态，直接关闭浏览器会导致锁定延迟数分钟释放。"
    ]
}

/** 该存档是否需要向当前用户展示多人存档管理规定
 * （开放他人编辑 且 当前用户可编辑 且 未勾选过"不再显示本条"） */
export function multiUserEditRulePromptPending(s: SaveDto, readUpdated: string): boolean {
    return !!(s.allowOthersEdit && s.allowRequesterEdit && readUpdated !== multiUserEditRule.updated)
}
