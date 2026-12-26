# 车站样式创作 Agent 简报

> 给 coding agent 的任务说明书：为 AARC 创作"自定义车站渲染样式"脚本。
> 读完本文即可开工。行为细节的单一事实来源是源码（文中标注路径），
> 本文不复读实现，只给任务必需的契约与速查。
> 三类脚本共用的交付物格式/验证闭环/输出纪律见
> [../../diy/authoring-common.md](../../diy/authoring-common.md)（本文只写车站样式特有部分）。

## 1. 任务

开工前：先 `git pull` 一次，确保当前是最新提交。

产出一个 `.json` 条目文件：`code` 字段是一段在**同步顶层**调用
`register('staStyle', {...})` 的脚本，决定编辑器里车站（点）、换乘团、站间链接怎么画。
条目形状与 `StaStyleResource` 同构——创作完成即可整体复制走（上传为资源/分享）。

交付物（仓库根 `staStyleLab/` 工作区）：

1. `staStyleLab/styles/<kebab-name>.json` —— 单样式完整条目：

```json
{
  "name": "验证-xxx",
  "description": "……（验收清单，见下）",
  "code": "register('staStyle', { … })"
}
```

   - `name`：样式名（中文，带场景前缀，如 `验证-xxx` / `风格-xxx`；
     缺省时以文件名兜底）
   - `description`：**写给人类检查者的验收清单**——预期看到什么、怎么操作验证、
     哪些地方是刻意的。参照既有 `验证-*` 条目的写法
   - 可选元数据（有则填，无则省略整个字段）：`summary`（简短描述）、
     `copyrightOwner`（版权所有者）、`license`（许可证表达式，如 SPDX
     `"CC-BY-SA-4.0"`）、`caveats`（注意事项：什么场景效果不佳、应避免）
   - `code`：样式脚本本体（JSON 字符串，注意换行转义）
2. 跑通第 6 节的验证循环

最小模板（与编辑器内"新建样式"模板同源）：

```js
register('staStyle', {
    id: 'my-style',
    displayName: '我的样式',
    // clusterZOrder: 'under',  // 可选：车站团+连线垫在"线路+车站"之下（缺省 'over' = 盖在顶部）
    drawPoint(info, ctx, frame) {
        ctx.fillStyle = frame.palette.staFill
        ctx.strokeStyle = info.relatedLines[0]?.color.ref ?? { $colorRef: 'palette', key: 'mark' }
        ctx.lineWidth = frame.palette.staLineWidth * info.size
        ctx.beginPath()
        ctx.arc(info.pos[0], info.pos[1], frame.palette.staSize * info.size, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
    },
    drawCluster(info, layers, frame) {
        const ctx = layers.body
        ctx.strokeStyle = { $colorRef: 'palette', key: 'exchange', clusterRule: 'all' }
        ctx.lineWidth = frame.palette.staLineWidth * info.maxStaSize
        ctx.beginPath()
        info.outline.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
        ctx.closePath()
        ctx.stroke()
    }
})
```

## 2. 运行环境与硬约束

脚本在沙箱中运行（生产为 iframe + sandbox-runner，lab 为 eval 模拟，同一
prelude/epilogue）：

- **无 DOM、无网络、无异步、无定时器**；`register` 必须同步顶层调用
- 只能用 `ctx` 上的 **StaCanvas 白名单**（见第 4 节），无渐变/Path2D/drawImage/
  measureText
- 所有数值必须有限（NaN/Infinity 会被校验拒绝）；单单元指令条数有上限（10000）
- **录制模型**：脚本的 drawXxx 不是每帧都跑——宿主按"信息签名"缓存录制结果并
  回放。脚本必须是 info + frame 的**纯函数**：同样的输入画同样的东西；
  不要试图做动画/随机/累积状态（签名没变的帧根本不会执行脚本）
- **颜色引用逐帧解析**（见第 5 节 ColorRef）：淡化/强调等随时间变化的颜色
  用 ColorRef 表达，回放器每帧解析，不需要重录
- **active 单元宿主兜底**：编辑器里被选中/拖动的点（含团的成员、链接端点）
  不调用脚本，由内置 default 当帧兜底（lab 里仍会直接调用脚本，属预期差异）
