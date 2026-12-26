// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

/**
 * 从一个对象中复制所有属性到另一个对象中，除了指定的排除属性
 * @param target 目标对象
 * @param source 源对象
 * @param exceptProps 要排除的属性数组
 * @returns void
 */
export function assignAllProps<T extends object>(target: T, source:T, exceptProps?:(Extract<keyof T, string>)[]): void {
    for (const key in source) {
        if (!exceptProps?.includes(key)) {
            target[key] = source[key];
        }
    }
}

/**
 * 从一个对象中删除源对象中不存在的属性
 * @param target 目标对象
 * @param source 源对象
 */
export function removeNonexistentKeys<T extends object>(target: T, source: T, exceptProps?:(Extract<keyof T, string>)[]): void {
    for (const key in target) {
        if (!exceptProps?.includes(key) && !(key in source)) {
            delete target[key];
        } 
    }
}