// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

import { FormalRay, FreeRay, SgnNumber } from "aarc-core/models/coord";

// 旋转 90° 的变换矩阵：
//  0 -1
//  1  0
// 该矩阵对 FormalRay（8 方向量化方向）和 FreeRay（浮点方向）均适用，
// 因为公式都是 [x, y] -> [-y, x]。

/** 将 FormalRay 的方向向量原地旋转 90°（顺时针/逆时针取决于坐标系） */
export function rayRotate90(ray:FormalRay){
    const [r1, r2] = ray.way
    ray.way[0] = -r2 as SgnNumber
    ray.way[1] = r1 as SgnNumber
}

/** 返回一条新的 FormalRay，其方向向量相对原射线旋转 90° */
export function rayAfterRotate90(ray:FormalRay):FormalRay{
    const [r1, r2] = ray.way
    const x = -r2 as SgnNumber
    const y = r1 as SgnNumber
    return {source:[...ray.source], way:[x, y]}
}

/** 返回一条新的 FormalRay，其方向向量相对原射线旋转 180° */
export function rayAfterRotate180(ray:FormalRay):FormalRay{
    const [r1, r2] = ray.way
    const x = -r1 as SgnNumber
    const y = -r2 as SgnNumber
    return {source:[...ray.source], way:[x, y]}
}

/** 返回一条新的 FreeRay，其浮点方向向量相对原射线旋转 90°。
 *  数学上与 FormalRay 版本一致，但保留浮点精度，用于自由点任意角度圆角。
 */
export function rayAfterRotate90Free(ray:FreeRay):FreeRay{
    const [r1, r2] = ray.way
    return {source:[...ray.source], way:[-r2, r1]}
}

/** 返回一条新的 FreeRay，其浮点方向向量相对原射线旋转 180° */
export function rayAfterRotate180Free(ray:FreeRay):FreeRay{
    const [r1, r2] = ray.way
    return {source:[...ray.source], way:[-r1, -r2]}
}
