# 性能分析 lab（perfLab）

headless 渲染耗时剖析工作区：把真实存档整帧跑过 `mainCvsDispatcher`，
命令行输出各渲染步骤的 **冷首帧 / avg / min / max**。驱动与机制见
`aarc-core/src/tests/lab/perfLab.test.ts` / `perfLabDriver.ts`。

## 基本用法

1. 把待测存档（完整 save JSON）放进 `saves/`（如 `saves/my-map.json`，可多个，逐个出报告）；
2. 运行：

```bash
pnpm --filter aarc-core lab:perf        # 输出耗时表格
pnpm --filter aarc-core lab:perf:png    # 另把末帧落到 gallery/<name>.png 自证渲染未跑偏
```

报告每步的"冷首帧"列 = 缓存全冷的第一帧；"avg"列 = 稳态（缓存全命中）。
两列之差就是该步骤各级缓存（签名/memo/formalize/录制）的命中收益。

## 场景：怎么测各种情况

场景由环境变量组合，全部叠加在 `lab:perf` 命令上（cross-env 已在脚本内，直接前缀赋值）：

| 场景 | 命令 | 说明 |
| --- | --- | --- |
| 全量稳态（默认） | `pnpm --filter aarc-core lab:perf` | 缩小到全图；"avg"即"数据没变、视角没变"的编辑器稳态口径 |
| 放大到局部 | `PERF_LAB_VIEWPORT=0.375,0.172,0.5,0.345 pnpm --filter aarc-core lab:perf` | 视口=占全图比例（left,top,right,bottom，0..1）。线路省略、集群剔除按此真实生效；画布像素恒定（同编辑器），与全量对比即"放大省多少" |
| 编辑后重渲染 | `PERF_LAB_MUTATE=1 pnpm --filter aarc-core lab:perf` | 每次计时运行前把一个点的 pos 换引用微移，bust 签名/级联/formalize 缓存；数字即"改一个点后的整帧成本"（无冷列，每帧都重算） |
| **真实拖动全程** | `pnpm --filter aarc-core lab:perf:edit` | **驱动真实编辑管线**（fake div 事件表触发 envStore 的 mousedown/move/mouseup 监听）：move 段（原位 pos+snap+多选同步）+ active 画布（拖动中实时反馈，生产语义）+ up 段（含非 suppress 主渲染）+ undoPush 参考行（渲染 tic 外的帧成本）。环境变量：`PERF_LAB_EDIT_DRAGS/WARMUP`（默认 5/1）、`PERF_LAB_VIEWPORT/FRAME/DPR` |
| 局部+编辑 | `PERF_LAB_VIEWPORT=… PERF_LAB_MUTATE=1 pnpm --filter aarc-core lab:perf` | 最接近真实编辑操作的口径 |
| 冷启动分析 | 任意场景看"冷首帧"列 | 视口场景的冷首帧会显著高于稳态（缓存要全量建），这是加载/切档成本的近似 |
| 多次取样 | `PERF_LAB_RUNS=20 PERF_LAB_WARMUP=5 pnpm --filter aarc-core lab:perf` | 默认 5/2；抖动大或单帧毫秒级时加大 |
| 换窗口尺寸 | `PERF_LAB_FRAME=2560x1440 pnpm --filter aarc-core lab:perf` | 模拟的编辑器可视窗口（默认 1600x900）；画布块像素=窗口×分辨率比（默认 2），影响绘制量 |

示例（对比全量与放大）：

```bash
pnpm --filter aarc-core lab:perf
PERF_LAB_VIEWPORT=0.4,0.4,0.6,0.6 pnpm --filter aarc-core lab:perf
```

## 口径注意

- node 环境渲染，画布为 `@napi-rs/canvas`（已注册 CJK 字体），无 GPU/合成器开销，
  数值用于**相对比较**（步骤间、场景间、优化前后），不是浏览器实测值；
- 不加载图标/沙箱样式/自定义工具（node 无 fetch/Image 环境），相关开销不进报告；
- 纹理（pattern）正常渲染：`OffscreenCanvas` 已用 `@napi-rs/canvas` 垫最小实现
  （与样式 lab 同款），烘焙开销计入"线路"步骤；
- block 无 bleed（生产把视口外扩 `cvsRenderingBleed` 再剔除），视口边缘会少画一圈元素；
- 分步合计与整帧总计的差值为未插桩部分（帧准备/水印/工具锚点等）；
- `PERF_LAB_MUTATE` 只移动一个点：集群签名为全局逐位比对，一次失配即全量重建
  （poly 有几何缓存兜底），所以"变更"与"稳态"的差值反映的是**单点变更的增量成本**。

## 细化某一步的开销

报告的步骤粒度是 dispatcher 的各大块（地形/线路/点/集群/站名/标签）。要深入某一块，
在对应 worker 的 `renderAll*` 内部加同约定 tic/toc（`useTimeSpanClock`）——recorder 是
模块级的，新增记录自然进同一张聚合表，无需改驱动。
