# 自定义工具创作 Agent 简报

> 给 coding agent 的任务说明书：为 AARC 创作"自定义工具"脚本。
> 读完本文即可开工。行为细节的单一事实来源是源码（文中标注路径），
> 本文不复读实现，只给任务必需的契约与速查。
> 机制总设计见 [../README.md](../README.md)（批次记录/拍板结论以它为准）。
> 三类脚本共用的交付物格式/验证闭环/输出纪律见
> [../../diy/authoring-common.md](../../diy/authoring-common.md)（本文只写自定义工具特有部分）。

## 1. 任务

产出一个"自定义工具"资源条目：一段在**同步顶层**调用
`register('customTool', {...})` 的脚本。上传格式为 JSON 包装
`[{ name, code, ...元数据 }]`（与 dataSource 合并/下载格式同构）。
**存储模型（2026-11-18 拍板改型，硬切断）**：工具本体不入存档——
`save.customTools` 只存 icon 式引用 `{id, name, url}`，打开存档时按 url 动态
拉取脚本并建沙箱。创作/分发路径：写好脚本 → "上传为资源"（工具 JSON 文件 +
自选方形头像，宿主裁剪为正方形并压缩）→ 文件页收藏 → 各存档经"从收藏添加"
（或数据源）引入引用。加载中/加载失败/超时显示在工具箱对应区域标题（errored
面板有错误详情），链接恢复后下次加载自动重试；工具可被启用/禁用/删除引用。
最快的真实环境目检：把条目文件留在 customToolLab/tools/，`pnpm --filter
aarc-web dev` 进 demo 体验环境即见（同步脚本自动注入 demo 存档的
dataSource；demo 环境禁保存，参数改动仅内存态生效不保留）。

脚本可提供五类能力（①必须，②③④⑤可选）：

| # | 能力 | 入口 | 说明 |
|---|------|------|------|
| ① | **操作 UI 声明** | `ui` 数组 | 声明表单（param/list）与按钮（action），宿主生成工具箱面板，用户操作回传脚本 |
| ② | **绘图输出** | `draw(data, ctx, frame, values)` + `layer` | 在主画布锚点或 activeCvs 实时层输出绘制指令（录制回放） |
| ③ | **文件生成** | `toolHost.emitFile(name, file)` | 产出图片/文本文件，工具面板列出可预览下载 |
| ④ | **save 修改回传** | `onAction(name, values, data)` 返回 `saveOps` | 结构化修改存档（白名单 + 原子应用 + 一步撤销） |
| ⑤ | **选中态/视口驱动** | `toolHost.select` / `toolHost.focusView` | 修改编辑器选中态（激活点/线/标签、多选集合）与移动用户视口（视图状态，不进存档，见 §8） |

最小模板（对齐 README §4.1）：

```js
register('customTool', {
    id: 'sta-align',
    displayName: '车站对齐',
    ui: [
        { kind: 'param', name: 'spacing', label: '间距', type: 'number',
          default: 40, min: 10, max: 200, step: 5 },
        { kind: 'action', name: 'align', label: '执行对齐', confirm: '对齐选中的车站？' },
    ],
    needs: ['points', 'staRender', 'config', 'cvsSize'],
    layer: 'afterTextTags',
    onAction(name, values, data) {
        if(name !== 'align') return
        // …计算…
        return { saveOps: [] }
    },
    draw(data, ctx, frame, values) {
        ctx.strokeStyle = '#e0202044'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(0, 100); ctx.lineTo(data.cvsSize[0], 100)
        ctx.stroke()
    },
})
await new Promise(() => {})   // 挂起等待宿主调用；宿主销毁会话时结束
```

## 2. 运行环境与硬约束

脚本在沙箱中运行（iframe + sandbox-runner，信任边界与 staStyle 完全一致）：

- **无 DOM、无网络、无异步、无定时器**；`register` 必须同步顶层调用
- `await new Promise(() => {})` 挂起是**正常收尾姿势**（脚本主体到此为止，
  之后一切由宿主 invoke 驱动）；不要在挂起前启动后台轮询
- 所有数值必须有限（NaN/Infinity 被校验拒绝）；单帧录制指令上限 10000 条；
  data URL 上限 256KB（`validateRecInstructions`，`recordCanvas/validate.ts`）
