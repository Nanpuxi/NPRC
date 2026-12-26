// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { timestampMS } from "./timestamp"

/** 计时记录（perfLab 等 headless 分析用）：label 为"上一步"的名字（tic/toc 的 msg 语义） */
export interface TimeSpanRecord {
    label: string
    ms: number
}

/**
 * 模块级 recorder 钩子：注册后所有 useTimeSpanClock 实例的 tic/toc 在打印之外
 * 额外推送结构化记录（console 解析留给人类，聚合分析走 recorder）。生产不注册，
 * 仅一次布尔判断，零开销。同一时间至多一个 recorder（perfLab 逐用例注册/注销）。
 */
let timeSpanRecorder: ((rec: TimeSpanRecord) => void) | undefined
export function setTimeSpanRecorder(fn?: (rec: TimeSpanRecord) => void){
    timeSpanRecorder = fn
}
export function hasTimeSpanRecorder(){
    return timeSpanRecorder !== undefined
}

/**
 * 直接推送一条计时记录（无 console 输出）：供无法在 tic/toc 序列内表达的
 * 细粒度诊断段（如 worker 内部用 Date.now 差值手工测量的代码块）在
 * perfLab 下进同一张聚合表；无 recorder 注册时为一次空函数调用。
 */
export function recordTimeSpan(label: string, ms: number){
    timeSpanRecorder?.({ label, ms })
}

export function useTimeSpanClock(initialEnabled:boolean){
    let enabled = initialEnabled
    let ts = 0
    function timeSpanClock(msg?:string, end?:boolean){
        if(!enabled)
            return
        const now = timestampMS()
        if(ts>0){
            const span = now - ts
            console.log(`[${span}ms]${msg}`)
            timeSpanRecorder?.({ label: msg ?? '', ms: span })
        }
        if(end)
            ts = 0
        else
            ts = now
    }
    function timeSpanClockEnd(msg?:string){
        timeSpanClock(msg, true)
    }
    function toggleTimeSpanClock(force:boolean){
        enabled = force
    }
    return { 
        timeSpanClock,
        timeSpanClockEnd,
        tic: timeSpanClock,
        toc: timeSpanClockEnd,
        toggleTimeSpanClock
    }
}