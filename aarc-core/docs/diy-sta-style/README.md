# 自定义车站样式：渲染解耦设计方案

> 状态：第 6 节拆分步骤 1–5 已落地（2026-10-18，另含步骤 4 的录制适配器/回放器、
> 步骤 5 的注册表雏形，以及团级录制挂签名缓存）；沙箱样式宿主（第 5 节）已实施
> （2026-10-18 Batch C：校验器 + SandboxedStaStyle + config.staStyle 接线）。
> 目标读者：后续实现该功能的开发者。
>
> 本文档已拆分（2026-10-22）：顶部修订记录与已完成历史使命的 §6 拆分步骤、
> §7 开放问题归档至 [changelog.md](changelog.md)
>（后续实施记录追加到该文件）；§5 沙箱集成、§8 downplay 分析分别移至
> [sandbox.md](sandbox.md) 与
> [downplay.md](downplay.md)。主文档保留 §1–4
> 活规格；文末保留 §5–8 的标题锚点，代码注释中"第 5 节""8.3-2"等旧坐标
> 仍指向对应占位。
>
> 关联代码：`src/models/cvs/workers/pointCvsWorker.ts`、`src/models/cvs/workers/clusterCvsWorker.ts`、
> `src/models/cvs/dispatchers/mainCvsDispatcher.ts`、`src/models/cvs/dispatchers/activeCvsDispatcher.ts`
>
> 关联文档：[../diy-style-params/README.md](../diy-style-params/README.md)——
> 样式参数（style params）机制（2026-11-02 落地：声明/决议/UI，作者契约见
> [authoring/agent-brief.md](authoring/agent-brief.md) §8）；
> [leveled-chains.md](leveled-chains.md)——多粒度样式链级联（线路组/线路/
> 控制点，含 staStylePriority 同级竞争与传染性 spread）设计方案
> （2026-11-09：批次 A 数据模型 + 决议核心已落地，渲染接线/UI 未实施）。
> 公共机制（沙箱信任边界/recordCanvas/参数机制/资源通道/lab 与 demo 工作台）
> 的四类扩展总览见 [../diy/README.md](../diy/README.md)，创作公共契约见
> [../diy/authoring-common.md](../diy/authoring-common.md)；本文及以下同目录
> 文档是各机制的**权威详细文档**，被 diy-tag-style / diy-custom-tool 复用。

## 1. 背景与目标

目前"车站"的渲染由两个 worker 硬编码完成：

- `pointCvsWorker`：单个控制点的渲染——普通点（十字）与车站点（圆圈），含 active 态、
  远视距简化（FOB）、span 淡化配色、自动类型推断等逻辑。
- `clusterCvsWorker`：多站点贴合成的"换乘站团"渲染——把 cluster 转成多边形后按
  carpet / body / core 三层描边填充，含签名缓存、伪集群、视口剔除等逻辑。

要支持更多车站样式（包括用户用 JS 自定义的样式），需要把"**收集渲染所需信息**"与
"**把这些信息画出来**"解耦，并定义一个稳定的样式 API。约束条件：

1. **第一阶段拆分不得改变任何渲染行为**（像素级一致），现有测试
   （`src/tests/unit/cvs/pointCvsWorker.test.ts`、`clusterCvsWorker.test.ts`）必须全绿。
2. **自定义样式通过 `@aurouscia/sandbox-runner` 在沙箱中运行动态加载的 JS 模块**。
   该包只支持结构化克隆通信，**不能传入 `CanvasRenderingContext2D` 等 DOM 对象**，
   因此"把 ctx 传给沙箱直接绘制"不可行，必须采用"**沙箱产出绘制计划（纯数据），宿主回放到画布**"
   的架构（详见第 6 节）。
3. 渲染是每帧高频路径，沙箱交互次数必须受控（利用现有签名缓存，只在数据变化时与沙箱通信）。

## 2. 现状：车站渲染的数据流

### 2.1 主画布渲染顺序（`mainCvsDispatcher.ts:121-143`）

```
地形 carpet/body → 文字标签(sunken) → 线路 → renderAllPoints(点)
→ cluster carpet → 链接 carpet → cluster body → 链接 body
→ cluster core → 链接 core → cluster top → 站名 → 文字标签 → 水印
```

点与 cluster 被拆成多层交错绘制，是为了让"点链接（pointLink）"插在车站团的外缘与
内核之间。cluster 的槽位结构是所有样式都必须遵守的**渲染顺序协议**，拆分后必须保留
（否则行为改变）。（2026-10-27 起）样式可经 `clusterZOrder: 'under'` 声明把
"cluster 全部槽位 + 链接三层"整块垫到"线路 → 点"之前（块内槽位交错协议不变），
见 §4.1 样式接口。（2026-10-31 已实施）协议由三槽扩为四槽：新增
`cluster top` 槽在链接 core 之后回放（链接 core 之上、站名之下），专放须压过连线的
顶层标记；见 §4.1 `StaClusterLayeredCanvas`。

### 2.2 `pointCvsWorker.renderPoint`（`pointCvsWorker.ts:139`）

每个点渲染时实际依赖的信息：

| 类别 | 内容 | 来源 |
|------|------|------|
| 点自身 | `id`、`pos`、`dir`(vertical/incline)、`free`、`sta`(plain/sta) | `ControlPoint` |
| 尺寸 | `sizeRatio = getLinesDecidedPtSize(pt.id)` | saveStore |
| 所属线路 | 线路类型（是否"无车站线型"→自动改写 `pt.sta`）、锁定状态（全锁定的 plain 点不画）、是否线路族（决定圆圈描边色取 span 色） | saveStore |
| span 配色 | 相邻 span 的淡化状态与实际颜色（`getStaColorFromSpan`，`pointCvsWorker.ts:33`），同帧有结果缓存 | lineSpanStore / lineStateStore |
| 模式 | `active`（active 画布，尺寸 ×2.2/×1.6、颜色变黑）、`staOnly`（只画车站）、`noOmit`（导出时跳过视口剔除）、FOB 简化（视口面积比阈值，导出时关闭） | 调用参数 / renderOptionsStore / cvsFrameStore |
| 配置 | `ptBareSize`、`ptBareLineWidth`、`ptStaSize`、`ptStaLineWidth`、`ptStaFillColor`、`ptStaExchangeLineColor`、`bgColor`（十字的背景挖空层）；注意 `#999`/`#000`/`#ccc` 是写死的魔数，不是配置项 | configStore |

绘制图元只有两种：`drawCross`（十字，含 free 点双十字+空心）和 `arc`（圆圈 fill+stroke）。

