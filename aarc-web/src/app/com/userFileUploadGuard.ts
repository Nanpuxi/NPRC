// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { UserFileType } from '@/app/com/apiGenerated';
import { useApiStore } from '@/app/com/apiStore';
import { useOverwriteConfirmStore } from '@/app/globalStores/overwriteConfirmStore';
import { appPinia } from '@/app/appPinia';

/** 上传结果：ok 成功；canceled 用户在覆盖确认中取消；failed 失败 */
export type GuardedUserFileUploadResult = 'ok' | 'canceled' | 'failed';

/**
 * 带"同名覆盖"预检的 UserFile 上传（各资源类型通用）：
 * 1. preflight 查当前用户下同类型、同名的资源（api.userFile.findExisting）
 * 2. 若存在，经 OverwriteConfirmPrompt 弹窗展示名称+预览图，等待用户确认
 * 3. 确认则以 overwriteId 覆盖（后端不增删实体，仅替换文件内容）；取消则不发起上传
 */
export async function uploadUserFileGuarded(req: {
    file: Blob;
    fileName: string;
    thumb?: Blob;
    displayName: string;
    intro?: string;
    type: UserFileType;
}): Promise<GuardedUserFileUploadResult> {
    // 显式使用应用 pinia：本函数运行在组件注入上下文之外，useStore 会回落全局
    // activePinia，而它可能被临时 pinia（如样式头像渲染）短暂替换——曾导致
    // overwriteConfirm store 拿到错误 pinia 上的新实例，覆盖确认弹窗永不渲染
    const api = useApiStore(appPinia);
    let overwriteId: number | undefined;
    try {
        const existing = await api.userFile.findExisting(req.displayName, req.type);
        if (existing) {
            const newThumbUrl = req.thumb ? URL.createObjectURL(req.thumb) : undefined;
            try {
                const ok = await useOverwriteConfirmStore(appPinia).request([{
                    name: existing.displayName ?? req.displayName,
                    existingThumbUrl: existing.urlThumb ?? undefined,
                    newThumbUrl
                }]);
                if (!ok)
                    return 'canceled';
                overwriteId = existing.id;
            } finally {
                if (newThumbUrl)
                    URL.revokeObjectURL(newThumbUrl);
            }
        }
    } catch (e) {
        console.error('同名资源预检失败', e);
        return 'failed';
    }
    try {
        const res = await api.userFile.upload(
            { data: req.file, fileName: req.fileName },
            req.thumb ? { data: req.thumb, fileName: 'thumb.webp' } : undefined,
            req.displayName,
            req.intro,
            req.type,
            overwriteId
        );
        return res === true ? 'ok' : 'failed';
    } catch (e) {
        console.error('上传失败', e);
        return 'failed';
    }
}