- **录制模型 = 纯函数纪律**：`draw` 不是每帧都跑——
  - **mainCvs 通路**（9 锚点）：宿主按 `epoch|frame|values` 签名缓存录制并回放，
    签名不变的帧根本不执行脚本——不要做动画/随机/累积状态
  - **activeOverlay 通路**：宿主按实时签名（含激活/选中对象坐标）缓存——拖动
    中会反复重录，其余时刻同样只回放缓存（见 §5）
  - `draw` 必须是 `data + frame + values` 的纯函数
- 脚本是**唯一可信边界内的用户代码**：单帧抛错返回 `$unitError`（该帧不画/
  该 action 报错，**非致命**）；顶层抛错/未注册/结构非法 = 工具 errored 永久降级
  （面板显示错误，不影响其他工具）

## 3. 操作 UI 声明（`ui`，必须）

三种 kind（声明即文档，脚本不写任何 UI 代码；校验器
`recordCanvas/toolUi.ts`）：

```js
ui: [
    // param：五型标量控件（number/boolean/color/enum/string）
    { kind: 'param', name: 'spacing', label: '间距', type: 'number',
      default: 40, min: 10, max: 200, step: 5 },
    // action：按钮；confirm 为可选的点击确认文案
    { kind: 'action', name: 'align', label: '执行对齐', confirm: '对齐选中的车站？' },
    // list：结构化列表（使用者添加/删除/上移/下移维护元素）
    { kind: 'list', name: 'rules', label: '替换规则', min: 0, max: 20,
      titleField: 'keyword',   // 可选：元素摘要标题取自该字段值
      fields: [
          { name: 'keyword', type: 'string', label: '关键词', default: '', maxLength: 50 },
          { name: 'color', type: 'color', label: '颜色', default: '#e02020' },
      ] },
]
```

- **name 在 ui 数组内唯一**；非法项**逐项降级丢弃**（其余项仍生效，宿主 warn）
- list：`0 ≤ min ≤ max ≤ 64`；fields 1~32 项、字段名元素内唯一；**v1 不允许
  嵌套 list**
- **初始值 = min 个元素**（各字段取声明 default）；脚本读到的 values 永远类型
  正确（宿主归一化：未知键丢弃、列表截断/补默认、标量类型不符回落 default）；
  values 总 JSON 上限 64KB；**随存档持久化**（2026-11-18 拍板改型，取代内存态）——
  存 `config.customToolParams[注册表key]`，随 save 保存/协作/undo；删除引用时
  对应值一并清除
- values 作为**末位参数**传给 `draw`、作为第二参传给 `onAction`
- **动态声明**：`onAction` 可返回 `ui` 整组替换当前声明（实现"按状态换表单"）；
  v1 不做沙箱主动推送

## 4. 数据需求（`needs`）与数据快照（`data`）

宿主按 `needs` 声明收集**纯数据快照**（深拷贝去响应式，可结构化克隆）；
未声明的切片不收集。切片清单（`customTool/types.ts`，当前 13 个）：

**A. 存档切片**（save 直出）：

| 切片 | 内容 |
|------|------|
| `points` / `lines` / `lineGroups` / `textTags` / `pointLinks` | 对应存档数组（lineGroups/pointLinks 消费端 `?? []`） |
| `config` / `meta` | 存档配置 / 元信息 |
| `cvsSize` | `[宽, 高]`（逻辑坐标画布尺寸） |

**B. 派生切片**（宿主计算，脚本难自行重算）：

| 切片 | 内容 | 备注 |
|------|------|------|
| `staRender` | StaPointInfo 全量 + StaClusterInfo 数组（团轮廓/切线/决议色/站名等，strip 摊平形态） | 复用 staStyle 收集管线；形态见 `cvs/staStyle/sandboxHost.ts` 的 strip 函数 |
| `formalLines` | 每线 formal 点序列（`{id, pts:[{pos,free,ptId?}]}`，justify/45° 折算后渲染路径） | |
| `staNameRects` | 站名渲染矩形 `Record<ptId, rect>` | |
| `lineColors` | 线路决议色快照 `[{id, color}]`（未淡化口径） | 淡化是帧级状态，不进数据 |
| `staLists` | **sliceEditor 同款站点列表**：每线 `{lineId, stations, timeSlices, styleSlices, rows}`——stations 顺序=line.pts 顺序（含团决议显示名/fallback 标记），rows 每行 time/style 各一个 CellInfo（`start/end/startAndEnd/middle/empty` + sliceId） | 与 sliceEditor UI 严格同源（共享 `collectLineStaListStations`/`buildCellInfoMap`），§11 |