### 2.3 `clusterCvsWorker`（`clusterCvsWorker.ts`）

- **数据准备** `getClustersRenderingData`：由 `staClusterStore` 的 cluster + 伪集群
  （"点连接"的 sta 端点，排除 dot 连接）+ cluster 型链接（`asIs` 直接取端点坐标）组成；
  全部点/链接的完整渲染信息参与**签名比较**（`signatureChanged`）：点的
  `id/pos/dir/sta/free/size` + 每条过点线路的 `id/type/locked/parent/基础色` +
  线内前后邻点 `id/pos`（2026-10-18 扩展，见 4.3 实施状态）及邻点 `dir/free`
  （2026-10-21 扩展，切线改取 formal 路径后邻点 dir/free 成为其输入），
  签名不变则整帧缓存复用，只做 O(cluster数) 视口剔除。
- **几何计算** `clustersToPolys`（`:239`）：非 free 点按 vertical/incline/最小面积三选一；
  free 点按两点特例 / 角平分线方向最小面积 / 垂直兜底；`ill`（退化多边形）画圆点兜底；
  结果按 cluster 级 cacheKey 缓存。
- **绘制** `renderClusters`（`:146`）：三层 + 透明模式（alpha 0.7）+ 链接标记（`#ccc` 细线），
  每层公式不同（如 carpet 层宽 `=(ptStaSize+ptStaLineWidth)*size*2`），层宽、颜色全部来自 config。

### 2.4 周边依赖（样式 API 的"隐性契约"）

车站渲染不止这两个 worker，以下逻辑读取了样式相关的几何/尺寸，自定义样式必须回喂这些信息：

- `staNameCvsWorker`：站名按 cluster 的 `maxStaSize` 缩放（`staNameCvsWorker.ts:60`）。
- `lockCvsWorker`：他人锁定对象的红叉按 `getLinesDecidedPtSize` 缩放。
- 视口剔除：`checkOmittable`（点）与 `isPolyOutsideView`（cluster）用 `ptStaSize*3` 与
  层宽公式做包围盒外扩——**样式实际尺寸变化时，剔除外扩必须由样式提供**。
- 命中测试：点的点击阈值来自 `config.clickPtThrs`，与 `ptStaSize` 无关，但视觉尺寸变大的
  自定义样式会出现"看得见点不中"，需要样式声明命中半径。
- SVG 导出：渲染经 `CvsContext` 封装（`src/models/cvs/common/cvsContext.ts`），底层可能是
  `svgcanvas`；任何绘制必须走 `CvsContext` API 才能兼容导出。

## 3. 需要提供给样式的信息（API 输入面汇总）

综合 2.2–2.4，样式渲染所需的**完整输入**：

**逐点信息（每个控制点一份）**

```ts
interface StaPointInfo {
    id: number
    pos: Coord                    // 逻辑坐标
    dir: ControlPointDir          // vertical / incline
    free: boolean                 // free 点（参与 cluster 的方向计算）
    sta: ControlPointSta          // plain / sta（渲染时可能被"无车站线型"自动改写）
    size: number                  // = getLinesDecidedPtSize
    relatedLines: {
        id: number                // 线路 id
        parent?: number           // 主线 id（支线指向主线；主线无此字段）。供线路族判定
                                 // （isLineFamily：所有线的 parent||id 相同）与主线查找
                                 // （find(l => !l.parent)），见 pointCvsWorker.ts:200
        type: LineType
        locked: boolean
        width?: number            // 线宽倍率（line.width，缺省按 1）；实际渲染线宽
                                 // = palette.lineWidth × (width || 1)，同 lineCvsWorker
        nameShort?: string        // 线路简称（Line.nameShort）；仅自定义车站样式消费，
                                 // 内置样式不使用（2026-10-23）
        staNumber?: string        // 本点在该线路上的车站编号（pt.staNumberPerLine
                                 // [lineId]，如"01""A-3"）；同站属于多条线路时可分别
                                 // 设置；仅自定义车站样式消费（2026-10-23）
        runningDir?: ControlPointRunningDir // 该线路在此点的运行方向：undefined/none=无方向；
                                 // forward=沿点索引增大方向，reverse=反向。default 逐线路
                                 // 按切线在点中心绘制尖三角形（端点用另一侧切线反向补齐；
                                 // sta 用对应线路的站点色，plain 用 bgColor）
        tangent?: {               // 该线在此点处的切线方向（单位向量，渲染路径上从该点
            prev?: Coord          // 指向前后相邻 formal 顶点的方向）：取 formal 点序列
            next?: Coord          // （含 justify/45° 折算的衍生拐点）的相邻顶点计算，
        }                         // 转角弧与两侧 formal 段相切、不影响方向，故与屏幕
                                  // 所见线条离开/进入该点的方向一致（非控制点弦方向，
                                  // 2026-10-21 修正）；线路端点或与相邻顶点重合时对应侧
                                  // 缺省（环线闭合点除外：prev 绕回取尾部段方向，两侧
                                  // 都有方向，2026-10-21 修复）。供样式画垂直于线路的
                                  // tick、沿线方向的装饰等；点在该线上出现多次时取第一
                                  // 次出现（同 indexOf 语义，环线闭合点按首次出现取
                                  // ptIdx=0 再由环线规则绕回 prev）。惰性 getter 闭包
                                  // 捕获收集时的 store 实例：info 脱离收集 pinia（头像/
                                  // 缩略图场景）后求值仍按收集时的存档计算（changelog
                                  // 2026-10-28）；求值副作用（全局 activePinia 重绑）
                                  // 见 changelog 2026-10-29
        color: {
            base: string          // 与 ref 同源的决议结果在签名时刻、未淡化状态下的快照
                                 // （即 getStaColorFromSpan 非淡化分支的取值，含 span 级
                                 // 实际色/colorPre，非裸 line.color）；供脚本计算/混色用，
                                 // 与 ref 每帧解析结果只差淡化一步
            ref: ColorRef         // 渲染用引用；回放器每帧解析，随 downplay 逐帧更新
                                 // 决议语义同 getStaColorFromSpan(line, ptId)：
                                 // 该点相邻 span 全淡化→淡化色，任一未淡化→原版色
        }
    }[]
    active: boolean               // 交互高亮态
    name?: string                 // 主站名（pt.name 原样）；未设置时缺省。供样式自绘
                                 // 站名配合 meta.noStaName 使用（2026-10-23）
    nameS?: string                // 副站名（pt.nameS 原样）；未设置时缺省（2026-10-23）
    nameP?: Coord                 // 站名相对位置（pt.nameP 原样）；未设置（自动定位）时缺省
    nameNormal?: Coord            // 站名法向（惰性计算）：nameP 归一化后吸附到最近的
                                 // "垂直于线路方向"单位向量——如线路方向向右、nameP [2,3]
                                 // 则得 [0,1]；线路方向取族内主线（无 parent 者，缺省首条）
                                 // 的 prev/next 切线，逐侧产生 ±perp 候选取与归一化 nameP
                                 // 点积最大者；nameP 缺省/零向量、或全部线路无切线时缺省。
                                 // 内部依赖 tangent；同为惰性 getter，同样闭包捕获收集时
                                 // 的 store 实例（changelog 2026-10-28；求值副作用见
                                 // 2026-10-29 条）
    inCluster?: boolean          // 是否属于某个真实渲染团（getStaClusters 成员；点链接
                                 // 伪集群/链接团端点不算）。false/未聚团时缺省（2026-10-23）。
                                 // 团内点的点级绘制通常应跳过站名类逻辑（交给 drawCluster
                                 // 统一画），据此外观区分
    inLinkCluster?: boolean      // 是否属于点链接生成的团级渲染单元（非 dot 链接端点：
                                 // 未聚团的成为单点"伪集群"、cluster 型链接端点组成为
                                 // "链接团"，均由 drawCluster 渲染）。与 inCluster 互补，
                                 // 点级站名类逻辑应同时看两者（2026-10-26）
}

// 颜色引用：StaCanvas 的 strokeStyle/fillStyle/addColorStop 同时接受字符串与 ColorRef
// clusterRule：样式声明的团级淡化聚合规则（仅团级录制有意义，点级决议无聚合问题）——
// 规则是静态样式语义，可进录制；淡化状态由回放器每帧按声明求值（2026-10-18 拍板，见 8.3-2）
type ClusterDownplayRule = 'all'   // 缺省。全成员点全淡化才淡化（视觉保守，default 用）
                         | 'any'   // 任一成员点全淡化即淡化（更敏感的观感）
                         | 'none'  // 永不淡化（现状行为）
type ColorRef = { $colorRef: 'line'; lineId: number; clusterRule?: ClusterDownplayRule; atPt?: number; side?: 'prev' | 'next' }
              | { $colorRef: 'palette'; key: PaletteKey; clusterRule?: ClusterDownplayRule }
// atPt（仅 line ref，2026-10-20 已实施）：团级录制中按指定成员点位置做点级决议
// （即借用该成员点的点级决议结果），clusterRule 不参与；点级录制中按指定点位置决议。
// atPt 非团成员/不在该线路上时回退常规团级聚合。供"团内空间差异化淡化"
// （团的一侧淡化一侧不淡化）类样式使用，见 8.3-2 末条
// side（仅 line ref，2026-10-22 已实施）：按该点指定侧的相邻 span 单独决议
// （prev=点序列索引更小的一侧/next=索引更大的一侧，与 relatedLines[].tangent 同向），
// 端点缺该侧 span 时回退常规决议。供"交界处两侧淡化状态不同"的方向差异化渲染，
// 见 8.3-2 方向扩展
```