- **叠放次序声明**：样式对象上的可选静态字段 `clusterZOrder: 'over' | 'under'`
  （2026-10-27）——`'under'` 把"车站团+连线"整体垫到"线路+车站"之下
  （团/链内部槽位交错不变；站名、标签仍在最上层）；缺省 `'over'` = 现状盖顶。
  帧全局一次性生效（随注册握手传达），不是逐单元 meta；样式链取链上第一个
  声明者的值。声明后可用 `:png` 的实战存档图（`@real.png`）验证垫层效果
- 某单元脚本抛错：该单元回退 default（非致命）；脚本顶层抛错/未注册：整个样式
  不可用（errored，永久回退 default）

## 3. 委托与不画（defer / none）

这是最容易踩错的语义：

| 想要的效果 | 做法 |
|---|---|
| 本单元（或某槽）**交给链中下一个样式/默认样式** | 一笔不画；或 `return 'default'`；或 `ctx.deferToDefault()`（画了又反悔时） |
| 本单元**显式画空（隐藏）** | `return 'none'`；或槽级 `ctx.drawNothing()` |

**空录制 = 委托，不是隐藏**。想隐藏必须显式 none。`return` 的委托是整个单元；
`ctx.deferToDefault()`/`drawNothing()` 可只作用于团的单个槽。
显式 none 会**截断样式链**（排在本样式之后的样式不再被问）；defer 则沿链下传，
链尾由内置 default 兜底。

`drawLink` 整个可选：不提供 = 全部链接全槽委托。团/链接的某个槽一笔不画 =
 该槽委托。

## 4. StaCanvas 白名单

方法：`beginPath` `closePath` `moveTo` `lineTo` `arc`
`quadraticCurveTo` `bezierCurveTo` `arcTo` `ellipse` `roundRect`
`fill` `stroke` `strokeRect` `fillRect` `setLineDash` `fillText` `strokeText`
`createLinearGradient` `createRadialGradient` `createPattern` `drawImage`
`save` `restore` `translate` `rotate` `scale`（变换，2026-12-08/09）
（沙箱录制实现另有 `deferToDefault()` / `drawNothing()`）。
曲线坐标均为逻辑坐标；`roundRect` 的 radii 为数值或 4 元组（四角），
`ellipse`/`arc` 末位 counterClockwise 可省略。渐变返回句柄，仅支持
`addColorStop(offset, color)`（color 可为字符串或 ColorRef），句柄可赋给
`fillStyle`/`strokeStyle`；`drawImage(dataUrl, x, y, w, h)` 与
`createPattern(dataUrl, repetition)` 的第一个参数必须是
`data:image/*;base64,...` 字符串（repetition 为 `repeat`/`repeat-x`/
`repeat-y`/`no-repeat`，pattern 返回的标记同样可赋给 `fillStyle`/`strokeStyle`；
图片解码语义见下方"图标与图片"）。

变换（2026-12-08/09）：`save`/`restore` 必须**配对平衡**（校验器强制：restore
不得多于 save、录制结尾全部闭合、嵌套 ≤ 32），失衡整条录制被拒绝并回退
默认样式。绕点 (x,y) 旋转 θ 的写法：
`ctx.save(); ctx.translate(x, y); ctx.rotate(θ); /*绘制*/ ctx.restore()`。
左右镜像：translate 后 `ctx.scale(-1, 1)`。注意**非均匀 scale 会扭曲
lineWidth/lineDash**（描边随变换缩放），镜像（|scale|=1）不受影响。
坐标语义为"当前变换下的逻辑坐标"。

## 4.1 图标与图片（重要）

**画图标首选矢量路径一笔笔画**（path + fill/stroke），不依赖任何图片资源：
可缩放、随淡化/导出一致、存档体积小。

确实需要以图片方式绘制图标时：

- **优先用 SVG**：矢量、缩放无损；同样以 data URL 传入 drawImage
  （`data:image/svg+xml;base64,...`，注意校验器只认 `;base64` 形态，须 base64 编码）。
- **位图（PNG 等）**：先压缩到合适的实际显示尺寸（按车站大小最多几十像素见方），
  再用 base64 编码内嵌到样式脚本里。不要把大图、高清原图塞进脚本——
  单个 data URL 上限 256KB（校验器拒绝超长），超大会拖慢加载与协作同步。
- 图片由宿主按 URL 缓存解码，**首帧可能还没解码完而被跳过**，解码完成后会自动
  重绘补回（短暂闪烁属预期）；同 URL 全样式共享一份缓存。

属性：`fillStyle` `strokeStyle`（StaPaint，见第 5 节）、`lineWidth`、
`globalAlpha`、`lineJoin`、`lineCap`、`font`（StaFont 对象，**不是** CSS font
字符串）、`textAlign`、`textBaseline`。

