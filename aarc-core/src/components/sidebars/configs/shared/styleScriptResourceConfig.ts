// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { WritableComputedRef } from 'vue'
import { DataSource, Save } from 'aarc-core/models/save'
import { UserFileResourceUploadResult } from 'aarc-core/models/save/lineStyleResourceOps'
import { StyleParamDecl, StyleParamValues } from 'aarc-core/models/cvs/recordCanvas/params'

/**
 * 样式脚本资源配置面板的共享类型（StyleScriptResourceConfig.vue 的 spec 协议）：
 * StaStyleResource / TagStyleResource 结构同构，配置面板逻辑完全一致，
 * 差异全部经 spec 参数化（见 StaStylesConfig.vue / TagStylesConfig.vue 薄壳）。
 */

/** 样式脚本资源条目的公共形状（StaStyleResource/TagStyleResource 结构同构） */
export interface StyleScriptResource {
    id: number
    name?: string
    code: string
    copyrightOwner?: string
    license?: string
    caveats?: string
    summary?: string
    description?: string
}

/** 上传草稿的形状（与 uploadXxxAsResource 的参数 Pick 一致） */
export type StyleScriptUploadEntry = Pick<StyleScriptResource,
    'name' | 'code' | 'copyrightOwner' | 'license' | 'caveats' | 'summary' | 'description'>

export interface StyleScriptEntryStatus {
    state: 'loading' | 'ready' | 'errored'
    errorMessage?: string
}

export interface StyleScriptStoreLike {
    ensureAllLoaded(): Promise<void>
    getStatusOf(entryId: number): StyleScriptEntryStatus | undefined
}

export interface StyleScriptResourceConfigSpec {
    /** 种类名（栏目标题/弹窗标题/提示语拼接用），如 '车站样式' */
    kindLabel: string
    /** 参数表单是否标注团内语义徽标（staStyle 传 true；tagStyle 无团概念不传） */
    clusterBadges?: boolean
    /** 栏目顶部说明（多行用 \n 分隔） */
    introNote: string
    /** 样式链说明（多行用 \n 分隔） */
    chainNote: string
    /** 头像预览说明 */
    avatarNote: string
    /** 收藏侧栏的文件类型过滤（如 'staStyle'） */
    fileType: string
    /** 数据源类型（托管判断/从收藏添加合并用） */
    dataSourceType: DataSource['type']
    /** 读存档中的条目列表 */
    listEntries(save: Save): StyleScriptResource[] | undefined
    /** 确保存档中的条目列表存在并返回（新建 push 用） */
    ensureEntries(save: Save): StyleScriptResource[]
    /** 样式链（读写；写时整体替换数组） */
    chain: WritableComputedRef<string[]>
    /** 条目加载状态 store */
    store: StyleScriptStoreLike
    /** 条目 id → 注册表 key */
    registryKeyOf(entryId: number): string
    /** 资源头像边长（正方形） */
    avatarSize: number
    /** 渲染资源头像到给定画布（与上传缩略图同路径） */
    drawAvatar(code: string, canvas: HTMLCanvasElement): Promise<void>
    /** 上传草稿为资源 */
    upload(entry: StyleScriptUploadEntry): Promise<UserFileResourceUploadResult>
    /**
     * 链上 key 对应样式的参数声明（2026-11，diy-style-params；样式未加载/未声明
     * → undefined）。返回引用即可，面板不修改
     */
    paramDeclsOf(key: string): readonly StyleParamDecl[] | undefined
    /** 该 key 的全局参数用户值（config 侧记录，可缺省） */
    paramsOf(key: string): StyleParamValues | undefined
    /** 整体写该 key 的全局参数用户值（undefined/空 = 清空 = 全部回到声明默认值） */
    setParams(key: string, values: StyleParamValues | undefined): void
    /**
     * 链上样式的单元类别作用域编辑（可选，2026-11-04；仅车站样式提供，
     * 标签样式无单元类别概念）：提供后链上每个条目渲染 defs 声明的勾选框，
     * 全默认勾选；取消勾选 = 该样式不认领此类单元，顺延给链上下一样式
     */
    chainScopes?: {
        /** 勾选框定义（顺序即渲染顺序）；title 为悬停说明 */
        defs: readonly { key: string; label: string; title?: string }[]
        /** 该链 key 的作用域记录（可缺省 = 全勾选） */
        get(key: string): Record<string, boolean | undefined> | undefined
        /** 写单个类别开关（value=true 时应清除记录，回到缺省勾选） */
        set(key: string, scopeKey: string, value: boolean): void
    }
    /**
     * 链上样式的传染性三态编辑（可选，2026-11-10 批次 C，leveled-chains.md §4.4；
     * 仅车站样式提供）：提供后链上每个条目渲染三态开关（off/cluster/link），
     * 缺省 'off' 不落库
     */
    chainSpread?: {
        /** 该链 key 的传染性（可缺省 = 'off'） */
        get(key: string): 'off' | 'cluster' | 'link'
        /** 写传染性（value='off' 时应清除记录） */
        set(key: string, value: 'off' | 'cluster' | 'link'): void
    }
}