> **颜色引用解析规则（按录制单元逐单元决议）**：回放器解析引用时，以当前回放的这份
> 录制所属的点/团为决议上下文——
>
> - **点级录制中的 `{ $colorRef: 'line', lineId }`**：按该点位置决议
>   （`getStaColorFromSpan(line, ptId)` 语义：该点相邻 span 全淡化→淡化色，
>   任一未淡化→未淡化 span 实际色）。该线不经过当前点时回退为该线整体实际色
>   （`getLineActualColor` 语义，与团级"无成员点"回退对齐；再失败兜底
>   `palette.mark`）。
> - **团级录制中的 line ref**：团没有单点位置，对团内属于该线的成员点逐点按点级
>   规则判定后，按 ref 声明的 `clusterRule` 聚合（缺省 `'all'`）：`'all'` 全部淡化→
>   淡化色、任一未淡化→原版色；`'any'` 任一全淡化→淡化色；`'none'` 恒原版色。
>   团内无该线成员点时回退为该线整体实际色（`getLineActualColor` 语义）。
>   （2026-10-18 已实施：团级解析器按本规则（含 `clusterRule`）实现，
>   见 `clusterCvsWorker.ts` 模块级 `createClusterPaintResolver`，导出供单测直接
>   断言聚合规则。）
> - **line ref 带 `atPt`**（2026-10-20 已实施）：命中团内该成员点时按该点位置做点级
>   决议（即借用该成员点的点级决议结果），`clusterRule` 不参与；atPt 非团成员或
>   不在该线路上时回退上一条的常规聚合。点级录制中的 atPt 按指定点位置决议。
> - **line ref 带 `side`**（2026-10-22 已实施）：按该点指定侧（`'prev'`=点序列
>   索引更小的一侧、`'next'`=索引更大的一侧，与 `relatedLines[].tangent` 同向）
>   的相邻 span 单独决议——点级录制直接取该侧 span 的实际色；团级录制对团内该线
>   成员点逐点按该侧 span 判定后按 `clusterRule` 聚合；与 `atPt` 叠加时按 atPt 点
>   的该侧 span 做点级决议（`clusterRule` 不参与）。线路端点缺该侧 span 或线路无
>   span 结构时回退常规（无 side）决议。配合 `tangent` 可实现"交界处两侧各自跟随
>   本侧淡化状态"的方向差异化渲染（见 8.3-2 方向扩展）。
> - **`{ $colorRef: 'palette', key }`**：取 palette[key] 当前值，若该录制单元的
>   淡化决议成立则应用 `colorProcDownplay.convert`——团级按 ref 声明的
>   `clusterRule` 对全体成员点聚合（缺省 `'all'`，规则含义见 8.3-2）；点级第一版
>   决议恒不成立（维持现状：`#999` 标记与 `ptStaFillColor` 填充不随淡化变，
>   见 8.4-2）。
> - 需要"挖空/擦除"语义时（如十字的背景层）应直接录字符串色值而非 palette ref，
>   避免被淡化映射改色。

**逐 cluster 信息（每个渲染团一份）**

```ts
interface StaClusterInfo {
    pts: StaPointInfo[]           // 含伪集群（单点）与 asIs 链接点；成员线路色与
                                 // 切线方向（relatedLines[].tangent）经 pts 可得
    outline: Coord[]              // 团轮廓多边形顶点，宿主按 clustersToPolys 规则算好
                                 // （vert/inc/最小面积/角平分线；asIs 链接团为端点坐标）。
                                 // 开放问题 2 已拍板为宿主计算，样式不自算几何
    maxStaSize: number
    isFromLink: boolean           // 链接产生的团（画链接标记）
    bbox: [number, number, number, number]  // 成员点包围盒 [minX, minY, maxX, maxY]
                                 // （成员点 pos 的 min/max，不含 staSize 外扩）
    ill: boolean                  // 几何退化（全部点重合，outline 不可用）；退化形态的
                                 // 画法由样式负责，default 样式按现状以圆点兜底
                                 // （半径 = 层宽/2，见 clusterCvsWorker.ts:177-181）
}
```

