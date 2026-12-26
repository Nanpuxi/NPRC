# 自定义车站样式：`@aurouscia/sandbox-runner` 集成设计

> 本文原为主文档 `README.md` 第 5 节（2026-10-22 拆出），小节编号
> 5.1–5.6 不变。文中"第 3 节""4.1 约束 7"等坐标指主文档 §1–4；
> "8.3-2"指 [downplay.md](downplay.md)。

## 5. `@aurouscia/sandbox-runner` 集成设计

### 5.1 包现状与关键限制（调研结论）

- API 为 `runInSandbox(code, { apis, handlers, data, callTimeoutMs, timeoutMs, ... })`：
  **一次性脚本模型**——代码被包成 async 函数执行，支持顶层 await 与宿主 handler 的
  多次/并发反向调用，但一次 run 一个容器，无"加载模块→反复调用其导出"的概念，无热更新。
- 通信为**纯结构化克隆**：函数、DOM 节点（含 canvas ctx）均不可传递。
- 沙箱内无 DOM，iframe 模式（默认）有浏览器级隔离；单次 api 调用默认 5s 超时
  （`callTimeoutMs`），整体超时需显式设置。
- 每次 `runInSandbox` 创建全新容器；`terminate()` 强杀。

### 5.2 为什么必须录制+回放，而不是"沙箱持真 ctx 绘制"

1. 真 ctx 不可结构化克隆，物理上无法传入沙箱——因此沙箱内是**假 ctx（录制器）**，
   这是该方案的前提而非可选项。
2. 逐图元的 postMessage 同步往返（每帧点数×层数次）在 60fps 路径上不可接受；
   录制模型把沙箱调用压缩到"数据签名变化时"一次批量往返，与现有
   `signatureChanged` 缓存机制同频，性能开销可忽略。
3. 回放目标必须是 `CvsContext`（逻辑坐标 + svgcanvas 导出兼容），所以假 ctx 的
   API 子集以 `CvsContext` 能力为准（见 4.1 约束 3）。

### 5.3 沙箱内脚本模板（用户自定义样式长这样）

```js
// 用户提交的脚本，在 worker 中执行；通过 sandbox-runner 的 apis 机制
// 把"样式对象"注册为可被宿主反复调用的入口。
// ctx 是录制式 StaCanvas：所有调用被记录，宿主回放到真实画布；
// 也可同时使用 OffscreenCanvas 做自预览（worker 内可用）。
register('staStyle', {
    id: 'my-style',
    displayName: '我的样式',
    // 可选静态声明（2026-10-27）：clusterZOrder: 'under' 把车站团+连线垫在
    // "线路+车站"之下（缺省 'over' = 盖在顶部）；帧全局，随 styleMeta 握手传达
    drawPoint(info, ctx, frame) {
        ctx.fillStyle = frame.palette.bg
        ctx.beginPath()
        ctx.arc(info.pos[0], info.pos[1], 10 * info.size, 0, Math.PI * 2)
        ctx.fill()
    },
    drawCluster(info, layers, frame) {
        const ctx = layers.body
        ctx.lineWidth = 12 * info.maxStaSize
        // 淡化相关颜色录为 ColorRef，回放器每帧按本团的淡化决议解析（见第 3 节）
        ctx.strokeStyle = { $colorRef: 'palette', key: 'exchange' }
        ctx.beginPath()
        info.outline.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
        ctx.closePath()
        ctx.stroke()
        // 部分自绘（2026-10-22）：没画的槽自动委托 default（"空着 = 默认"）；
        // return 'default' 委托整个团；想真正不画某槽用 layers.core.drawNothing()，
        // 隐藏整个团 return 'none'
    },
    // pointLink 绘制（2026-10-23，可选能力）：每条链接一份 info（type/pts/sizeRatio/
    // staEnds/endSizes/endIds），三槽 carpet/body/core；不提供本方法或某槽一笔不画
    // = 委托宿主默认（原渲染行为）；颜色取 frame.palette（bg 挖空/exchange 描边/
    // staFill 填充）；想隐藏某条链接 return 'none'
    drawLink(info, layers, frame) {
        if (info.type === 2) return 'none'               // dot 链接不画
        const ctx = layers.body
        ctx.strokeStyle = { $colorRef: 'palette', key: 'exchange' }
        ctx.lineWidth = 3 * info.sizeRatio
        ctx.beginPath()
        ctx.moveTo(info.pts[0][0], info.pts[0][1])
        ctx.lineTo(info.pts[1][0], info.pts[1][1])
        ctx.stroke()
    },
    meta: (info) => ({ hitRadius: info.size * 20, omitPadding: info.size * 30 }),
})
// 脚本末尾挂起等待宿主调用；宿主 terminate() 时销毁
await new Promise(() => {})
```

