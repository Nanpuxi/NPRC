// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

export function timeStr(type:'date'|'dateTime'){
    const t = new Date()
    const year = (t.getFullYear() % 100).toString()
    const month = pad(t.getMonth()+1)
    const day = pad(t.getDate())
    const date = `${year}${month}${day}`
    if(type === 'date')
        return date
    const hour = pad(t.getHours())
    const min = pad(t.getMinutes())
    return `${date}-${hour}${min}`
}

function pad(num:number){
    return num.toString().padStart(2, '0')
}

export interface ToYMDOptions {
    /** 是否包含横杠分隔符，默认为 true */
    hyphen?: boolean
    /** 是否补零到2位，默认为 false */
    pad?: boolean
}

export function toYMD(val:number|undefined, options?: ToYMDOptions){
    if(!val) return ''
    try{
        const d = new Date(val)
        const year = d.getFullYear()
        const month = d.getMonth() + 1
        const date = d.getDate()
        
        const { hyphen = true, pad = false } = options || {}
        
        const monthStr = pad ? String(month).padStart(2, '0') : String(month)
        const dateStr = pad ? String(date).padStart(2, '0') : String(date)
        
        if(hyphen){
            return `${year}-${monthStr}-${dateStr}`
        } else {
            return `${year}${monthStr}${dateStr}`
        }
    }
    catch(e){
        console.error(e)
        return ''
    }
}

export function fromYMD(val:string|undefined, showErr?:(msg:string)=>void){
    if(!val) return undefined
    let [year, month, day] = val
        .split('-')
        .map(v => parseInt(v))
    month ??= 1
    day ??= 1
    if(isNaN(year) || isNaN(month) || isNaN(day)){
        if(showErr)
            showErr('日期格式异常')
        return undefined
    }
    let date
    try{
        date = new Date(year, month-1, day)
    }
    catch(e){
        console.error(e)
        if(showErr)
            showErr('日期格式异常')
        return undefined
    }
    return date.getTime()
}

export function msToMinSec(ms:number){
    if(ms < 0) ms = 0
    const minutes = Math.floor(ms / 60000)
    const seconds = Math.floor((ms % 60000) / 1000)
    return `${minutes}分${seconds}秒`
}