**逐 pointLink 信息（每条点连接一份；2026-10-23 输入面）**

```ts
interface StaLinkInfo {
    endIds: [number, number]      // 端点 id（存档顺序；稳定身份标识供宿主缓存 key，不进签名）
    pts: [Coord, Coord]           // 端点坐标（渲染时刻 pos 快照，进签名）
    type: ControlPointLinkType    // fat=粗换乘通道/thin=细连接线/dot、dotCover=点状
                                 // （端点收缩+虚线）/cluster=链接团（虚线本体走本接口；
                                 // 团的轮廓与 linkMark 另走 drawCluster）
    sizeRatio: number            // 尺寸倍率 = 两端"所属团内最大 ptSize"的较小值
    staEnds: [boolean, boolean]  // 端点是否 sta 类型（收缩语义用）
    endSizes: [number, number]   // 各端点"所属团内最大 ptSize"（收缩按各端自身尺寸）
    active: boolean              // 任一端 active（拖动中）；不进签名，当帧 default 兜底
                                 // 且不积累录制请求（同点级 active 语义）
}
// 链接颜色不用新 palette 字段：bg=carpet 挖空/exchange=body 描边/staFill=core 填充，
// 宽度用 staLineWidth/staSize（default 样式即按此对应，样式自绘时观感一致）
```

**帧级上下文（每次渲染调用传入）**

```ts
interface StaRenderFrameContext {
    exporting: boolean            // 导出模式：关闭 FOB 简化与视口剔除
    transparentMode: boolean      // cluster 当前是正常三层还是透明单遍模式
    // 注：无 fobSimplified 字段——FOB 简化由宿主负责（见 4.1 要点"FOB"），样式不感知
    palette: {                    // 环境色板：现状用到的颜色全部由此传入（含原写死的魔数）
        bg: string                // 挖空/擦除色（config.bgColor）。default 用作：十字背景层、
                                 // 非线路族 sta 点描边的底圆、团 carpet 层描边（普通模式）、
                                 // 行驶箭头底色、链接 carpet 槽。挖空不参与淡化——default 以
                                 // 字符串色值录入而非 palette ref（见本节 ColorRef 注）
        mark: string              // 默认标记灰 '#999'（原写死）。default 用作 plain/free 十字；
                                 // 也是 line ref 解析失败与链接回退线路色时的兜底色
        markActive: string        // active 态 '#000'（原写死）。default 用作 active 点十字与
                                 // sta 点描边（active 尺寸 ×2.2/×1.6）
        staFill: string           // 车站填充色（config.ptStaFillColor）。default 用作 sta 点圆
                                 // 填充、团 core 层描边+填充、链接 core 槽
        exchange: string          // 换乘描边色（config.ptStaExchangeLineColor）。default 用作
                                 // 单点换乘站描边（非线路族 sta 分支）、团 body 层描边
                                 // （透明模式为 carpet 单遍、alpha 0.7）、链接
                                 // body 槽（fat/thin/dot 全系）
        linkMark: string          // 链接标记 '#ccc'（原写死）。default 用作 isFromLink 团的
                                 // linkMark 槽描边
        staSize: number           // config.ptStaSize
        staLineWidth: number      // config.ptStaLineWidth
        bareSize: number          // config.ptBareSize
        bareLineWidth: number     // config.ptBareLineWidth
        lineWidth: number         // config.lineWidth 线路基准宽（线路实际线宽
                                 // = lineWidth × (relatedLines[].width || 1)）
        nameFont: {              // 主站名渲染字体（config.staName*，2026-10-23 起传入；
                                 // 与 staNameCvsWorker 取值同源）：fontSize 为基准
                                 // 字号（逻辑单位，实际渲染 = 基准 × 点/团倍率链，
                                 // 推导公式宿主未公开，样式按 info.size 等近似），
                                 // font/weight/style 空串 = 浏览器默认，color = 站名色
            fontSize: number
            font?: string
            weight?: string
            style?: string
            color: string
        }
        nameSubFont: { /* 同 nameFont，config.staNameSub*（副站名） */ }
        // ...其余 config 键按需补充
    }
}
```

> **颜色双形态说明**（2026-10-16 设计修订，替代早期 `resolvedColor` 单字段方案）：
> 样式可能想把点相关线路的颜色全部用上（分段圆环、双色描边等），也可能只用"某种
> 灰色"——这两类需求分别由 per-line `color.ref` 与 `palette.mark` 满足。淡化处理
> 在信息收集阶段按"每条线路 × 该点位置"各自决议（A 全淡化给淡化色、B 一侧淡化
> 给原版色，见第 8.3 节）；决议结果不烘焙进录制，而是以 `ColorRef` 进录制、由
> 回放器每帧解析（约束 7）。脚本用 `color.base` 计算出的颜色不随淡化更新，属于
> 文档化的显式局限（与写死颜色同级）。第一版不支持"点内空间渐变插值"
> （如圆上一侧淡化一侧不淡化的过渡），需要过渡的样式只能用 base 色近似。

> **切线方向的签名影响**：`tangent` 由渲染路径（formal 点）派生，其输入（邻点的
> pos/dir/free，经 justify 间接涉及再下一点）可能不在本点/本团内（线路可延伸很远）。
> 因此录制签名的输入必须覆盖这些来源，否则邻点变化时点/团录制过期而不重录。
> **2026-10-18 已实施（团级）**：`signatureChanged` 对团内点与非 dot 链接端点逐点
> 写入每条过点线路的前后邻点 `id/pos`，`clusterPolyCache` 的 key 同步纳入 free 点
> 邻点位置（修掉邻点移动的过期命中）。
> **2026-10-21 已实施（点级）**：`stripPointInfo` 把 `tangent` 摊平进沙箱 payload 与
> 点级录制 stamp，切线变化即 stamp 失配重录（见顶部修订记录）。
> **2026-10-21 团级签名同步扩展**：切线改取 formal 路径后，邻点的 `dir/free` 也是其
> 输入，`signatureChanged` 邻点项已补；justify 的两段外间接影响（`illPosedSegJustify`
> 引用相邻段矫正病态段）未入签名，属已接受的边缘局限。团级几何
> （`outline`）本就由宿主计算并受此签名保护，扩展签名后两者一并正确。