**新鲜度**：mainCvs 通路按 epoch（渲染代际）缓存快照——编辑提交后自然新鲜；
**activeOverlay 通路每次请求现收**（拖动中 save 实时改，见 §5）。脚本不应长期
持有 `data` 引用跨帧使用（mainCvs 通路的快照会被后续编辑整体替换口径）。

**新元素 id**：脚本不得自造 id——需要新增元素（v2 才支持增删类 saveOps）；
v1 的 update 类 op 只允许改既有元素字段，id 一律来自 `data`。

## 5. 绘图（`draw` + `layer`，可选）

### 5.1 锚点（`layer` 字段，枚举）

**mainCvs 9 锚点**（`CUSTOM_TOOL_LAYERS`，"在该 pass 之后绘制"）：
`'afterBg'`（导出背景后，最底）→ `'afterTerrain'` → `'afterSunkenTags'` →
`'afterLines'` → `'afterPoints'` → `'afterClusters'` → `'afterStaNames'` →
`'afterTextTags'` → `'overAll'`（最顶）。未声明 `layer`/`draw` = 不绘制；
同锚点多工具按注册表稳定序回放；回放以 save/restore 隔离包裹。

**第 10 锚点 `'activeOverlay'`**（§11，独立于上表）：

- 不在 mainCvs 调度分支内回放，由 **activeCvs 每 50ms tick** 实时回放
  （编辑器"轻层"：激活/选中/拖动的实时显示层；编辑期间主画布被它顶替显示）
- **frame 额外携带 `selection`**（见 5.3）；数据**现收**（绕开 epoch 缓存），
  拖动中的坐标变化经实时签名触发重录——适合"跟着选中项走"的辅助线/高亮
- **不进导出**（导出走 mainCvs）；需要导出可见的绘制请用上面 9 锚点
- 同一工具可同时声明 mainCvs 锚点与 `'activeOverlay'`

### 5.2 RecCanvas 白名单

方法：`beginPath` `closePath` `moveTo` `lineTo` `arc`
`quadraticCurveTo` `bezierCurveTo` `arcTo` `ellipse` `roundRect`
`fill` `stroke` `strokeRect` `fillRect` `setLineDash` `fillText` `strokeText`
`createLinearGradient` `createRadialGradient` `createPattern` `drawImage`
`save` `restore` `translate` `rotate` `scale`（变换，2026-12-08/09）。

属性：`fillStyle` `strokeStyle`（**纯字符串颜色**，v1 无 ColorRef 语义引用）、
`lineWidth` `globalAlpha` `lineJoin` `lineCap` `font`（`{fontSize,...}` 对象，
同 staStyle 的 StaFont，非 CSS 字符串）`textAlign` `textBaseline`。

- 坐标一律**逻辑坐标**（与 `data.cvsSize` 同系）；全帧覆盖用
  `0,0 → data.cvsSize[0],data.cvsSize[1]`
- 渐变/pattern 返回句柄，仅支持 `addColorStop`；`drawImage(dataUrl, x, y, w, h)`
  与 `createPattern(dataUrl, repetition)` 首参须 `data:image/*;base64,...`
- **miss 当帧不画**：录制未到达（沙箱往返中）的帧什么都不画，到达后由下一帧
  自动补上——没有 default 兜底概念，空录制 = 不画
- **单帧抛错 = 该帧不画**（`$unitError` 非致命，签名变化前不再请求）；
  录制结构非法/校验失败 = 工具 errored 永久降级

### 5.3 帧上下文（`frame`）

两个通路的公共字段：`exporting`（导出帧为 true）、`transparentMode`、
`cvsSize`、`palette`（与 staStyle 同源的全量调色板：色值 + 尺寸 + 站名字体）。

