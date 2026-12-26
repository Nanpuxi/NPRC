// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

export type SwipeDirection = "hor"|"ver"
export type SwipeNotify = "left"|"right"|"up"|"down"
export type SwipeNotifyCallback = (n:SwipeNotify)=>void

export class SwipeListener{
    thrs:number
    dir:SwipeDirection
    target:HTMLElement
    callback:SwipeNotifyCallback
    constructor(callback:SwipeNotifyCallback, dir?:SwipeDirection, thrs?:number, target?:HTMLElement){
        this.dir = dir || "hor"
        this.thrs = thrs || 150
        this.target = target || document.body;
        this.callback = callback;
    }

    touchStartHandler: undefined | ((e:TouchEvent)=>void)
    touchLeaveHandler: undefined | ((e:TouchEvent)=>void)
    startListen(){
        const binded = this.touchHandler.bind(this)
        this.touchStartHandler = (e:TouchEvent)=>binded(e,"start")
        this.touchLeaveHandler = (e:TouchEvent)=>binded(e,"leave")
        this.target.addEventListener("touchstart",this.touchStartHandler)
        this.target.addEventListener("touchend",this.touchLeaveHandler)
    }

    stopListen(){
        this.target.removeEventListener("touchstart",this.touchStartHandler!)
        this.target.removeEventListener("touchend",this.touchLeaveHandler!)
    }

    x:number|undefined
    y:number|undefined
    touchHandler(e:TouchEvent, type:"start"|"leave"){
        const t = e.changedTouches[0]
        if(type === "start"){
            this.x = t.pageX
            this.y = t.pageY
        }
        else if(type === "leave"){
            if(this.dir=="hor" && this.x){
                if(t.pageX - this.x > this.thrs){
                    this.callback("right")
                }
                else if(t.pageX - this.x < -this.thrs){
                    this.callback("left")
                }
            }
            else if(this.dir=="ver" && this.y){
                if(t.pageY - this.y > this.thrs){
                    this.callback("down")
                }
                else if(t.pageY - this.y < -this.thrs){
                    this.callback("up")
                }
            }
        }
    }
}