**样式反向需要提供的信息（API 输出面，宿主消费）**

| 信息 | 用途 |
|------|------|
| 每层的几何（多边形顶点 / 圆心半径 / 十字参数） | 宿主绘制与 SVG 导出 |
| 每层描边宽、颜色、填充色、alpha | 宿主绘制 |
| 团的 `bbox` 外扩 padding | 视口剔除（`getClusterOmitPadding` 语义） |
| 点的外扩半径 | `checkOmittable` 语义 |
| 命中半径（点击测试） | 替代 `clickPtThrs` 的固定值 |
| 站名参考尺寸 | `staNameCvsWorker` 缩放 |
| 站名渲染开关（`noStaName`，2026-10-23 已接线；2026-10-26 修订编辑器内语义） | 样式自绘站名时要求宿主不渲染站名：`staNameCvsWorker` 按点级 meta 判定，导出时整段跳过；编辑器内以 0.4 不透明度渲染（便于定位/拖动编辑） |
| 引导线渲染开关（`noLeader`，2026-10-31 已实施） | 样式声明宿主不画本单元的站名引导线（引线）：`staNameCvsWorker` 在 drawLeader 判定前置否决，**编辑器与导出均不画**（不做 noStaName 那样的编辑器 0.4 半透明——引导线不是编辑抓手，站名文字仍在、可定位/拖动）。与 `ControlPoint.noLeader` 三态正交：用户设置维持原判定，样式声明只能 suppress、不能强制画。供样式自绘引导线（drawPoint + `info.nameP`，注意点层层级）时去掉宿主引线；`noStaName` 本就连带抑制引线，本字段填的空隙是"保留宿主站名文字、仅去/换引导线" |
| 团+连线叠放次序（`clusterZOrder`，2026-10-27 已实施） | 样式级静态声明（register 的样式对象字段，随 styleMeta 握手传达，**非逐单元 meta**）：`'under'` 时 `renderMainCvs` 把"cluster 三层 + 链接三层"整体垫到"线路 + 点"之下；缺省/`'over'` 维持现状盖顶。样式链取链上第一个声明者的值 |

## 4. API 设计

### 4.1 核心抽象：录制式 ctx（StaCanvas）+ 宿主回放

样式作者面对的不是数据 schema，而是一个**受限 canvas 2D 子集的假 ctx**（代号
StaCanvas）。沙箱内代码像平常一样 `ctx.beginPath(); ctx.arc(...); ctx.fill()`，
所有方法调用与属性赋值被录制为指令列表；脚本一次性画完后，指令列表经结构化克隆
返回宿主，宿主**按序原样回放**到真实画布（经 `CvsContext`）。

**与声明式 plan 的等价性**：录制回放是 plan 的命令式形态。verbatim 按序回放天然
解决 ctx 的有状态性问题——`fillStyle`/`lineWidth`/`globalAlpha` 的赋值也是录制的
一部分，回放执行同一序列，状态演化完全一致。选择录制式而非声明式作为作者侧 API
的评估结论：样式作者零学习成本（就是 canvas API）；内置样式与沙箱样式可共用同一
份绘制代码（见下方双适配器）；代价是录制结果无语义、校验只能做允许名单+参数
检查，可接受。

**必须满足的约束**：

1. **录制单元 = 每个点 / 每个团**，不允许一帧一整张。宿主需要逐点/逐团粒度做
   视口剔除、混合样式（同一存档不同点可用不同样式）、active 单点重绘。
2. **录制只在数据签名变化时发生**（缓存挂在现有 `signatureChanged` 旁），回放是
   宿主本地同步操作。否则渲染管线被迫异步化——现 `renderMainCvs` 全程同步，
   undo 压栈、协作 op 捕获都在渲染后同步执行。
3. **StaCanvas = `CvsContext` 现有能力集的显式子集**：beginPath/moveTo/lineTo/arc/
   quadraticCurveTo/bezierCurveTo/arcTo/ellipse/roundRect/
   closePath/fill/stroke/strokeRect/fillRect/setLineDash/fillText/strokeText/
   save/restore/translate/rotate/scale（变换，2026-12-08；scale 2026-12-09）/
   createLinearGradient/createRadialGradient/createPattern（data URL 形态）
   及属性 fillStyle/strokeStyle/lineWidth/globalAlpha/lineJoin/lineCap/font/
   textAlign/textBaseline 等。
   （2026-10-18 实施状态：第一阶段落地的子集**不含 drawImage/createLinearGradient**，
   句柄间接机制（约束 5）当时属沙箱阶段待办。）
   （2026-10-23 实施状态：文本绘制已扩两侧——fillText/strokeText 及 font
   （`{ fontSize, font?, weight?, style? }`，fontSize 逻辑单位、回放时乘缩放）/
   textAlign/textBaseline。`measureText` 不进子集：沙箱内无真实画布可测量，
   样式用 textAlign/textBaseline 做锚定；CvsContext.measureText 仅宿主侧可用。）
   （2026-10-27 实施状态：曲线族已扩两侧——quadraticCurveTo/bezierCurveTo/
   arcTo/ellipse/roundRect（radii 数值或 4 元组），CvsContext 与 StaCanvas 子集/
   录制/回放/校验器/prelude 同步落地，svgcanvas 五方法齐全故 SVG 导出兼容；
   校验器反例测试见 sandboxStaStyle"曲线族指令"。同日 drawImage/渐变扩两侧，
   见约束 5 实施状态。）
   （2026-12-08 实施状态：变换指令 save/restore/translate/rotate 已扩两侧——
   svgcanvas 四方法齐全故 SVG 导出兼容；坐标语义修订为"当前变换下的逻辑
   坐标"；校验器强制 save/restore 配对平衡（前缀深度 ≥0、结尾归 0、嵌套
   ≤32）；`shiftRecInstructions` 随协议获得 translate 重写为 O(1) 前缀注入。
   2026-12-09 追加 scale（真实需求 = 标签左右镜像），svgcanvas 同样齐全。
   设计/性能/兼容性论证见 `docs/diy/record-transform.md`。）
   clip/globalCompositeOperation 等**不进子集**——
   回放目标 `CvsContext` 背后是 svgcanvas（要兼容 SVG 导出），每扩一个操作需同步
   实现两侧。若假 ctx 假装支持全量 canvas API，作者会写出回放时才炸的操作，
   错误时机更差。