- 坐标全部是**逻辑坐标**（与 info.pos 同坐标系），不需要管缩放/平移
- `font` 形如 `{ fontSize: 26, font: '字體栈', weight: 'bold', style: 'normal' }`；
  fontSize 为逻辑单位；无 measureText，用 textAlign/textBaseline 锚定
- 需要实测文本尺寸时：**自建 `new OffscreenCanvas(8,8).getContext('2d')` 用其
  measureText**（StaCanvas 子集无 measureText，但沙箱 worker 内 OffscreenCanvas
  可用，文档 4.1"红利"条；建议放大 100 倍测量再除回得逻辑单位，参考
  `style-hub-name-box.js` / demo 样式 `demo-centered-name`）。lab 的 node 端已垫
  @napi-rs/canvas 实现并注册 CJK 字体，脚本可直接使用
- 每个单元的绘制被隔离（save/restore），可以放心改属性

## 5. 颜色：字符串 vs ColorRef

`fillStyle`/`strokeStyle` 接受：

```ts
type StaPaint = string                                    // 固定色，如 '#e02020'
  | { $colorRef: 'line', lineId: number, clusterRule?: 'all'|'any'|'none', atPt?: number, side?: 'prev'|'next' }
  | { $colorRef: 'palette', key: PaletteColorKey, clusterRule?: 'all'|'any'|'none' }
// PaletteColorKey = 'bg'|'mark'|'markActive'|'staFill'|'exchange'|'linkMark'
```

- **`relatedLines[i].color.ref`**：线路色的引用。回放时逐帧解析——线路被时间切片/
  强调淡化时颜色自动跟随变灰。**要随淡化联动就用 ref**（通常直接转发
  `info.relatedLines[0].color.ref`，lineId 必须与该点实际相关线路一致）
- **`relatedLines[i].color.base`**：签名时刻的未淡化色快照（字符串）。要固定色用它
- **palette ref**：环境色板取色（跟随用户配置），团级时按 clusterRule 聚合淡化
- `clusterRule`（仅团级有意义）：团内成员淡化状态如何聚合（all=全淡化才淡化 /
  any=任一即淡化 / none=永不）
- `atPt`/`side`：团内空间差异化/方向差异化淡化（进阶，见 types.ts 注释）

## 6. 验证循环（每次改脚本必跑）

```bash
pnpm --filter aarc-core lab:sta-style       # headless：全场景录制 + 真实校验器
pnpm --filter aarc-core lab:sta-style:png   # 同上，另出画廊 PNG 到 staStyleLab/gallery/
```

- lab 用共享样例库（`aarc-core/src/models/cvs/staStyle/samples.ts`）驱动你的脚本：
  点 12 场景（dir/free/sta/size/active/无线路/多线/支线/锁定/切线/站名）、
  团 3 场景×3 帧（普通/ill 退化/from-link；普通/透明/导出）、链接 6 场景
  （fat/thin/dot/dotCover/cluster/active 端点）、meta 批量校验
- 任一场景执行抛错或录制/meta 校验失败 → 测试红，报错带场景名（如
  `point(with-name): 录制校验失败：…`）→ 修到全绿
- **视觉自证**：跑 `:png` 后读 `staStyleLab/gallery/<name>.png`——网格图里每格
  一个场景（defer 的格子显示的是 default 兜底内容，即编辑器实际所见）
- **实战存档自证**（可选）：把小型真实存档放到 `staStyleLab/preview.save.json`
  （已 gitignore；**勿过大**——每个样式都要整幅渲染一遍，用于关注局部效果），
  `:png` 会额外产出 `gallery/<name>@real.png`：真实坐标整幅回放（含简化线路
  底衬；单元错误处有红色 ERR 标记），lab 也会同时以该存档跑全量录制校验
- 人类侧最终目检（编辑器真实环境）由创作者负责，不在你的循环里。最快的真实
  环境目检：把条目文件留在 staStyleLab/styles/，`pnpm --filter aarc-web dev` 进
  demo 体验环境即见（同步脚本自动把 lab 资源注入 demo 存档的 dataSource，
  demo 环境参数改动不保留，见 AGENTS.md"DIY 资源 demo 工作台"）

## 7. 输入数据速查

完整定义与注释见 `aarc-core/src/models/cvs/staStyle/types.ts`（字段语义以它为准）。