脚本可维护模块级状态（如预计算的查找表），因为容器常驻、全局状态隔离。
宿主一次 invoke 传入**全部**点/团的 info 数组，脚本逐个绘制，一次性返回全部
录制结果——全程一次 postMessage 往返。

### 5.4 需要 sandbox-runner 配合的改动清单

该包当前版本 0.0.1，以下能力缺失或需增强（用户对包有控制权）。
**2026-10-16 复查：需求 1、2、4 已在包源码实现**（`createSandboxSession` /
`callTimeouts` / 错误存活语义，`tests/index.spec.ts` 常驻会话与"需求 4"两个
describe 共 15+ 用例覆盖，57 个测试全绿，构建通过）；3、5、6 仍是开放的宿主侧/
发布侧事项。

| # | 需求 | 状态 | 说明 |
|---|------|------|------|
| 1 | **常驻会话**：加载一次脚本，长期响应调用 | ✅ 已实现 | `createSandboxSession(code, options)`：脚本经顶层注入的 `register(name, obj)` 声明服务并以未决 Promise 挂起；宿主 `session.invoke(path, ...args)` 支持并发多次调用，超时按 `callTimeouts[path] ?? callTimeoutMs` 计且不终止会话；terminate 使未完成 invoke 以 `SESSION_TERMINATED` 拒绝；iframe 模式同样支持（ready 前 invoke 排队） |
| 2 | 调用超时粒度 | ✅ 已实现 | `callTimeouts: Record<string, number>` 按 api 名（点分路径）配置，未命中回落 `callTimeoutMs`；会话 invoke 与沙箱→宿主 api 调用两个方向均适用；0 表示不允许等待 |
| 3 | 沙箱→宿主的**批量返回** | 开放（无需改包） | 单次 invoke 返回单值已足够（全部录制结果作为单个数组返回）；若未来图元量过大，可考虑分片 invoke |
| 4 | 错误后恢复 | ✅ 已实现 | 会话内方法抛错 → invoke 以带 code 的错误 reject（`HANDLER_ERROR`/自定义 code 透传），**会话保持存活**、后续 invoke 正常；沙箱→宿主方向的 handler 抛错/超时同样只拒绝当次调用（容器存活由测试保证）；错误仅 code+message 脱敏回传，双向堆栈均不外泄 |
| 5 | 脚本体积/加载 | 开放（宿主侧约定） | 用户脚本若是多文件，需宿主侧拼接；建议样式脚本保持单文件约定 |
| 6 | 发布 | ✅ 已完成 | 2026-10-18 已发布 `@aurouscia/sandbox-runner@0.0.1` 并在 aarc-core 引入依赖；注意该包 package.json 仅 `module` 字段（无 `main`/`exports`），node 侧解析（vitest）需别名绕过（`aarc-core/vitest.config.ts`），浏览器侧 vite 打包正常——包后续补上 `main`/`exports` 后可移除别名 |

性能预期：沙箱 invoke 只在 cluster/点签名变化时发生（拖动站点期间每帧可能变化，
输入数据量 = 全 cluster 点坐标，千点规模的可克隆数组，单帧一次往返，可接受）；
纯视角移动（当前测试数据下的最常见操作）签名不变，零沙箱开销。

### 5.5 失败与降级策略

- 沙箱脚本加载失败 / invoke 超时 / 返回录制结果校验不通过（非法操作名、
  NaN/Infinity 参数、超条数上限、含非克隆值）：该样式进入 `errored` 状态，
  **当帧及后续帧回退 `default` 样式**，侧边栏给出错误提示，不阻断编辑。
- **单单元容错（2026-10-22 已实施）**：批量入口对每个点/团 try/catch，脚本对
  个别单元抛错只影响该单元（返回 `$unitError` 标记，宿主按单元缓存 defer 标记
  回退 default + warn，签名变化前不再重复请求），**不再导致整批 invoke 失败、
  整样式 errored**。结构非法/校验不通过维持致命（那是不可信的输出，非"脚本
  主动报告画不了"）。
- 录制校验器（宿主侧）必须存在：沙箱返回值不可信，逐条校验操作名在
  StaCanvas 允许名单内、数值参数有限，防止一个坏录制污染画布。

### 5.6 宿主实施注记（2026-10-18，Batch C 已落地）

实现位于 `src/models/cvs/staStyle/sandboxHost.ts`，配套 `validate.ts`（校验器）与
`adapters.ts` 的 `playStaInstructions`（指令 → StaCanvas 逆变换）。

