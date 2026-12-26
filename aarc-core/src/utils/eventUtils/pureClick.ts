// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { Coord } from "aarc-core/models/coord"
import { coordDistSq } from "../coordUtils/coordDist"
import { eventClientCoord } from "./eventClientCoord"

let downCoord:Coord = [-1000, -1000]
let downTime:number
const moveThrs = 100
export type PureClickType = 'right'|'ctrlAndRight'|'altAndRight'
export function listenPureClick(ele:HTMLElement, callBack:((clientCord:Coord, clickType?:PureClickType)=>void)){
    ele.addEventListener('mousedown', e => downHandler(e))
    ele.addEventListener('mouseup', e => upHandler(e, callBack))
}
function downHandler(e:MouseEvent|TouchEvent){
    const pos = eventClientCoord(e)
    if(pos){
        downCoord = pos
        downTime = +new Date();
    }
}
function upHandler(e:MouseEvent|TouchEvent, callBack:((c:Coord, clickType?:PureClickType)=>void)){
    const upCoord = eventClientCoord(e)
    if(!upCoord)
        return;
    const distSq = coordDistSq(upCoord, downCoord)
    const now = +new Date()
    if(distSq <= moveThrs && (now - downTime) < 500){
        let clickType:PureClickType|undefined = undefined
        if(e instanceof MouseEvent){
            if(e.button === 2){
                clickType = 'right'
                if(e.altKey)
                    clickType = 'altAndRight'
                else if(e.ctrlKey || e.metaKey)
                    clickType = 'ctrlAndRight'
            }
        }

        callBack(upCoord, clickType)
    }
}