4. **状态隔离**：recorder 每次从固定初始状态开始；回放器以 save/restore 包裹且
   结束后恢复，避免样式状态泄漏到线路/标签绘制。（2026-10-18 已实施：
   `replayStaInstructions` 整体 save/restore + try/finally，空指令列表跳过；
   执行适配器路径在 worker 调用点包裹。下游 worker 均自设所需状态，像素不变，
   特征测试以 `wrapped()` 断言隔离边界。）
5. **渐变/pattern 句柄间接**：recorder/沙箱 prelude 的 `createLinearGradient`/
   `createRadialGradient` 返回录制句柄（`$gradientRef` id + `addColorStop`），
   创建与色标录为 `gradient`/`gradientStop` 指令，`fillStyle/strokeStyle` 录
   `{ $gradientRef: id }` 引用；回放器按 id 重建宿主真实渐变对象，stop 颜色
   逐帧解析（ColorRef 可用）。（2026-10-27 已实施：线性/径向/pattern 落地。
   pattern 句柄与传输同形——直接以 `{ $patternRef: id }` 标记进出录制，
   录为 `pattern` 指令（data URL + 重复方式），图片解码/未就绪语义与 drawImage
   一致；`drawImage` 实际采用**data URL 字符串**方案而非 ImageBitmap——
   录制收 `data:image/*;base64`（校验器限 256KB），宿主 imgCache 按 URL 缓存
   解码，未就绪跳过、就绪后经 onStaImageReady bump recVersion 重绘补回。）
6. **绘制不得依赖帧状态**：脚本只在数据签名变化时执行，结果随签名缓存。使用
   `Date.now()`/`Math.random()` 之类会让渲染结果"冻结"，需文档明确。同理，
   **会随时间变化的颜色（downplay 淡化色）不得以烘焙值进录制**——见约束 7。
7. **淡化色走引用不走烘焙值**：downplay 状态由渲染选项（时间/强调）派生，变化
   频率远高于几何签名（动画导出逐帧变时间）。录制里颜色一律以语义引用表达
   （`{ $colorRef: 'line', lineId }` / `{ $colorRef: 'palette', key }`，见第 3、8 节），
   回放器每帧解析为当时实际色；
   样式若显式写死具体颜色或用 `color.base` 快照计算，则自行承担"淡化状态变化不
   跟随"的局限（需文档说明）。

**样式接口（宿主侧注册表条目）**：

```ts
// ===== 帧级上下文（随每次绘制请求传入）=====
interface StaRenderFrameContext {
    exporting: boolean            // 导出模式：关闭 FOB 简化与视口剔除
    transparentMode: boolean      // cluster 当前是正常三层还是透明单遍模式
    // 无 fobSimplified：FOB 由宿主负责（见下方要点），样式不感知
    palette: { /* 环境色板，见第 3 节 StaRenderFrameContext */ }
}

// ===== StaCanvas：受限 canvas 2D 子集（沙箱内为录制实现，宿主内置样式为直连实现）=====
// 方法/属性清单见约束 3；所有坐标为当前变换下的逻辑坐标（变换指令见约束 3，2026-12-08）
interface StaClusterLayeredCanvas {
    carpet: StaCanvas             // 槽位协议：链接层插在槽位之间
    body: StaCanvas
    core: StaCanvas
    linkMark?: StaCanvas          // isFromLink 的团的附加标记槽（随 core 同 pass 回放）
    top: StaCanvas               // 顶层标记槽（2026-10-31 已实施）：在链接
                                 // core 之后回放（链接 core 之上、站名之下），无交错语义、
                                 // 恒居"团+链接"块顶部，专放须压过连线的顶层标记——
                                 // default 的运行方向箭头自 core 槽移入此处；旧样式不画
                                 // = 空 = 委托 default，零修改自动获得"箭头不再被链接
                                 // core 盖住"的修复
}

// ===== 样式反向契约：命中与剔除信息无法从录制推导，独立声明（见 3 节表格）=====
interface StaMeta {
    hitRadius?: number            // 点击命中半径
    omitPadding?: number          // 视口剔除外扩
    nameSize?: number             // 站名缩放参考尺寸倍率，语义同 maxStaSize
                                 // （staNameCvsWorker 的 ptRadius = nameSize × config.ptStaSize）；
                                 // 缺省沿用现状：cluster 内 max(getLinesDecidedPtSize)
    noStaName?: boolean           // 要求宿主不渲染本单元站名（2026-10-23）：
                                 // true 时导出中 staNameCvsWorker 跳过该点站名（含 FOB
                                 // 糊弄块与引线），并按"无站名"语义清除已登记的
                                 // 命中包围盒；编辑器内（非导出）以 0.4 不透明度照常
                                 // 渲染、包围盒照常登记（2026-10-26 修订，便于用户
                                 // 定位/拖动编辑）。供样式自绘站名（fillText/strokeText +
                                 // info.name/nameS）时使用；宿主按点级 info 询问
                                 // meta（团成员与未聚类点同一判定）
    noLeader?: boolean           // 要求宿主不渲染本单元站名引导线（2026-10-31）：
                                 // true 时 staNameCvsWorker 的
                                 // drawLeader 判定前置否决，编辑器与导出均不画
                                 // （不同于 noStaName 的编辑器 0.4 半透明：引导线非
                                 // 编辑抓手，站名文字仍在、可定位/拖动）。与
                                 // ControlPoint.noLeader 三态正交——用户设置维持原
                                 // 判定，样式声明只能 suppress、不能强制画；两者
                                 // 任一为"无"即不画。供样式自绘引导线（drawPoint +
                                 // info.nameP，注意点层层级）时去除宿主引线
}

interface StationStyle {
    id: string                    // 'default' 或自定义 id
    displayName: string
    /** 团+连线的叠放次序（可选静态声明，2026-10-27）：'under' = 垫在"线路+车站"
        之下（团/链槽位交错协议不变，整块移到线路、点之前）；缺省/'over' = 现状
        盖顶。帧全局语义，不随 meta()/录制变化；样式链取链上第一个声明者的值。
        沙箱样式在 register 的样式对象上声明，随 styleMeta 握手传达 */
    clusterZOrder?: 'over' | 'under'
    /** 每个点一份录制，签名变化时批量调用 */
    drawPoint(info: StaPointInfo, ctx: StaCanvas, frame: StaRenderFrameContext): void
    /** 每个团一份录制（carpet/body/core/top 四槽 + linkMark 附加槽；top 槽 2026-10-31
        新增），签名变化时批量调用 */
    drawCluster(info: StaClusterInfo, ctx: StaClusterLayeredCanvas, frame: StaRenderFrameContext): void
    /** 每条 pointLink 一份录制（三槽 carpet/body/core），签名变化时批量调用。
        可选（2026-10-23）——不提供或某槽一笔不画即委托宿主默认绘制（空=默认，
        同点/团语义）；default 实现为原 pointLinkCvsWorker.renderLink 的逐行移植 */
    drawLink?(info: StaLinkInfo, layers: StaLinkLayeredCanvas, frame: StaRenderFrameContext): void
    meta(info: StaPointInfo | StaClusterInfo): StaMeta
}
```