- **沙箱内协议**：`buildSandboxStyleCode(userCode)` 拼接 prelude + 用户脚本 +
  epilogue。prelude 包装注入的 `register`（它是 sandbox-runner 以函数参数注入的
  绑定，可包装）捕获用户 `register('staStyle', …)` 的样式对象，并提供 StaCanvas
  录制实现（属性经 defineProperty 拦截、支持读回）；epilogue 注册宿主批量入口
  `staStyleHost`（`drawPoints`/`drawClusters`/`styleMeta`）。用户脚本必须**同步
  顶层**调用 register（epilogue 紧随其后读取捕获结果）。
- **同步外观、异步内核**：`SandboxedStaStyle` 实现同步 `StationStyle` 接口。
  缓存按单元 key（点：pt id；团：排序成员 id 串）+ stamp（info 将 tangent 惰性
  getter 求值摊平后与 frame 的 JSON——切线随邻点/邻点 dir 变化即失配重录）存取，
  且每单元按帧签名（frameKey = frame 的 JSON）分桶并存、上限 2 桶先进先出淘汰
  （2026-10-31：编辑器帧与导出帧签名恒不同，分桶后导出录制不再顶掉编辑器帧
  缓存，导出/编辑来回切换零重录；见 changelog 当日条）。
  （getter 闭包捕获收集时的 store 实例：info 脱离收集 pinia——如资源头像的
  临时 pinia 场景——后求值仍按收集时的存档计算，不串宿主数据；2026-10-28
  修复，见 changelog 当日条；此类闭包求值有副作用——会把全局 activePinia
  重绑到捕获 store 的 pinia，头像入口已统一保存/恢复，见 changelog
  2026-10-29 条）未命中 → default 当帧兜底（active 高频路径
  同理满足 4.1 要点），缺失单元积累后经 `queueMicrotask` 合帧，一次批量 invoke
  往返；在途期间重复帧不重复请求。到达 → 校验 → 入缓存 → `recVersion++` →
  `onUpdate`（默认 `staStyleUpdateRerender()`，见下）。
- **拖动风暴防护（2026-10-19 修订）**：active 单元（`info.active` 的点、含 active
  成员的团）未命中时只兜底、**不积累录制请求**——其签名随拖动高频变化，"到达 →
  整帧重绘 → 签名又变 → 再请求"会连发主画布渲染。同理 `onUpdate` 默认实现
  `staStyleUpdateRerender()` 在拖动/框选进行中（`envStore.viewMoveLocked`）跳过
  整帧重绘；拖动结束 `endEveryEditing` 会触发主画布重绘，新签名单元届时重新
  请求录制，样式不会漏。
- **激活在位门控（2026-12-07，修复 A）**：三类沙箱（staStyle/tagStyle/customTool）
  的 `onUpdate` 统一委托 `envStore.sandboxUpdateRerender()` 门控——除原有的
  拖动/框选与导出守卫外，**激活对象静止在位**（`envStore.somethingActive`：选中
  未拖动的点/线/标签）时跳过整帧重绘并挂起（`sandboxRerenderDeferred`），下次
  `pureClickHandler` 提交渲染（有改动）或点空白（无改动）时统一拣拾一帧。动机：
  激活期间每个录制批次到达都整帧重绘，在大存档下昂贵且不必要（激活对象已由
  activeCvs 覆盖呈现）；实测 demo 构成下"选中=2 次、拖动=3 次"整帧渲染均来自
  此缺口（回归测试 `src/tests/unit/cvs/dragRerenderRepro.test.ts`）。
- **重绘去重（2026-10-21）**：点/团两条录制管线的批次在不同 tick 相继到达，
  若每批到达各触发一次整帧重绘，切换样式会渲染 3–4 次（含重复批次）。
  两道防线：① 在途批次登记 key→stamp，在途期间同 key 同 stamp 的 miss 不再
  重复积累（消灭 finally 重排出的重复 invoke 及其到达后的浪费重绘）；
  ② `afterRecordingsArrive` 的重绘带忙碌门控——另一管线在途/待 flush/有待录
  单元、或本管线又积累了新签名单元时跳过本次 `onUpdate`，由最后 settle 的
  批次统一触发（失败路径由 `fail()` 直接 `onUpdate`，不依赖门控）。最终
  切换样式 = 2 次渲染（default 兜底帧 + 全部到齐后的正确帧）。
- **与缓存机制的咬合**：团级录制指纹 = palette + transparentMode + exporting +
  **style.id + recVersion**（`ensureClusterRecordings`），录制到达自然触发重录，
  default 兜底内容被自定义录制替换；点级无缓存，靠 rerender 下一帧命中。
