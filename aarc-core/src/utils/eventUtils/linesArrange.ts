// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Line } from "aarc-core/models/save";
import { Ref, ref } from "vue";

export function useLinesArrange(unit:number, lines:Ref<Line[]>, orderChanged:()=>void){
    const activeId = ref<number>(-1)
    let activeOriginalY:number = -1
    function mouseDownLineArrange(e:MouseEvent|TouchEvent, id:number){
        e.preventDefault()
        const y = getY(e)
        activeId.value = id;
        activeOriginalY = y;
    }
    function registerLinesArrange(){
        window.addEventListener('mousemove', mouseMoveHandler)
        window.addEventListener('touchmove', mouseMoveHandler)
        window.addEventListener('mouseup', mouseUpHandler)
        window.addEventListener('touchend', mouseUpHandler)
        console.log("已注册线路调序事件")
    }
    function disposeLinesArrange(){
        window.removeEventListener('mousemove', mouseMoveHandler)
        window.removeEventListener('touchmove', mouseMoveHandler)
        window.removeEventListener('mouseup', mouseUpHandler)
        window.removeEventListener('touchend', mouseUpHandler)
        console.log("已移除线路调序事件")
    }
    function mouseMoveHandler(e:MouseEvent|TouchEvent){
        if(activeId.value == -1)
            return;
        const y = getY(e)
        if(y < 0)
            return;
        let diff = y - activeOriginalY
        let move = 0;
        if(diff > unit)
            move = 1
        else if(diff < -unit)
            move = -1
        if(move != 0){
            const idx = lines.value.findIndex(x=>x.id == activeId.value)
            if(idx==-1 || (idx===0 && move<0) || (idx===lines.value.length-1 && move>0))
                return;
            const item = lines.value.splice(idx, 1)
            lines.value.splice(idx+move, 0, ...item)
            activeOriginalY = y
            orderChanged()
        }
    }
    function mouseUpHandler(){
        activeId.value = -1;
    }
    function getY(e:MouseEvent|TouchEvent){
        if('pageY' in e)
            return e.pageY
        else{
            if(e.touches.length<1){
                return -1
            }
            return e.touches[0].pageY
        }
    }

    return { mouseDownLineArrange, registerLinesArrange, disposeLinesArrange, activeId }
}