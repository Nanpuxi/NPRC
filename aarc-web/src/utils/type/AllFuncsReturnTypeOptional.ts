// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

export type AllFuncsReturnTypeOptional<T> = {
    [K in keyof T]: T[K] extends (...args: infer Args) => infer Rt
    ? (...args: Args) => 
        Rt extends Promise<infer PRt> 
        ? Promise<PRt|undefined>
        : Rt|undefined
    : T[K];
};

//以下为试验用

// type A = {
//     f1: ()=>undefined|string
//     f2: (a:number, b:string)=>string
//     f3: (c:number, d:object)=>RegExp
//     f4: (e:boolean)=>boolean
//     f3a: (c:number, d:object)=>Promise<RegExp>
//     f4a: (e:boolean)=>Promise<boolean>
//     str: string
//     bool: boolean
// }
// type B = AllFuncReturnTypeOptional<A>
// type F3aRt = ReturnType<B['f3a']>