// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { defineStore } from 'pinia';
import { shallowRef } from 'vue';

/** 一条将被覆盖的同名资源（名称+预览图） */
export interface OverwriteConfirmItem {
    /** 既有资源的显示名 */
    name: string;
    /** 既有资源的预览图地址（可选） */
    existingThumbUrl?: string;
    /** 新内容的预览图地址（可选，如 objectURL，用完后由调用方回收） */
    newThumbUrl?: string;
}

interface PendingOverwriteConfirm {
    items: OverwriteConfirmItem[];
    resolve: (ok: boolean) => void;
}

/**
 * "同名资源覆盖"确认弹窗的状态（与 OverwriteConfirmPrompt.vue 配套，弹窗挂载在 App.vue）。
 * 任何类型的资源上传前都可经此弹窗让用户确认覆盖。
 */
export const useOverwriteConfirmStore = defineStore('overwriteConfirm', () => {
    const pending = shallowRef<PendingOverwriteConfirm>();

    /** 弹出覆盖确认框并等待用户选择：确认覆盖 resolve true，取消 resolve false */
    function request(items: OverwriteConfirmItem[]): Promise<boolean> {
        // 弹窗同时只展示一批；已有待决请求时直接视为取消旧请求
        pending.value?.resolve(false);
        return new Promise(resolve => {
            pending.value = { items, resolve };
        });
    }

    /** 由弹窗按钮调用 */
    function answer(ok: boolean) {
        const p = pending.value;
        pending.value = undefined;
        p?.resolve(ok);
    }

    return { pending, request, answer };
});
