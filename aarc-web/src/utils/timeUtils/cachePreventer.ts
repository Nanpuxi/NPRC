// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { timestampS } from "aarc-core/utils/timeUtils/timestamp"

//部分浏览器（说的就是你，edge手机版）会在用户离开时缓存页面（自作聪明以为是个静态的内容），导致异常行为
//但要是有输入框的编辑行为貌似就不会这样，尝试模拟这种行为
export function useCachePreventer(inputEleId:string){
    let timer = 0
    function cachePreventStart(){
        const ele = document.getElementById(inputEleId)
        if(ele && 'value' in ele){
            timer = window.setInterval(()=>{
                const ts = timestampS()
                ele.value = ts.toString()
            }, 1000)
        }
    }
    function cachePreventStop(){
        window.clearInterval(timer)
    }
    return {
        cachePreventStart,
        cachePreventStop
    }
}