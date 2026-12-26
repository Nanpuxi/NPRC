// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

export function indicesInArray<T>(array:Array<T>, target:T, isSame?:(a:T,b:T)=>boolean){
    const isSameF = isSame || ((a, b)=>a===b)
    const res:number[] = []
    for(let i=0; i<array.length; i++){
        const itemHere = array[i]
        if(isSameF(itemHere, target)){
            res.push(i)
        }
    }
    return res
}

export function indicesInArrayByPred<T>(array:Array<T>, match:(item:T)=>boolean){
    const res:number[] = []
    for(let i=0; i<array.length; i++){
        const itemHere = array[i]
        if(match(itemHere)){
            res.push(i)
        }
    }
    return res
}

export function removeAllByPred<T>(array:Array<T>, match:(item:T)=>boolean){
    const indices = indicesInArrayByPred<T>(array, match)
    removeAllByIndices(array, indices)
}

export function removeAllByIndices<T>(array:Array<T>, indices:number[]){
    indices.sort()
    for(let i = indices.length-1; i>=0; i--){
        array.splice(indices[i], 1)
    }
}

export function pullAllByPred<T>(array:Array<T>, match:(item:T)=>boolean){
    const indices = indicesInArrayByPred<T>(array, match)
    const res:T[] = []
    for(let i = indices.length-1; i>=0; i--){
        const item = array.splice(indices[i], 1)[0]
        res.unshift(item)
    }
    return res
}

// export function pullAllByPred<T>(array:Array<T>, match:(item:T)=>boolean){
//     const indices = new Set<number>(indicesInArrayByPred<T>(array, match))
//     const pulled:T[] = []
//     const newArray:T[] = []
//     for(let i = 0; i < array.length; i++){
//         if(indices.has(i)){
//             pulled.push(array[i])
//         }else{
//             newArray.push(array[i])
//         }
//     }
//     array.length = 0
//     array.push(...newArray)
//     return pulled
// }