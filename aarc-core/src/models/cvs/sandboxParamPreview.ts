// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { useEnvStore } from "aarc-core/models/stores/envStore"
import { getSandboxedTagStylesInChain } from "./tagStyle/chain"
import { getAllLeveledSandboxedStaStyles } from "./staStyle/cascadeRuntime"

/**
 * 面板参数编辑的预览重绘（2026-12-09）：整帧渲染 + 沙箱录制排空后补一帧。
 *
 * 背景：录制到达触发的整帧渲染在"激活对象静止在位"时被
 * envStore.sandboxUpdateRerender 门控挂起（2026-12-07 修复 A：选中/拖动期间
 * mainCvs 不渲染、点空白统一拣拾，dragRerenderRepro.test.ts 锁定）。该设计对
 * 拖动成立，但对设置面板的参数编辑不成立——用户期待即调即见，而实际链路是：
 * 参数写 → 防抖整帧渲染（沙箱录制异步，当帧只能陈旧回放旧参数外观）→ 录制
 * 到达 → 门控挂起 → 画面停在旧外观，直到取消激活（拣拾）或下一次调整（消费
 * 上一份到达）才更新，表现为"渲染总落后一步"。
 *
 * 面板侧主动等排空补帧绕过该窗口，不动全局门控（拖动性能设计不受影响）：
 * - 首帧用 rerender（参数写是存档编辑，含 undo/op 语义）；
 * - 补帧用 rerenderNonEditing（纯回放刷新，不产生编辑语义）；
 * - 无在途录制（无沙箱样式/内置样式链）时零额外开销。
 */
export function rerenderForParamPreview(){
    const envStore = useEnvStore()
    envStore.rerender([], [])
    const pendings = [...getSandboxedTagStylesInChain(), ...getAllLeveledSandboxedStaStyles()]
        .filter(s => s.hasPendingRecordings())
    if(pendings.length === 0)
        return
    void Promise.all(pendings.map(s => s.whenRecordingsSettled()))
        .then(() => useEnvStore().rerenderNonEditing())
        .catch(() => { /* 各样式的失败经 errored 降级承担，补帧失败无需上报 */ })
}