**StaPointInfo**（drawPoint / meta 的输入）：
`id`、`pos:[x,y]`、`dir`（0 竖 1 斜）、`free`、`sta`（0 普通点 1 车站）、
`size`（尺寸倍率）、`relatedLines: StaRelatedLineInfo[]`、`active`、
`cvsSize?:[宽,高]`（2026-10-28：画布尺寸 save.cvsSize，宿主收集时填入；样式可据此
自行剔除画布外的点，如 `return 'none'`，配合 meta.noStaName 连站名一起隐藏；
缺省 = 宿主未提供，不参与剔除；变化进录制/meta 签名自动重录）、
`name?/nameS?`（主/副站名）、`nameP?`（站名相对位置）、`nameNormal?`（惰性，
站名法向）、`inCluster?`（属于真实渲染团）、`inLinkCluster?`（属于点链接生成的
团级渲染单元：非 dot 链接的端点——伪集群/链接团，由 drawCluster 渲染；与
inCluster 互补，点级站名类逻辑应同时看两者）

**StaRelatedLineInfo**：`id`、`parent?`（支线→主线 id）、`locked`、
`width?`（线宽倍率，实际线宽 = palette.lineWidth × (width||1)）、`nameShort?`、
`staNumber?`（车站编号）、`runningDir?`（0 无 1 正向 2 反向）、
`tangent?`（惰性，`{prev?, next?}` 单位向量）、`color:{ base, ref }`

**StaClusterInfo**（drawCluster / meta）：`pts: StaPointInfo[]`（成员自带 `cvsSize`）、
`cvsSize?:[宽,高]`（2026-10-28：团级画布尺寸，语义同点级）、
`outline`（轮廓多边形顶点）、`maxStaSize`、`isFromLink`（点链接生成的团，
附加 linkMark 槽）、`bbox`、`ill`（几何退化，outline 不可用，退化形态自己画）

**团级槽位**（drawCluster 的 layers，2026-10-31 起五槽）：常驻 `carpet`（外缘底衬）、
`body`（主体）、`core`（内核）、`top`（顶层标记槽，在链接 core 之后回放、
站名之下——专放须压过连线的内容，default 的运行方向箭头画在这里；
不画 = 委托 default）；`linkMark` 仅 `isFromLink` 的团存在（随 core 同 pass 回放）。
链接（drawLink）只有 carpet/body/core 三槽。

自绘内容想盖住连线就整绘进 `top`；想**与连线融合**（内置样式的团-线相交外观：
黑/彩色外带连续、白芯贯通）则按与内置样式一致的色彩结构**分槽**——深色描边入 `body`
（与连线 body 同层，相交处融合为连续外侧描边，无"丁字路口"）、浅色填充入 `core`
（连线 core 的白芯在描边上冲开入口流入框内）、文字入 `top`。两个配套坑：
core 槽在 body 槽之后回放，core 的填充会盖住 body 描边的内半侧（分槽画描边时
线宽要加倍补偿）；透明模式回放层序不变，透明化只是样式自己的分支（default
只画 carpet 0.7），分槽内容照常生效。参考实现：`staStyleLab/styles/
style-hub-name-box.json`。

**StaLinkInfo**（drawLink）：`endIds`、`pts:[端0,端1]`、
`type`（0 fat 粗换乘 / 1 thin 细连接 / 2 dot / 3 dotCover / 4 cluster 链接团）、
`sizeRatio`、`staEnds`、`endSizes`、`active`

**frame: StaRenderFrameContext**：`exporting`、`transparentMode`、
`palette`（`bg/mark/markActive/staFill/exchange/linkMark` 色值 +
`staSize/staLineWidth/bareSize/bareLineWidth/lineWidth` 尺寸 +
`nameFont/nameSubFont` 站名字体 `{fontSize,font,weight,style,color}`）

**meta(info) => StaMeta**（可选）：`hitRadius?`、`omitPadding?`、`nameSize?`、
`noStaName?`（true = 导出的图中不画该点站名，编辑器内仍以 0.4 不透明度显示
便于编辑；配合你用 `info.name/nameS` +
`palette.nameFont` 自绘站名）、
`noLeader?`（true = 宿主不画该点的站名引导线，编辑器与导出都不画；
配合你在 drawPoint 里用 `info.nameP` 自绘引导线时使用；只能 suppress，
用户"强制有引导线"的设置会被它压过）。meta 必须是对象、字段值有限数值
（noStaName/noLeader 为布尔）；每单元随录制同批取一次，不是逐帧。