**内部缓存/传输格式**：指令数组（display list），如
`{ op: 'call', m: 'arc', args: [x, y, r, 0, 6.2832] }` /
`{ op: 'set', p: 'fillStyle', v: '#ffffff' }` / 渐变句柄操作。
校验规则：操作名必须落在 StaCanvas 允许名单内，数值参数必须有限（拒绝
NaN/Infinity），指令条数设上限（防恶意/失控脚本撑爆内存）。

**双适配器，同一份样式代码**：

- **执行适配器**：把 StaCanvas 调用同步桥到 `CvsContext`，零录制开销。内置
  `default` 样式的**点级路径**用它——即现有逻辑搬入 `drawPoint` 后逐像素行为不变，
  也回答了第 6 节"如何逐像素对照"的问题。
- **录制适配器**：录指令。沙箱样式用它；录制结果回宿主后由回放器消费。
  **团级路径的内置样式同样走录制+回放**（2026-10-18 实施修订）：三槽协议要求
  链接层插在 carpet/body/core 三个独立 pass 之间，直连执行无法把一次
  `drawCluster` 的输出拆到三个 pass，必须按槽缓冲指令、各 pass 回放对应槽位。

要点说明：

- **槽位分层是协议，不是实现细节**：自定义样式可以只画 `body` 槽，但槽位语义
  （被链接层插在哪两层之间）不能变，否则与 `renderAllLinks` 的交错顺序失配。
  （2026-10-31 已实施）协议由三槽扩为四槽：`top` 槽在链接 core 之后
  回放，无交错语义、恒居"团+链接"块顶部。
- **部分自绘与委托 default（2026-10-22 已实施）**：样式可以只实现部分渲染，
  剩余部分归 default——**"空着 = 默认"是基本约定**：对某个点/团的某个槽
  一笔不画（空录制）即委托 default 渲染该单元/槽，无需任何声明；也可显式
  `return 'default'`（整个单元）或 `layers.<槽>.deferToDefault()`（单个槽，
  用于"画了又反悔"）。想真正"不画"（隐藏某单元/槽）必须显式
  `return 'none'` / `layers.<槽>.drawNothing()`（显式不画优先于空归一）。
  epilogue 把空录制与显式委托统一归一为单元素 `{ op:'defer' }` 指令（校验器
  仅放行其单独成组），宿主命中时以 default 补画（非 defer 槽传 noop 画布，
  default 内容不会混入自定义槽）。如此未来新增渲染对象/槽位时，不知晓它们的
  旧样式自动获得默认渲染而非让它们消失；作者疏忽的空分支也只退化为默认样式。
  反向代价：只想画 body、**不要** carpet/core 的默认挖空/填充时，必须对这两个
  槽显式 `drawNothing()`。`drawPoint`/`drawCluster` 两个方法本身仍必须提供
  （epilogue 握手检查）——只自绘一类的样式另一类留空函数体即可（= 全部委托）。
  委托/不画只作用于绘制：`meta()` 如提供仍照常生效。
- **active 高频路径**：active 画布每若干毫秒重绘单点，走沙箱逐帧往返代价高。
  建议 active 态的重绘由宿主本地完成——default 样式内置实现；自定义样式用其
  录制的点结果 + active 标记由宿主兜底处理（可能不完美，但保证可用）。
- **FOB 由宿主负责，样式不感知**（2026-10-16 修订）：FOB 判定依赖视口面积，是
  帧级状态，而绘制只在签名变化时发生——把 fobSimplified 传入绘制请求会把签名
  那一刻的 fob 状态冻结进录制（缩放不触发重录，简版几何过期）。因此 FOB 逻辑
  整体留在宿主侧：渲染循环在"信息收集之后、样式调用之前"逐点判定，生效时宿主
  直接画兜底实心圆（`palette.staFill`，半径 = `palette.staSize * size`），plain
  点跳过，active 永不简化，导出时关闭——与现状逐像素一致。自定义样式在 fob
  生效期统一显示兜底圆点（触发时已小到看不清样式细节）。未来若某样式需在远视
  距保持特殊形态，可在 `meta` 加 opt-out 扩展位（第二版）。
- **红利**：worker 内有 `OffscreenCanvas`，沙箱脚本可用它做样式自预览/缩略图，
  无需协议往返。

### 4.2 样式注册与选择

- 宿主侧维护 `staStyleRegistry: Map<string, StationStyle>`，`default` 永驻（内置实现，
  即现有逻辑逐行搬移，见第 6 节）。
- **样式选择粒度**：建议两层——
  - 存档级默认：`config.staStyleChain: string[]` 样式链（2026-10-24 起，见 4.4；
    原 `config.staStyle` 单样式字段已于同日随样式链上线移除），worker 经
    `getActiveStaStyle()`（chain.ts）取用。
  - 点级覆盖：在 `ControlPoint` 上新增可选 `staStyle?: string`。用 **string 而非扩枚举**：
    用户自定义样式以名字标识，避免与未来的内置枚举值冲突；未知 id 回退存档级默认，
    保证旧存档/协作对端数据兼容。该字段会进入协作 diff 与存档，需评估对
    `AARC.Diff` 的影响（普通新增字段，预期无碍）。**（二期，本批未做）**
- **多粒度级联（2026-11-09 起已实施，见 [leveled-chains.md](leveled-chains.md)）**：
  上两条的"存档级 + 点级"两层设想已扩展为"**点 → 线路 → 线路组 → 全局 →
  内置 default**"的多粒度级联——点/线/组各自可设样式链（含作用域与传染性），
  渲染单元未被本级接管时顺延上级；参数值同样分层（点 ?? 线 ?? 组 ?? 全局 ??
  声明默认）。本文件的"样式链"（4.4）即级联的全局级，语义不变。

### 4.3 渲染时序

```
数据签名变化 ──→ 宿主收集 StaPointInfo/StaClusterInfo
                    │
        ┌───────────┴────────────┐
        │ 内置样式                │ 沙箱样式
        ▼                        ▼
   执行适配器直画 CvsContext   批量 invoke：全部点/团的 info
        │                     一次 postMessage 往返，返回全部录制结果
        │                        │
        └───────────┬────────────┘
                    ▼
              缓存录制结果（挂在现有签名缓存旁）
                    │
每帧渲染 ──→ 逐点/逐团视口剔除（用 meta 的 omitPadding/bbox）
             → 宿主回放器按 carpet/body/core/top 各槽 replay 到 CvsContext
               （top 槽 2026-10-31 已实施）
```