仅 **activeOverlay 通路**额外提供 `frame.selection`（纯 id 快照，§11）：

```ts
selection: {
    activePtId?: number        // 当前激活的控制点（含站名激活）
    activeLineId?: number      // 当前激活的线路
    activeTextTagId?: number   // 当前激活的文本标签
    selectedPtIds: number[]    // 多选中的控制点 id（排序）
    selectedTextTagIds: number[] // 多选中的文本标签 id（排序）
}
```

- 选中对象/拖动对象的**实时坐标不在 frame 里**——从 `data`（现收快照）按 id
  查；拖动期间 activeOverlay 通路的 data 每帧都是最新值
- mainCvs 通路的 frame **没有** `selection` 字段（不要依赖它做选中感知——
  选中感知一律走 `'activeOverlay'`）

## 6. save 修改回传（`onAction` 返回 `saveOps`，可选）

**触发纪律**：saveOps 只接受来自按钮 action 的返回（用户主动触发）；
`draw`/`emitFile` 通道结构上无法携带 saveOps。

```js
onAction(name, values, data) {
    if(name !== 'align') return
    return {
        saveOps: [
            { op: 'update', target: 'point', id: 42, patch: { pos: [120, 80] } },
        ],
        files: [{ name: '结果.txt', file: { type: 'text', content: 'ok' } }],
        ui: undefined,   // 可返回新 ui 数组整组替换声明
    }
}
```

- 操作集 v1 **只有 `update` 一类**，按 id 寻址，target ∈
  `point | line | lineGroup | textTag`；**不允许改 id、不允许增删数组元素**（增删类 v2）
- **patch 字段白名单**（`customTool/validate.ts` 的
  `TOOL_SAVE_OP_PATCH_WHITELIST`，逐字段有类型/范围/枚举校验）：
  - `point`：`pos` `dir`(0竖/1斜) `sta`(0/1) `free` `name`/`nameS`(≤100，可null)
    `nameP` `nameSize` `nameSSize` `nameAngle` `noLeader` `noCluster`
    `anchorX/Y` `pinyinConvertPreset`
  - `line`：`name` `nameSub` `nameShort` `color` `width`(0.1~20) `ptNameSize`
    `ptNameSSize` `ptSize` `type`(0普通/1地形) `tagTextColor` `zIndex`(整数)
    `carpet` `carpetWidth` `carpetOpacity` `isFilled`
  - `lineGroup`：`name` `lineType` `staStylePriority`
  - `textTag`：`pos` `text`/`textS`(≤200，可null) `pinyinConvertPreset`
    `padding` `width` `anchorX/Y` `dropCap` `dropCapLength` `icon` `opacity`
    `angle` `carpet` `carpetWidth` `carpetOpacity`
- **原子性**：任一 op 非法（结构/白名单/引用不存在）→ **整体拒绝**，save 不变，
  面板显示错误；不会半修改
- 应用成功 = **恰好一步 undo**（undo 撤销整个操作集）；派生缓存重建、
  当前编辑态被取消是预期代价（工具操作是离散批量操作）
- 应用在途时按钮禁用（防重入连点）

## 7. 文件生成（`toolHost.emitFile`，可选）

```js
// draw / onAction 内均可调用（apis 注入）
toolHost.emitFile('示意图.png', { type: 'image', dataUrl: 'data:image/png;base64,...' })
toolHost.emitFile('结果.txt', { type: 'text', content: '...' })
```

- 宿主校验：name 合法；image 须 `data:image/*;base64` 且 ≤256KB；text ≤64KB；
  每工具文件数 ≤32（超限拒绝并 warn，沙箱侧能以错误感知）
- 同名覆盖；工具面板列出（图片预览/文本预览/下载）；**内存态**，不随存档/
  协作迁移，工具代码重载时清空
- 已知宿主差异：tauri 安卓的下载只收图片扩展名，文本下载会失败（web/桌面正常）

## 8. 选中态与视口（`toolHost.select` / `toolHost.focusView`，可选）

```js
// 通常在 onAction 里调用（apis 注入，与 emitFile 同构）
toolHost.select({ activePtId: 42, activeLineId: 7, ptIds: [1, 2, 3], mode: 'replace' })
toolHost.focusView({ pos: [x, y] })   // 或 { ptId } / { lineId }（宿主解析坐标）
```