## 8. 样式参数（style params）

> 机制总设计见 `aarc-core/docs/diy-style-params/README.md`；本节是作者侧契约速查。
> tagStyle 侧见 `docs/diy-tag-style/authoring/agent-brief.md` §8。

样式可在 register 对象上静态声明**参数**（与 `clusterZOrder` 同级的 `params` 数组
字段），编辑器据此生成设置 UI，用户改值后脚本按参数渲染：

```js
register('staStyle', {
    id: 'my-style',
    displayName: '我的样式',
    params: [
        { name: 'ringWidth', label: '圆环宽度', type: 'number',
          default: 3, min: 0.5, max: 20, step: 0.5 },
        { name: 'showHalo', label: '显示光晕', type: 'boolean', default: false },
        { name: 'accent', label: '强调色', type: 'color', default: '#e02020' },
        { name: 'capStyle', type: 'enum', default: 'round',
          options: [{ value: 'round', label: '圆头' }, { value: 'flat', label: '平头' }] },
        { name: 'badgeText', type: 'string', default: '', maxLength: 8,
          scope: 'unit', description: '逐站设置角标文字' }
    ],
    drawPoint(info, ctx, frame, params) {
        ctx.lineWidth = (params?.ringWidth ?? 3) * info.size
        // …
    }
})
```

声明项（`StyleParamDecl`，类型定义见 `src/models/cvs/recordCanvas/params.ts`）：

- 公共字段：`name`（字母开头标识符，样式内唯一，≤64 字符）、`label`（UI 显示名，
  缺省用 name）、`description`（UI 辅助说明）、`scope`（作用域，见下）、
  `clusterUnique`（团内语义：缺省 true = 团内唯一，宿主自动聚合成员覆盖；
  false = 团内可不同，脚本自行聚合——见下"团级语义"）
- 五种类型：`number`（`default`/`min`/`max`/`step`）、`boolean`（`default`）、
  `color`（`default` 为 `'#rrggbb'` 色值字符串，UI 给取色器）、`enum`
  （`options: {value,label?}[]` + `default` 必须是其中一项）、`string`
  （`default` + `maxLength`，上限 1000）
- 声明上限 64 条；非法声明项被**逐项降级丢弃**（其余项仍生效），lab 会把
  声明错误计入 `paramErrors` 报红——写完先跑 lab 确认声明干净

**决议与传递**：决议值作为**末位参数**传给脚本——`drawPoint(info, ctx, frame,
params)`、`drawCluster(info, layers, frame, params)`、`drawLink(info, layers,
frame, params)`、`meta(info, params)`。params 只含声明过的键且恒有值，三层决议：
**单元级覆盖 ?? 全局值 ?? 声明默认值**（某层值类型无效视为未设置、落到下一层；
number 越界钳到 [min,max]；string 超长截断）。

**作用域 scope**：`'both'`（缺省）= 全局可设 + 单元级可覆盖；`'global'` =
 仅全局（单元级 UI 不出现、单元级存储被忽略）；`'unit'` = 仅单元级（全局 UI
不出现）。全局值 UI 在"样式链编辑器 → 链条目 → 参数"；单元级值 UI 在点/标签的
编辑面板。

**单元级原始覆盖**：点级用户覆盖不经决议地放在 `info.styleParams`
（`StaPointInfo` 新增可选字段，Record<string, number|boolean|string>）；
团级时逐成员在 `info.pts[i].styleParams`。`drawCluster`/团 meta 收到的 params
来源由 **`clusterUnique` 声明**（2026-11-03）决定：
- `clusterUnique: true`（**缺省，团内唯一**）：宿主已自动聚合——`成员点覆盖中
  首个有效值（collect 稳定序）?? 全局值 ?? 声明默认`。用户编辑任一成员，全团
  一致跟随；成员关系变化天然适配；零写入放大。脚本直接当"团内统一的值"用。
  编辑器点级面板对这类参数有团内设置警告（其他成员已设置/多点冲突，见
  diy-style-params §5.3），帮助用户避免在多个成员上重复设置。
- `clusterUnique: false`（**显式，团内可不同**）：宿主不聚合，params 只看全局
  值；成员差异由脚本遍历 `info.pts[i].styleParams` 自行聚合（未设置的键缺省，
  注意缺失与类型防御）。聚合语义是创作者契约，必须写进样式 description告知
  最终用户；用户侧提示：**如果有车站团渲染且其会被自定义参数影响，需要向创作者
  确认如何聚合**。参考实现 `staStyleLab/styles/style-beijing.json` 的
  `pickClusterText`（团内可不同的 centerText：取首个非空成员值）。