- **errored 降级（5.5）**：加载失败/invoke 超时或 reject/校验失败/顶层 onError
  → `state='errored'` 并 terminate 会话，之后所有 draw 恒走 default，
  `errorMessage` 供 UI 展示。校验器规则：操作名/属性名白名单、参数个数与有限性
  （拒绝 NaN/Infinity）、ColorRef 结构（palette key/clusterRule 枚举、lineId
  有限数值）、单单元指令条数上限 10000、save/restore 配对平衡（前缀深度 ≥0、
  结尾归 0、嵌套 ≤32，2026-12-08 变换指令，见 docs/diy/record-transform.md）。
- **握手**：`createSandboxedStaStyle(code)` 建会话 → `invoke('staStyleHost.styleMeta')`
  拿 id/displayName → 注册进注册表；握手失败则 terminate 并 reject。
- **clusterZOrder 握手（2026-10-27 已实施）**：styleMeta 同步返回脚本静态声明的
  `clusterZOrder`（`'over'|'under'`，团+连线叠放次序，见主文档 §4.1）；
  `createSandboxedStaStyle` 校验后写入 `SandboxedStaStyle.clusterZOrder`
  （非法值 warn 并按缺省，非致命），`recordStaStyleSamples`/lab 驱动同步透出；
  `mainCvsDispatcher` 按 `getActiveStaStyle().clusterZOrder`（链取首个声明者，
  见 chain.ts）决定团+链接块与"线路→点"的先后。
- **测试策略**（`src/tests/unit/cvs/sandboxStaStyle.test.ts`，18 例）：会话抽象为
  `StaStyleSessionLike`，宿主逻辑用假会话覆盖（缓存命中/stamp 失效/批量合并/
  errored/校验失败/四槽分写）；prelude/epilogue 用本地 `new Function` eval 模拟
  sandbox-runner 的参数注入语义做真实代码验证；另有一条样式链（现
  config.staStyleChain）+ recVersion 触发团级重录的管线集成测试。真实 iframe 链路属浏览器行为，
  依赖包自身测试保证（5.4）。
- **本批未做**：~~样式管理 UI（脚本上传/选择/错误展示，web 侧）~~（2026-10-19
  已由资源化实施补齐，见 docs/resources/StaStyle变为资源.md）；点级
  `ControlPoint.staStyle`（开放问题 7.1，二期）；~~沙箱 `meta()` 经 invoke 取值~~
  （2026-10-20 已实施，见下条）；~~StaCanvas 子集
  的 drawImage/渐变扩两侧（约束 3/5）~~（2026-10-27 已实施，见 changelog 当日条：
  渐变走 gradient/gradientStop 指令重建、drawImage 收 data URL 经 imgCache 解码）。

- **沙箱 meta() 取值（2026-10-20 已实施）**：epilogue 新增批量入口
  `staStyleHost.styleMetas(infos)`（逐单元调用脚本 `meta(info)`，脚本无 meta
  方法回退 `{}`）；meta 与录制同批**并行 invoke**（一次 microtask 合帧两次
  往返，sandbox-runner 支持并发调用）。宿主按 info 级 stamp 缓存（meta 只依赖
  info，不含帧上下文——`meta()` 接口无 frame 参数，无法复用录制 stamp），
  同步 `meta()` 命中返回缓存值，未命中（尚未到达/stamp 已变）回 `{}`（等价
  default，与录制 default 兜底同一哲学）。失败策略不对称：录制失败仍按 5.5
  errored 永久降级；meta 失败/单份校验不通过**非致命**——按单元回退 `{}` 并
  warn，样式保持可用（meta 是辅助增强，不应拖垮渲染）。校验器 `validateStaMeta`：
  字段白名单 `hitRadius/omitPadding/nameSize/noStaName`——前三个必须有限数值、
  `noStaName` 必须布尔（要求宿主不渲染站名，见下条）；workers 消费
  meta（视口剔除外扩/点击命中半径/站名尺寸接 `StaMeta`，文档第 3 节输出面）
  仍属后续——接入时未命中回 `{}` 即沿用宿主现有公式。
- **meta.noStaName 消费（2026-10-23 已实施；2026-10-26 修订编辑器内语义）**：
  `staNameCvsWorker` 渲染站名前按点级 info 询问样式 meta，`noStaName: true` 时：
  **导出中**（`renderOptionsStore.exporting`）整段跳过（含 FOB 糊弄块与引线）
  并按"无站名"语义清除已登记的命中包围盒；**编辑器内**以 0.4 不透明度照常渲染
  （`suppressedNameAlpha`，globalAlpha 包裹 + carpet opacity 折算），包围盒照常
  登记，站名仍可定位/拖动编辑。default 恒渲染（短路，不逐点
  收集 info），沙箱样式 meta 未到达时回 `{}` 不抑制、随录制到达后经
  recVersion 重绘生效。配套输入面：`StaPointInfo` 补 `name/nameS`，
  StaCanvas 子集扩文本绘制（见 changelog 2026-10-23 条）。