- **语义**：`select` 修改编辑器选中态——三个 `active*Id` 是单项激活（缺省=
  不触碰），`ptIds`/`textTagIds` 是多选集合；`mode:'replace'`（缺省）清空选区
  后重建，`'add'` 并入。`focusView` 把用户视口居中到逻辑坐标/点/线路
  （线路取其 pts 质心），缩放至适配比例
- **与 saveOps 的分界**：选中态与视口是**视图状态**——不进 save/undo/协作，
  因此只能经这两个 api 改，**不能**（也不需要）走 saveOps
- **原子性与失败**：全部 id 先做引用存在性预检，任一缺失**整体拒绝**并抛错
  （沙箱侧 `await` 到 rejection，可 try/catch 感知）；结构非法（如载荷不是
  对象）同样抛错；多选集合总上限 1024 条
- **调用时机**：在 `onAction` 内调用才可靠——`draw` 走录制缓存，签名不变的
  帧根本不执行脚本
- id 必须来自当次 `data` 快照（两次点击间用户可能删了元素）
- 改动的是视图状态，可频繁调用；宿主渲染/activeCvs 补帧自动跟随，无需脚本
  触发重绘

## 9. 输出纪律与常见坑

输出纪律：

- **禁止修改项目本身的行为**：工具只交付脚本条目，不改编辑器/宿主源码来迁就
  工具——工具要随存档迁移到其他实例运行，依赖本地改动的工具在别人那里会不可用
- `draw`/`onAction` 必须处理退化输入：`data` 中未声明的切片为 undefined、
  空数组、被引用的 id 已不存在（用户并发删改）——宁可 no-op 不要抛
  （onAction 抛错=该次操作失败提示，draw 抛错=该帧不画，都应避免）
- `needs` 只声明真用的切片（每片都是深拷贝开销）；大切片（staRender）按需取用

常见坑：

1. **空录制 = 不画**，不是委托也不是隐藏——想要"无内容时不画"什么也不用做；
   mainCvs 通路不要试图画"清除帧"（没有擦除指令，画布由宿主整体重绘）
2. mainCvs 通路按签名缓存——**动画/随机/跨帧累积状态无效**；要跟随选中项的
   动态效果用 `'activeOverlay'`（它的签名含实时坐标）
3. **选中感知只在 activeOverlay 通路的 `frame.selection`**；mainCvs 通路的
   draw 拿到的 frame 没有 selection，且 data 按 epoch 缓存（点选不 bump epoch）
4. `draw` 拿到的 `data` 不要跨帧持有比较（引用可能已被后续编辑替换口径）；
   同帧内用、或按 id 重新查
5. `values` 恒有声明类型，但**动态 ui 替换后旧键会被丢弃**——onAction 里按
   name 分支前先确认 ui 声明仍含该键的语义
6. saveOps 的 id 必须来自当次 `data` 快照（用户可能在两次点击间删了元素——
   应用前的引用存在性校验会整体拒绝，属预期保护）
7. **无改动就不要返回 `saveOps` 键**——空数组 `saveOps: []` 会被宿主校验拒绝
   （本次操作报错）；按条件生成 op 时先收集、为 0 则返回 `{}`
8. 单帧指令上限 10000 条：循环生成图形时注意规模（如每点画 10 条指令，
   上千点会爆）；data URL 256KB 上限同理
9. `ctx.font` 是 `{fontSize,...}` 对象；赋 CSS font 字符串会被校验拒绝
10. 工具脚本挂起用 `await new Promise(() => {})`，**不要**自启 setInterval/
    setTimeout——沙箱无定时器语义保证，且纯函数纪律下也不需要
11. `id`/`displayName` 面向展示；注册 key 由宿主从资源条目派生（`res:{条目id}`），
    脚本自报 id 只做展示与 displayName 兜底，不用于寻址

参考：README §4 有完整协议与状态机；staStyle 作者契约
（`docs/diy-sta-style/authoring/agent-brief.md`）的沙箱/RecCanvas/录制哲学
与本文同源，可对照阅读。