- 链接级恒只看全局值（端点覆盖不聚合，v1 语义）。旧宿主不认识 clusterUnique
  时团级只响应全局值，优雅降级。

纪律与坑：

1. **参数进录制签名**：用户改值自动触发重录，脚本无需做任何缓存处理；反过来
   `params` 必须当纯输入用（同 info/frame 的纯函数约束）
2. **兼容旧宿主**：末位 `params` 在旧版本宿主上为 `undefined`——用
   `params?.x ?? 默认值` 兜底（默认值建议与声明 `default` 一致），不要裸取
3. 参数值只有 number/boolean/string 三种标量；结构化数据请拆成多个参数或编码进
   enum 取值
4. color 参数决议层**不做格式校验**（用户值是什么字符串就传什么），脚本拿到后
   赋给 fillStyle 等时非法值会被校验器拒绝、该笔丢弃——给 enum/color 参数写
   `default` 时务必用合法色值
5. meta 也能拿到 `params`（如按参数决定 hitRadius/noStaName），且 meta 的缓存
   口径已含参数——参数变化 meta 自动重取
6. 声明里的 `label`/`description` 是 UI 文案（面向最终用户），`name` 才是脚本里
   的取值键

## 9. 输出纪律与常见坑

输出纪律：
- **禁止修改项目本身的行为**：创作车站样式只交付 `staStyleLab/` 内的脚本与
  manifest 条目，不要改动编辑器/渲染管线/宿主源码来迁就样式——样式脚本是要
  随存档迁移到其他实例运行的，依赖本地改动的样式在别人那里会不可用。如果用户
  明确要求修改项目行为，先告知后果（样式将依赖该改动、迁移后失效），确认后再做
- 条目的 description 就是验收清单，写"预期表现 + 验证点"，不要写空话
- 必须处理退化输入：`relatedLines` 为空、`ill` 团、active 帧（lab 会喂这些场景，
  别让你的脚本在它们上面抛错）
- 脚本要同时适配透明模式与导出帧（lab 的团场景会跑 3 种 frame；多数样式无需
  特判，但用到 `frame.palette.bg` 挖空时注意语义）

常见坑：
1. **什么都不画 ≠ 隐藏**——那是委托（见第 3 节表格）
2. 不要做动画/随机/跨单元状态——录制按签名缓存，不是每帧执行
3. 颜色要随淡化联动必须用 `color.ref` 转发，不能烤成 `color.base` 字符串
4. `ctx.font` 是 StaFont 对象；赋 CSS font 字符串会被校验拒绝
5. 团的 `ill: true` 时 outline 只有退化点，描多边形前先判断
6. `linkMark` 槽仅 `isFromLink` 的团存在；`top` 槽常驻（不画 = 委托 default 画
   运行方向箭头），要压过连线的内容放这里；但若想与连线**融合**而非压盖，
   应按色彩结构分槽（描边入 body、填充入 core、文字入 top，见第 7 节"团级槽位"）
7. 点级 palette ref 第一版决议恒不成立（不随淡化变灰），团级才按 clusterRule 聚合
8. `id` 必须是字符串且全局唯一（注册表拒绝与 default 相同的 id）
9. 被 `meta.noStaName` 抑制的站名在编辑器内仍以 0.4 半透明渲染——刻意设计
   （站名仍可定位/拖动编辑），不是渲染错误；导出的图中才真正不出现
10. **团成员/链接端点的点级 `drawPoint` 仍会被宿主调用**：点级渲染遍历存档全部
    控制点（`pointCvsWorker.renderAllPoints`，仅按视口/FOB 剔除），`inCluster`/
    `inLinkCluster` 只是信息标记，不会替样式跳过点级绘制。交给 `drawCluster`
    统一画的样式必须自行抑制（如 `return 'none'`），否则与团级绘制叠加成双重渲染
11. **点级参数对团的作用取决于 `clusterUnique` 声明**：缺省（团内唯一）时宿主已把
    成员覆盖聚合成团级 params，脚本直接用；显式 `clusterUnique: false` 时团级
    params 只有全局值，脚本需自行遍历 `info.pts[i].styleParams` 聚合并文档化语义
    （见 §8"团级语义"）

参考样例：`staStyleLab/styles/verify-*.json`（每个文件针对一个特性，description 即说明）。