回放器是唯一允许接触 `CvsContext` 的组件，天然兼容 SVG 导出；save/restore 与
`globalAlpha` 等状态恢复由回放器负责（对应现有 `ctx.globalAlpha = 0.7` 分支）。

> **第一阶段实施状态（2026-10-18 已接入）**：团级三槽录制已挂签名缓存——录制结果
> 存于 `ClusterPoly.rec`，随 poly 对象复用 `signatureChanged`/`clusterPolyCache` 的
> 生命周期，每帧每 pass 仅回放不重录。重录触发 = 签名变化（重建 polysCache 并统一
> 作废旧 rec）∨ 录制指纹变化（palette + transparentMode + exporting——bg 挖空色与
> 各尺寸以烘焙值进录制、transparentMode 改变 `drawCluster` 分支，见
> `ensureClusterRecordings`）。样式选择接入后 style id 须并入指纹。
> **签名范围已扩展（2026-10-18）**：签名不再是纯几何的，已覆盖沙箱样式会消费的
> 全部录制输入——点的 `id/pos/dir/sta/free/size`、每条过点线路的
> `id/type/locked/parent/基础色（colorPre 已解析，预设色定义变化亦触发）/nameShort/`
> `staNumber（按线路）`、线内前后邻点 `id/pos`（切线方向与 free 团方向的输入，同时修掉 `clusterPolyCache`
> 对邻点移动的过期命中；2026-10-21 邻点项补 `dir/free`，切线改取 formal 路径后
> 二者亦为其输入）。签名变化时几何缓存命中的 poly 也会作废旧录制重录。
> 点级路径走执行适配器直画，无缓存问题。

### 4.4 样式链（多样式依次接管，2026-10-24 实施）

车站样式选择为有序样式链（`config.staStyleChain: string[]`）：每个单元
（一个点 / 团的一个槽 / 链接的一个槽）由链上第一个"认领"它的样式渲染，
不画的单元沿链下传，链尾始终由内置 default 兜底。

- **委托语义 = 既有部分自绘协议的复用**：沙箱样式录制为空 / 槽级 `deferToDefault()`
  / `return 'default'` → 不认领，交给链中下一个（解析时经
  `SandboxedStaStyle.setDeferTarget` 重接，链尾接 defaultStaStyle）；显式
  `none` / `drawNothing()` → 认领"画空"并**截断链**（后续样式不再被问）。
- **miss 当帧兜底也沿链**：录制未到达的帧，沙箱样式按 deferTarget 画下一个
  （而非直接 default），链尾才落 default——首帧即可见链上后续样式的内容。
- **链式 meta**：点级 meta 取第一个认领该点的子样式的 meta（content 与 none 都
  算认领）；沙箱样式经 `peekPointClaim(info)` 按录制缓存判定（'content'/'none'/
  'defer'/'unknown' 四态，'unknown' = 录制未到达或签名已变，回 `{}` 不抑制站名）。
  非沙箱的内置样式入链没有认领探针，一律按 'unknown' 处理（其 meta 不参与）。
  团级 meta 取链首（`staNameCvsWorker` 只问点级）。
- **解析与退化**：`resolveStaStyleChain(chain?)`——链为空 = 全部由内置 default
  绘制；遇未注册 id / `'default'` 截断解析；重复 id 跳过（否则同一样式的
  deferTarget 自接，defer 时无限递归）；0 个有效子样式 → default，1 个 → 该样式，
  多个 → `StaStyleChain`（id 拼接、recVersion 求和）。worker 每帧经
  `getActiveStaStyle()` 取用并即时重接 wiring。
- **单元类别作用域（2026-11-04 已实施，`config.staStyleChainScopes`）**：链上
  每个样式可勾选其认领的单元类别——单线站 / 单点换乘站 / 车站团 / 车站团成员，
  全默认勾选；取消勾选的类别按 defer 语义顺延给链上下一样式（绘制与 meta 一并
  顺延）。点级按 `inCluster`（→ 车站团成员）与线路族数（`parent||id` 去重）
  分类，plain 点不受约束；团级三类单元（真实团、伪集群、asIs 链接团）与
  pointLink 统一归"车站团"。实现为解析期包装器 `ScopedStaStyle`
  （`staStyle/scope.ts`，全勾选时不包装、零开销）：逐调用判定并转发到链上下一
  个（`next` 接线，链尾 default）；内层沙箱样式的 deferTarget 指向下一包装器，
  样式自身 defer 同样经下游作用域过滤。团级与链接录制指纹并入作用域配置。
- **限制**：链内非沙箱的内置样式（目前只有 default）不参与链式 meta；default
  出现在链中即截断（其后忽略）。
- **多粒度级联（2026-11-09 起已实施，见 [leveled-chains.md](leveled-chains.md)）**：
  本节描述的链即级联的**全局级**；点/线路/线路组可设优先级更高的本级链，
  各级解析出的条目按级拼接为一条链后统一走本节的 wiring/defer/scope/none
  机制（链尾 default 不变）。级联附加能力：同级多候选（多条线路/组）经
  `staStylePriority` 竞争归属、团/链接按全体成员合并链、获胜样式的传染性
  （spread 三态）前置接管管辖域；逐单元决议经 `cascadeRuntime.ts` 的 memo
  与帧级全局签名短路保持廉价。UI：点/线/组各自的选项面板提供本级链编辑器
  与级联预览（`StaStyleChainEditor`/`StaStyleCascadePreview`，数据来自
  `cascadeDescribe.ts` 的 `describeStaStyleCascade`）。

UI：车站样式设置页以链列表编辑（上移/下移/移除/添加，尾部固定"内置默认样式
（兜底）"项）。

## 5. `@aurouscia/sandbox-runner` 集成设计

> 本节已移至 [sandbox.md](sandbox.md)（5.1–5.6 小节编号不变）。

## 6. 不改变行为的拆分步骤

> 全部步骤已落地，本节作为实施记录归档至
> [changelog.md](changelog.md)。

## 7. 开放问题（实现前需拍板）

> 问题大多已拍板（结论内嵌于 §3/§4 与 downplay.md §8；第 1、8 条仍开放），
> 原始清单归档至 [changelog.md](changelog.md)。

## 8. downplay 机制与样式的交叉分析

> 本节已移至 [downplay.md](downplay.md)（8.1–8.4 小节编号不变）。
