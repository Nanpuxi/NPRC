# diy-sta-style：修订记录与历史归档

> 本文内容原为主文档 `README.md` 的顶部修订记录与第 6、7 节，
> 2026-10-22 拆出。文中"4.1 约束 7""第 3 节"等章节坐标指主文档 §1–4；
> "5.x"指 [sandbox.md](sandbox.md)，"8.x"指 [downplay.md](downplay.md)。
>
> **后续实施记录按时间顺序继续追加到下方"修订记录"的末尾（"附"之前）。**

## 修订记录

2026-10-16 样式作者侧 API 由"声明式 plan"改为"录制式 ctx（StaCanvas）"
（见 4.1 的设计决策与评估），内部缓存/传输格式仍为指令列表，宿主回放模型不变。
2026-10-16 新增第 8 节：downplay 机制与样式的交叉分析，明确淡化色以"引用"
进录制、每帧由宿主解析（4.1 约束 7），并定义点/团两级的 downplay 颜色决议。
2026-10-16 颜色输入面修订（用户提案评估后采纳）：`resolvedColor` 单字段方案作废，
改为 `relatedLines[].color`（base 快照 + ref 引用双形态，淡化按"每条线路 × 该点
位置"逐条决议），环境色收敛为 `palette` 对象传入（见第 3、8.3-1 节）。
2026-10-16 FOB 改由宿主负责（用户提案评估后采纳）：FOB 判定是帧级状态，与签名级
录制路径错配，样式不再感知 fob，宿主在渲染循环直接画兜底圆点（见 4.1 要点）。
2026-10-16 输入/输出面完备性修订（对照 worker 实现核查后）：`relatedLines` 补
`parent`（线路族判定与主线查找，否则 default 无法复刻 `pointCvsWorker.ts:200`
的取色逻辑）、`StaClusterInfo` 补 `outline`（与 5.3 示例对齐，开放问题 2 拍板为
宿主计算）、`StaMeta` 补 `nameSize`（站名缩放参考尺寸，对齐第 3 节输出面表格）。
2026-10-16 语义规约补充：明确 ColorRef 按"录制单元"逐单元解析的规则（点级 line ref
按该点位置、团级 line ref 按团内该线成员点聚合、palette ref 按单元淡化决议映射，
见第 3 节"颜色引用解析规则"）；澄清 `color.base` 为"同决议的未淡化快照"而非裸
line.color；`ill` 退化团的画法改由样式负责（default 内置圆点兜底复刻现状）。
2026-10-16 新增点级线路切线方向：`relatedLines[]` 补 `tangent`（prev/next 单位
方向，供垂直于线路的 tick、沿线装饰等样式使用），并注明其对录制签名的影响
（邻点位置必须入签名，见第 3 节"切线方向的签名影响"）。
2026-10-18 阶段一实施后回写五项偏差：团级路径因三槽交错改用录制+回放（4.1 双
适配器、4.3）、团级 downplay 留待开放问题 7.6 拍板（8.3-2）、团级 line ref 解析
暂简化为成员点 base 快照（第 3 节解析规则）、回放器 save/restore 未做（约束 4）、
StaCanvas 第一版子集暂缓 drawImage/渐变（约束 3）；另补 FOB 阈值测试缺口与点级
解析兜底链差异（第 6 节）。
2026-10-18 补齐 FOB 阈值公式特征测试（`staStyleRender.test.ts` 增至 16 例），
步骤 6 护栏完整。
2026-10-18 团级录制挂签名缓存已实施：`ClusterPoly.rec` 随签名缓存生命周期复用，
录制指纹 = palette + transparentMode + exporting（见 4.3 实施状态与
`ensureClusterRecordings`）；ill/linkMark 特征测试改走真实管线（缓存只认
polysCache 成员）。
2026-10-18 约束 4 状态隔离已实施：回放器 save/restore + try/finally（空列表跳过），
执行适配器路径在调用点包裹；特征测试全部以 `wrapped()` 锁定隔离边界。
2026-10-18 团级 downplay 聚合规则拍板（开放问题 7.6）：不单选，参数化为
`ColorRef.clusterRule`（`'all'`/`'any'`/`'none'`）——样式录制时静态声明规则、
回放器每帧求值状态，default 用 `'all'`；预留 line ref 的 `atPt` 参数供未来
"团内空间差异化淡化"（见 8.3-2、第 3 节解析规则、第 7 节第 6 条）。
2026-10-18 签名范围扩展已实施（Batch A 第 2 步）：`signatureChanged` 纳入线路
属性（`id/type/locked/parent/基础色`）与线内邻点 `id/pos`，`clusterPolyCache`
key 同步纳入 free 标记与 free 点邻点位置（修掉邻点移动的过期命中）；签名变化时
几何缓存命中的 poly 一律作废旧录制重录。纯缓存失效方向变化，渲染结果不变
（见 2.3、第 3 节"切线方向的签名影响"、4.3 实施状态）。
2026-10-18 双适配器一致性参数化测试已实施（Batch A 第 3 步，见第 6 节"双适配器
漂移"条）：同一调用序列驱动执行适配器与"录制+回放"，ctx 日志逐一相等；
`staStyleRender.test.ts` 增至 34 例。Batch A（沙箱接入前的无行为变化加固）至此
全部完成。
2026-10-18 Batch B 已实施（**含行为变更**）：`ColorRef.clusterRule`
（`'all'`/`'any'`/`'none'`）落地 types.ts 与团级解析器（`createClusterPaintResolver`
提为模块级导出），点级判定抽出 `getStaDownplayedFromSpan`（与
`getStaColorFromSpan` 共享相邻 span 判定）；default 团级 palette ref 全部切
`'all'`——全成员淡化的换乘团/链接团颜色由配置原色变为淡化灰（bg 挖空层除外），
**需在 changelog/界面告知**。淡化仍走引用逐帧解析，不进签名、不重录
（`staStyleRender.test.ts` 增至 37 例）。atPt 预留项未实现。
2026-10-18 Batch C 已实施：沙箱样式宿主落地（第 5 节）——录制校验器
（`staStyle/validate.ts`）、`SandboxedStaStyle`（缓存命中回放/未命中 default 兜底
+ microtask 合帧批量 invoke/recVersion 指纹联动/errored 永久降级，见 5.6）、
沙箱内 prelude/epilogue（包装 register 捕获用户样式 + 注册 staStyleHost 批量
入口）、`config.staStyle` 存档级接线（点级覆盖仍属二期，开放问题 7.1 不变）；
`@aurouscia/sandbox-runner@0.0.1` 已发布并引入依赖（5.4 #6 关闭）。
样式管理 UI（上传/选择脚本、错误提示展示）不在本批，属 web 侧后续工作。
2026-10-19 `@aurouscia/sandbox-runner@0.0.2` 补上 `main`/`exports`，
`aarc-core/vitest.config.ts` 中为其添加的解析别名已移除（全量测试 1182 例绿）。
2026-10-19 样式资源化已实施（docs/resources/StaStyle变为资源.md）：样式脚本作为
存档内嵌资源 `save.staStyles`（含协作 diff 同步——开放问题 7.4 随之拍板为"样式随
存档参与协作"），注册表 key 改用派生 key `res:{条目id}` 与脚本自报 id 解耦；
样式管理 UI（选择/新建/编辑/收藏取用/上传为资源/错误展示）落地为
`StaStylesConfig.vue` 栏目，数据源新增 `staStyles` 类型（默认不开自动更新）。
2026-10-20 line ref 的 `atPt` 参数已实施（8.3-2 末条兑现）：团级解析器对
`{ $colorRef:'line', lineId, atPt }` 命中团内该成员点时按该点位置做点级决议
（clusterRule 不参与），atPt 非团成员/不在该线上回退常规聚合；点级录制同样
按指定点位置决议；校验器要求 atPt 为有限数值、palette ref 拒绝 atPt；
`staStyleRender.test.ts` 增至 40 例。
2026-10-20 沙箱 meta() 经 invoke 取值已实施（5.6 兑现）：epilogue 新增批量入口
`staStyleHost.styleMetas(infos)`（脚本无 meta 方法时回退 {}）；meta 与录制同批
并行 invoke，按 info 级 stamp（不含帧上下文——meta() 接口无 frame 参数）缓存，
同步 `meta()` 读缓存、未命中回 {}（等价 default）；meta 失败/校验不通过非致命
（录制才是渲染关键路径），按单元回退 {}，不触发 errored；新增 `validateStaMeta`
（字段白名单 hitRadius/omitPadding/nameSize + 有限数值）；
`sandboxStaStyle.test.ts` 增至 29 例。workers 消费 meta（剔除外扩/命中半径/
站名尺寸接 StaMeta）仍属后续。
2026-10-21 切线方向送入沙箱已实施（修复缺口）：此前 `stripPointInfo` 为避免
stamp 计算触发全线路扫描而剥离 `relatedLines[].tangent`，沙箱脚本实际收不到切线。
现改为 strip 时对惰性 getter 求值并摊平为纯数据，既进 invoke payload 也进点级
stamp——邻点移动 → 切线变化 → stamp 失配 → 重录（兑现第 3 节"切线方向的签名
影响"的点级部分）。`sandboxStaStyle.test.ts` 增至 32 例。
2026-10-21 切线方向改取渲染路径（修复语义错误）：此前 `computeTangent` 用
`adjacentSegs` 取相邻**控制点**算弦方向，两点间有 justify 衍生拐点时与屏幕所见
线条方向不符。现改为取 formal 点序列（含衍生拐点）上该点的前后相邻顶点算单位
方向（转角弧与两侧 formal 段相切，不影响方向），语义 = 渲染线条离开/进入该点的
方向；形式化缓存被驱逐时即时 `formalize` 兜底（同 `resolveFormalPts`）。切线的
输入随之扩为邻点的 pos/dir/free：`signatureChanged` 邻点项补 `dir/free`（点级由
per-frame stamp 内的切线值天然覆盖）。`sandboxStaStyle.test.ts` 增至 34 例，
`clusterCvsWorker.test.ts` 增至 6 例。
2026-10-21 环线闭合点切线补 prev（修复缺口）：环线（首末点相同）的闭合点此前
按 indexOf 命中 `ptIdx===0` 被判为"首端"而缺省 prev，渲染只剩 next 侧射线。现
在 `ptIdx===0 && isRing(line)` 时 prev 绕回取尾部段方向（formal 序列倒数第二个
顶点），`lineNeighborIds` 签名同步绕回纳入尾部邻点。`sandboxStaStyle.test.ts`
增至 35 例，`clusterCvsWorker.test.ts` 增至 7 例。
2026-10-22 line ref 的 `side` 参数已实施（方向差异化淡化）：
`{ $colorRef:'line', lineId, side:'prev'|'next' }` 按该点指定侧（与
`relatedLines[].tangent` 同向：prev=点序列索引更小的一侧）的相邻 span 单独
决议——点级直接取该侧 span 实际色（新导出 `getStaColorFromSpanSide`，端点缺
该侧/线路无 span 结构时回退常规点级决议）；团级对团内该线成员点逐点按该侧
span 判定后按 clusterRule 聚合；可与 atPt 叠加（按 atPt 点的该侧 span 决议，
clusterRule 不参与）。校验器要求 side 为枚举值、palette ref 拒绝 side；
`staStyleRender.test.ts` 增至 45 例。
2026-10-22 部分自绘 + 委托 default 已实施（4.1 要点"部分自绘"）：**"空着 =
默认"**——样式对某个点/团的某个槽一笔不画（空录制）即委托 default 渲染，
与显式 `return 'default'` / `ctx.deferToDefault()` 等价，epilogue 统一归一为
单元素 defer 指令（校验器仅放行单独成组），宿主命中时以 default 补画
（非 defer 槽传 noop 画布隔离）。想真正"不画"（隐藏某单元/槽）须显式
`return 'none'` / `ctx.drawNothing()`（单元素 none 指令；显式不画优先于
空归一）。如此未来新增渲染对象/槽位时，不知晓它们的旧样式自动获得默认
渲染而非消失；作者疏忽的空分支也只退化为默认样式。批量入口对每个 info
try/catch：单单元抛错返回 `$unitError` 标记，宿主按单元回退 default + warn
（非致命，不再整样式 errored）；返回结构非法/录制校验失败维持致命。预览
（`recordStaStyleSamples`）按同一语义替换为 default 录制。
`sandboxStaStyle.test.ts` 增至 46 例。
2026-10-22 站名位置送入样式输入面已实施：`StaPointInfo` 补 `nameP`
（pt.nameP 原样，未设置时缺省）与 `nameNormal`（站名法向——nameP 归一化后
吸附到最近的"垂直于线路方向"单位向量，如线路向右、nameP [2,3] → [0,1]；
取族内主线 prev/next 切线的 ±perp 候选中点积最大者，惰性计算，strip 时摊平
进沙箱 payload 与点级 stamp）；团级 `signatureChanged` 同步纳入 nameP
（nameNormal 的其余输入——切线与主线选取——已在签名内）。
`sandboxStaStyle.test.ts` 增至 52 例，`clusterCvsWorker.test.ts` 增至 8 例。
2026-10-22 线宽输入面已实施：`palette` 补 `lineWidth`（config.lineWidth 线路
基准宽）、`relatedLines[]` 补 `width`（line.width 线宽倍率；实际渲染线宽 =
lineWidth × (width||1)，同 lineCvsWorker），width 入团级签名与点级 stamp，
供"按线路宽度比例绘制"的样式（如朝 nameNormal 画 tick）使用。
`sandboxStaStyle.test.ts` 增至 54 例，`clusterCvsWorker.test.ts` 增至 9 例。
2026-10-23 按线路“运行方向”已实施：`ControlPoint.runningDirPerLine` 以线路 id 为键
保存三态（undefined/none、forward、reverse），经 `relatedLines[].runningDir` 进入
沙箱 payload 与点级 stamp，团级签名同步覆盖；default 逐线路按切线在点中心绘制尖三角形
（顺向朝 next、逆向朝 prev 的反方向，端点用另一侧切线反向补齐），sta 三角形使用对应
线路的站点色、plain 使用 bgColor；团级在 core 层补画避免被填充遮挡。点编辑侧栏按线路
提供三态选择，并与转角半径共用“左上、右下”等画布方向标签。
`staStyleRender.test.ts` 增至 50 例，`sandboxStaStyle.test.ts` 增至 55 例，
`clusterCvsWorker.test.ts` 增至 10 例。
2026-10-23 车站编号与线路简称输入面已实施：`ControlPoint.staNumberPerLine`
（按线路的车站编号，同站属于多条线路时可分别设置）与 `Line.nameShort`（线路
简称）经 `relatedLines[].staNumber` / `relatedLines[].nameShort` 进入沙箱 payload
与点级 stamp，团级签名同步覆盖（两者均入线路项）；线路删除/点离线的自愈清扫
与 runningDirPerLine 共用同一批入口（`valid/staNumber.ts`）。数据仅用于自定义
车站样式，内置 default 样式渲染不变。编辑 UI：线路设置（LineOptions）末尾提供
简称输入框与"自动生成"（按名称开头字母/数字至多3字符生成，Prompt 内可选
仅本线路/所有无简称线路/所有线路、单数字补0）；"自动生成车站编号"（Prompt 内
可选目标范围/基准站/正数方向/补0/起始值，编号规则见 `utils/lineUtils/staNumber.ts`：
基准点取起始值、正数方向递增、反方向编为 -1、-2…，环线闭合点仅开头参与）；
点设置（ControlPointOptions）"车站编号"节按线路提供编号输入框与
"自动生成时，跳过本站"勾选（`staNumberSkipPerLine`，跳过的站不占序号、不赋值）；
多选同步暂未接线。
`sandboxStaStyle.test.ts` 增至 56 例，`clusterCvsWorker.test.ts` 增至 11 例。
2026-10-23 StaCanvas 文本绘制子集 + 站名输入面 + meta.noStaName 已实施：
① **文本绘制**：StaCanvas 子集扩 `fillText/strokeText` 及属性 `font`
（`{ fontSize, font?, weight?, style? }`，fontSize 逻辑单位，回放经 CvsContext
乘缩放）/`textAlign`/`textBaseline`；执行适配器、录制适配器、回放器、
`playStaInstructions`、noop 画布、沙箱 prelude 录制实现、校验器（font 结构、
align/baseline 枚举、文本首参字符串+坐标有限）同步扩两侧；双适配器一致性
测试扩文本调用。`measureText` 不进子集（沙箱无真实画布可测量，样式用
textAlign/textBaseline 锚定）。② **站名输入面**：`StaPointInfo` 补 `name/nameS`
（pt.name/nameS 原样），经 `stripPointInfo` 进沙箱 payload 与点级 stamp
（改名/改副站名即失配重录），团级签名同步覆盖。③ **`StaMeta.noStaName`**：
样式声明 `true` 要求宿主不渲染该点站名——`staNameCvsWorker` 按点级 info
询问样式 meta（default 短路恒渲染），命中时整段跳过（含 FOB 糊弄块与引线）
并按"无站名"语义清除已登记的命中包围盒（`needReportRect` 时）；沙箱样式
meta 未到达回 `{}` 不抑制，随录制到达后经 recVersion 重绘生效；
`validateStaMeta` 放行布尔字段。配套：`collectPointInfo` 收集 name/nameS。
`sandboxStaStyle.test.ts` 增至 59 例，`staStyleRender.test.ts` 全表面用例
扩文本，`staNameCvsWorker.test.ts` 增 4 例，`clusterCvsWorker.test.ts` 增至 12 例。
2026-10-23 主/副站名字体输入面已实施：`StaPalette` 补 `nameFont/nameSubFont`
（config.staNameFont/Weight/Style/FontSize/Color 与 staNameSub* 对应项，
与 staNameCvsWorker 取值同源；随 frame 进点级 stamp 与团级录制指纹，改配置
即触发重录），`getStaPalette`/预览固定 palette/测试 frame 同步补齐。
供样式自绘站名（配 `meta.noStaName` + `info.name/nameS` + fillText/strokeText）
时与宿主站名观感一致。`sandboxStaStyle.test.ts` 增至 60 例。
2026-10-23 聚团成员标记已实施：`StaPointInfo` 补 `inCluster?: boolean`
（真实渲染团成员为 true，点链接伪集群/链接团端点为 false，未聚团时缺省
不进 stamp）——`collectPointInfo` 内以 `getStaClusters()` 返回数组引用作
缓存键懒建成员 id 集（成员变化必换新引用，避免逐点 O(全图) 扫描），经
`stripPointInfo` 进沙箱 payload 与点级 stamp（进出聚团即失配重录），团成员/
未聚团点/链接端点三处调用口径一致。供样式区分"点级跳过站名、交
`drawCluster` 统一渲染"的场景。`sandboxStaStyle.test.ts` 增至 62 例。
2026-10-23 pointLink 样式化已实施：`StationStyle` 补可选 `drawLink`（每条
链接三槽 carpet/body/core 录制，镜像团级协议）——`StaLinkInfo` 传 type/
端点坐标/尺寸倍率/端点 sta 标记与团内尺寸/端点 id，颜色复用 palette
（bg 挖空/exchange 描边/staFill 填充）；不提供或空槽 = 委托 default（原
renderLink 逐行移植为 `defaultStaStyle.drawLink`，行为不变）。宿主侧：
`pointLinkCvsWorker` 改签名缓存 + 三槽录制 + 回放（key = 排序端点 id+type，
指纹含 palette/exporting/样式 id/recVersion）；沙箱侧加第三条录制管线
（`staStyleHost.drawLinks` 批量入口、linkCache/pending/在途去重、active
端点不积累），defer/none/槽级协议与点团一致；旧脚本无 drawLink 自动全槽
委托。`sandboxStaStyle.test.ts` 增至 66 例，新增 `pointLinkCvsWorker.test.ts`
5 例（fat/thin/dot 三槽几何色值手算对照、自定义样式委托、失效链接跳过）。
2026-10-24 样式链已实施（README 4.4）：`Config` 以 `staStyleChain: string[]`
（默认 `[]`，空 = 全部由内置 default 绘制）取代原 `staStyle` 单样式字段
（功能未上线即移除，无迁移负担），车站样式设置页改链列表编辑。委托复用
部分自绘协议：沙箱样式空录制/defer 沿链下传（`SandboxedStaStyle.setDeferTarget`
解析时重接，miss 当帧兜底也沿链），显式 none 截断链，链尾 default 兜底；链式
meta 取第一个认领该点的子样式（沙箱经 `peekPointClaim` 四态判定，'unknown' 回
{}；非沙箱样式无探针按 'unknown'），团级 meta 取链首。worker 五处（点/团/站名/
链接双槽入口）统一改 `getActiveStaStyle()`。新增 `staStyleChain.test.ts` 10 例
（解析退化/截断/重复 id 去重、单样式 deferTarget 重置、recVersion 求和、委托链
与 none 截断、链式 meta 三态、peekPointClaim 四态、pointLinkCvsWorker 链集成）。
2026-10-24 AI 辅助创作基建一、二、三步落地（ai-authoring.md）：共享样例库
`samples.ts`（点/团/链接/帧命名场景 + paint 解析器，preview.ts 改用它，缩略图
样例取值不变）；样式 lab（`src/tests/lab/`：本地 eval 会话驱动全场景 + 真实
校验器逐场景报错，`STASTYLE_LAB_DIR` 未设置时 skip；`STASTYLE_LAB_PNG=1` 经
@napi-rs/canvas 出画廊 PNG，defer 槽按宿主语义替换 default 录制，lab 专用
devDependency 动态 import）；temp/staStylesGen 迁入仓库根 `staStyleLab/`
（22 个验证样式全部通过），aarc-core scripts `lab:sta-style`(:png)；
`authoring/agent-brief.md`（coding agent 任务简报：契约/API 速查/验证循环/
常见坑），根 AGENTS.md 已加指路；浏览器画廊页 `/StaStyleLab`（aarc-web，
dev-only 路由，glob raw 直读 staStyleLab/ + fullReload 整页刷新，
`recordStaStyleSamples` 扩展 links 参数后点/团/链接全场景真实沙箱渲染）。
2026-10-24 实战存档渲染落地（ai-authoring.md 3.2 扩展，落地步骤 6）：画廊页加
"原子样例 / 实战存档"切换——实战模式以真实存档 renderMainCvs 整帧渲染（含线路/
地形/站名；逐样式 `config.staStyleChain = ['lab:'+file]` + createSandboxedStaStyle
常驻会话，onUpdate 重绘后 dispose；满画布伪块关闭视口剔除，visitorMode 跳过水印，
离开页面还原样式链/visitorMode/画布块）；存档取自 `staStyleLab/preview.save.json`
（glob raw + fullReload 监听，已 gitignore，提示勿过大），缺省回退内置 devSave。
lab 侧 preview.save.json 存在时自动追加实战用例并出 `gallery/<name>@real.png`：
新模块 `staStyle/sceneCollect.ts`（全图点/团/链接收集 + 运行时同源逐单元 resolver；
pointCvsWorker 导出 createPointPaintResolver、pointLinkCvsWorker 导出 collectLinks），
`runStyleOnScene()` 批量驱动，`renderLabScenePng()` 真实坐标整幅回放（层序同
renderMainCvs；线路底衬为简化 formal 折线；单元错误 default 兜底 + 红色 ERR 标记）。
2026-10-26 `meta.noStaName` 编辑器内语义修订：被抑制站名在编辑器内（非导出）不再
整段跳过，改为以 0.4 不透明度照常渲染（`staNameCvsWorker` 的 `suppressedNameAlpha`，
globalAlpha 包裹渲染全程；carpet 描边因 drawText 内部会覆盖 globalAlpha 而按同倍率
折算 opacity），包围盒照常登记，站名仍可定位/拖动编辑；导出时
（`renderOptionsStore.exporting`）维持原语义——整段跳过并按"无站名"语义清除
命中包围盒。`renderPtName` 拆出 `renderPtNameBody` 以 try/finally 恢复 alpha。
`staNameCvsWorker.test.ts` noStaName 用例改写为编辑器/导出两路并补 alpha 断言
（该 describe 增至 6 例）。配套 UI：抑制判定提取为 `chain.ts` 导出的
`isStaNameSuppressedByStyle`（worker 渲染与面板提示共用），`ControlPointOptions.vue`
顶部在被抑制站点显示醒目提示"本站站名受车站样式要求不予渲染，此站名仅在编辑器中
可见，导出时会消失"（面板打开/样式链变化时重算；沙箱 meta 晚到达的边缘情形不实时
刷新，重新打开面板即得最新判定）。
2026-10-26 lab 驱动垫 `OffscreenCanvas`：样式脚本经 4.1"红利"条可在沙箱内自建
OffscreenCanvas 做 measureText 实测（如 `style-hub-name-box` 的站名框），但 node
无此全局——`staStyleLabDriver` 在 `runStyleLab`/`runStyleOnScene` 入口幂等安装
`globalThis.OffscreenCanvas` 垫片（@napi-rs/canvas `createCanvas` 实现，仅
getContext('2d')），并注册 CJK 字体（PingFang/Noto/WQY 候选路径，与 labGalleryPng
同源）使中文站名测量有真实宽度；安装失败不阻断（脚本未兜底则报错进报告）。
2026-10-26 `style-hub-name-box` 补无名兜底：被接管单元（多线车站/车站团）内无任何
站名时，原来"委托默认、不画框"，现改为硬编码填充"换乘站"照常画框；预览存档
`staStyleLab/preview.save.json` 增加无名多线站与无名双人团两个实战场景。
2026-10-26 `style-hub-name-box` 增加车站连线（drawLink）支持：逐行移植
defaultStaStyle 的 drawLink（端点收缩/自动虚线几何一致，coordTwinShrink/autoDash
内联等价实现），定制两处——灰色（palette exchange）改硬编码黑色不随淡化联动、
fat 粗线整体粗细减半（三层线宽 ×0.5）。预览存档新增东门—绿园粗线连线；非 dot
点链接会把两端车站变成单点"伪集群"（默认样式下涂团轮廓），故两端站同样被
drawCluster 接管出现站名框，属预期。
2026-10-26 `StaPointInfo` 新增 `inLinkCluster`（类型/沙箱透传/collect 三处落地）：
非 dot 点链接端点会被涂成团样式（伪集群/链接团）却不在 getStaClusters 内，原
`inCluster` 覆盖不到，样式无法识别——导致 style-hub-name-box 对这类站出现
"样式自绘站名框 + 内置站名"双渲染。collect 端缓存以 pointLinks 内容序列化为键
（该数组原位 push，引用不变）。`sandboxStaStyle.test.ts` 补 collectPointInfo 用例
（fat/cluster 端点 true、dot 端点 false、原位 push 后缓存失效）。样式侧 drawPoint
与 meta.noStaName 判定均改为 `inCluster || inLinkCluster`。
2026-10-27 叠放次序声明已实施：样式对象新增可选静态字段 `clusterZOrder`
（`'over'` 缺省/现状盖顶 | `'under'` 垫在"线路+车站"之下），随 styleMeta 握手
传达（非法值 warn 并按缺省）；`StaStyleChain` 取链上第一个声明者的值。
`mainCvsDispatcher.renderMainCvs` 在 'under' 时把"团 carpet→链 carpet→团 body→
链 body→团 core→链 core"整块移到"线路→点"之前（三槽交错协议不变，其余层序
不动；SVG 导出走同一入口自动继承；active 画布不画团/链接不受影响）。
`recordStaStyleSamples` 与 lab 驱动（runStyleOnScene/renderLabScenePng）同步透出，
`@real.png` 按声明顺序回放。选静态字段而非 meta()：次序是帧全局语义，逐单元
取值会产生"同帧矛盾"与到达前后跳变。测试：sandboxStaStyle（epilogue 透传/握手
合法非法缺省/recordStaStyleSamples 透出）+ staStyleChain（链上首个声明者）。
2026-10-27 曲线族扩两侧：`CvsContext` 新增 quadraticCurveTo/bezierCurveTo/
arcTo/ellipse/roundRect（逻辑坐标 + scale 换算，radii 数值或 4 元组），
StaCanvas 子集/recorder/executor/回放器（replay+play）/noop/校验器白名单/
沙箱 prelude 同步落地；svgcanvas 五方法实现齐全故 SVG 导出兼容。校验器规则：
参数个数与有限性、arc/ellipse 末位 counterClockwise 布尔、roundRect radii
为有限数值或 4 元有限数组。原"未知操作"反例用例由 bezierCurveTo 改为
drawImage（后者仍未支持）。测试：sandboxStaStyle"曲线族指令"正反用例 +
staStyleRender 双适配器一致性全表面补曲线调用。
2026-10-27 drawImage/渐变扩两侧（约束 5 句柄间接落地）：渐变——
`createLinearGradient/createRadialGradient` 返回句柄（仅 `addColorStop`），
录制为 `gradient`/`gradientStop` 指令（id 单元内唯一、定义先于引用），
`fillStyle/strokeStyle` 录 `{ $gradientRef: id }`；回放器按 id 重建真实渐变，
stop 颜色为 StaPaint 全形态（ColorRef 逐帧解析）；executor 路径包装真实
CanvasGradient（WeakMap 取回）。drawImage——收 `data:image/*;base64` data URL
（正则 + 256KB 上限，校验器拒绝 http URL/非 base64/超长），宿主 `imgCache`
按 URL 缓存解码（浏览器内建 Image 异步；node/lab 经 setStaImageLoader 注入
@napi-rs/canvas Image），未就绪该笔跳过，就绪后经 onStaImageReady 通知沙箱样式
bump recVersion + 重绘补回（团级重录、点级下帧补图）。`StaPaint` 保持
string | ColorRef 不变（消费端收窄不受影响），渐变引用以独立并集出现在
指令/setter 输入面（`StaPaintInput`）。图标指引（矢量优先、SVG 次之、位图
压缩后 base64 内嵌）见 authoring/agent-brief.md §4.1。pattern 句柄仍待后续。
测试：sandboxStaStyle"渐变与 drawImage 指令校验" + prelude 渐变录制用例 +
staStyleRender"渐变与 drawImage"四例（recorder↔play 往返/executor 包装/replay
重建/imgCache 跳过与补绘）。
2026-10-27 createPattern 落地（约束 5 收尾）：pattern 无 addColorStop 类后续
调用，句柄与传输同形——沙箱 prelude/recorder 直接返回 `{ $patternRef: id }`
标记（与渐变共用 id 序列），录为单条 `pattern` 指令（data URL + repeat 枚举），
fillStyle/strokeStyle 赋值原样记录；回放器/play 按 id 经目标画布重建；executor
以负 id 登记注册表、赋值时经 imgCache 建真实 CanvasPattern（未就绪跳过，与
drawImage 同补回机制）。校验器：id 非负唯一、定义先于引用、URL 同 drawImage
限制（256KB data:image/*;base64）、repeat 枚举四值、色标禁止引用 pattern。
测试：sandboxStaStyle"pattern 指令校验" + prelude pattern 录制用例 +
staStyleRender pattern 三例（往返/executor/replay）。
2026-10-28 发现并修复：惰性字段求值依赖"求值时刻的 active pinia"，跨
pinia 场景静默失效。`relatedLines[].tangent` 与 `nameNormal` 是仅有的两个
惰性 getter（collect.ts，全库 grep defineProperty 证实），修复前求值时才
`useSaveStore()`/`useFormalizedLineStore()`；而 `getStaStyleAvatarScene()`
（avatar.ts）在临时 pinia 中收集场景后即切回宿主 pinia，收集出的 info 带
着活 getter 逃逸——录制（stripPointInfo）按宿主全局 pinia 求值：画廊页
资源头像模式下全局未装载存档，getter 静默得 undefined；编辑器内则是用户
自己的存档，线路 id 互撞时甚至可能按错误线路算出垃圾方向。后果：以
tangent/nameNormal 为认领条件的样式（staStyleLab/styles/
style-name-tick.json）在资源头像场景 0 认领，缩略图与内置 default 完全
一致且无任何报错（defer 是合法语义、不记日志）；受影响面 = 画廊页资源
头像模式、编辑器"车站样式"编辑弹窗预览、上传缩略图（drawStaStyleAvatar/
renderStaStyleAvatarBlob）、lab 的 @avatar.png。实战存档渲染不受影响
（收集与录制同一 pinia）。修复：getter 闭包捕获收集时刻的 store 实例——
createLineInfo 内提前取 `useSaveStore()`/`useFormalizedLineStore()` 传入
computeTangent（签名扩两参），info 脱离收集 pinia 后求值仍按收集时的存档
计算、不串宿主数据；编辑器路径收集与求值同 store，行为不变。同类模式排查：
paint resolver（createPointPaintResolver/createClusterPaintResolver）在
创建时捕获 store 实例本就无此问题；info 其余字段均为收集时求值的纯数据。
测试：collectLazyFields.test.ts 四例（同 pinia 不回归/宿主空 pinia 仍按
收集存档求值/宿主同 id 异几何不串数据/头像流程集成——临时 pinia 收集 +
宿主空 pinia 录制，tangent 依赖型样式仍可认领），旧实现下后三例全挂。
2026-10-29 发现并修复：上一条的修复引入了反向的坑——闭包捕获的 store
实例在求值时反向污染全局 activePinia。pinia 中 store 的 action/getter
每次被调用都会先把全局 activePinia 重绑到该 store 所属 pinia；头像场景
缓存在模块级（avatar.ts sceneCache），其 tangent/nameNormal 惰性 getter
（内部调 formalizedLineStore.getLinesFormalPts/saveStore.getPtsByIds）
与 paint resolver（createPointPaintResolver/createClusterPaintResolver，
内部调 saveStore.getLineById/getCachedStaColorFromSpan/lineStateStore.
getLineActualColor 等）在每次头像渲染（编辑弹窗预览、上传缩略图、画廊
页头像模式）时都把全局 activePinia 重绑为收集时的临时 pinia 且无人恢复。
组件内 useStore 走注入上下文（inject 优先于全局）不受影响、还会顺手把
全局"治愈"；但组件外无注入上下文的异步模块代码（useStore 回落全局
activePinia）会拿到临时 pinia 上的**另一个 store 实例**。实际事故：web
上传守卫 uploadUserFileGuarded 在临时 pinia 上新建第二个 overwriteConfirm
store 实例，OverwriteConfirmPrompt（应用 pinia 上的实例）永远收不到
pending——覆盖确认弹窗不渲染、request() Promise 悬挂、"上传为资源"卡
"上传中"，network 最后请求停在 FindExisting。修复（两层）：① 堵污染源——
avatar.ts 新增 withPreservedActivePinia 包住 getStaStyleAvatarScene/
recordStaStyleAvatar/drawStaStyleAvatar，渲染结束恢复先前全局 activePinia；
② 守卫防御——web 新增 app/appPinia.ts 导出应用唯一 pinia（main.ts 安装
同一个），uploadUserFileGuarded 显式 useApiStore(appPinia)/
useOverwriteConfirmStore(appPinia)。教训："临时 pinia + 闭包捕获 store"
模式有双向坑——求值依赖求值时刻 pinia（2026-10-28 条）与求值副作用重绑
全局 pinia（本条）；组件外 useStore 应显式传 pinia 实例。诊断方法：store
工厂内打实例化日志，出现两次即双实例实锤。同类排查：tagStyle 无此问题——
TagInfo 收集时全量即时求值（无惰性 getter）、recCache/沙箱实例缓存只存
纯数据不存闭包、avatar 入口（recordTagStyleAvatar/drawTagStyleAvatar 与
samples 样例宿主环境）自带 setActivePinia 保存/恢复；createTagPaintResolver
虽同构捕获 store 实例，但不缓存、即用即弃，使用点全在保存/恢复窗口内或
宿主上下文。另注意两者共有的残留窄窗口：头像录制 await 沙箱往返期间全局
仍是临时 pinia，此时组件外 useStore 回落全局会拿到临时 pinia——非持久
污染，靠上述守卫层②（显式传 pinia）免疫。

2026-10-31 发现并修复：导出图片/SVG 未使用自定义车站样式（回退内置
default）。根因：exporting 属于录制签名（StaRenderFrameContext 入
pointStamp/clusterStamp/linkStamp），编辑器缓存全部是 exporting:false
签名，导出瞬间 exporting 翻转为 true → 导出帧 100% miss → 当帧同步
defer 兜底画内置样式；录制请求是异步的，而导出渲染同步出图不等录制，
到达后的 onUpdate 又只重绘主画布，永远不会回头补画已序列化的导出画布。
修复（导出前预热+排空录制管线，同 StaStyleLab 画廊页范式）：
SandboxedStaStyle 新增 whenRecordingsSettled（管线排空或 errored 时
放行，fail 同步清空待录防悬挂）；chain 新增 getActiveSandboxedStaStyles；
mainCvsDispatcher 新增 prepareStaStylesForExport（弃用 OffscreenCanvas
预热渲染积累导出帧签名下的录制请求 → 等链上全部沙箱样式 settle，无沙箱
样式时零开销直返），接入 renderMainCvsToSvgBlob（SVG 导出与云端 SVG
上传）与 ExportImage.renderMainCvsToBlob（图片导出、导出所有时间点）。
staStyleUpdateRerender 增加 exporting 守卫：导出期间的录制到达不再重绘
主画布（该批录制对编辑器帧无效，且会把编辑器画面刷成导出模式）。顺带修
复 meta.noStaName 场景导出时站名双重渲染（meta 随录制同批到达，预热后
导出帧可读到）。已知余项：导出产生的 exporting:true 录制覆盖编辑器帧
缓存，导出后编辑器下一帧需重录一次（短暂回退内置样式再补上，修复前即
如此；同日已按帧签名分桶缓存解决，见下条）。

2026-10-31 录制缓存按帧签名分桶已实施（上条余项兑现）：每单元缓存由
单条改为按 frameKey（frame 的 JSON）分桶并存（上限 2 桶，先进先出淘汰
——palette/transparentMode 变化产生第三种帧签名时挤掉最旧桶，正确性
不变、仅重录）。编辑器帧（exporting:false）与导出帧（exporting:true）
录制互不覆盖：导出后回到编辑器直接命中旧桶、零新增 invoke，二次导出也
直接命中（prepareStaStylesForExport 的等待因此实际只发生在首次导出）。
peekPointClaim 的新鲜度判定改按 infoStamp 在桶内查找（口径不变，不含
frame）。

2026-10-31 meta.noLeader 已实施：样式经点级 meta 声明不画宿主站名引导线
（与 `ControlPoint.noLeader` 三态正交——用户设置维持原判定，样式声明只能
suppress、不能强制画，两者任一为"无"即不画）；编辑器与导出均不画（不同于
noStaName 的编辑器 0.4 半透明：引导线非编辑抓手，站名文字仍在、可定位/拖动）。
填的空隙是"保留宿主站名文字、仅去/换引导线"（noStaName 本就连带抑制引线）。
链路：`validateStaMeta` 白名单加布尔字段；chain.ts 新增 `getStaPtStyleMeta`
统一点级 meta 查询（一次取用 noStaName/noLeader 两个标志，
`isStaNameSuppressedByStyle` 变为其薄封装，ControlPointOptions 提示路径不变），
staNameCvsWorker 在 renderPtName 一次查询、drawLeader 判定前置否决；沙箱协议
零改动（`styleMetas` 回传整个 meta 对象），`StaStyleChain.meta` 字段无关自动
生效。已确认无交互：FOB 糊弄块与按站名位置的视口剔除均在 drawLeader 判定前
return；站名命中包围盒只来自 drawText、本就不含引导线，导出时无需清除。
测试：sandboxStaStyle 的 meta 白名单用例补 noLeader，staNameCvsWorker 新增
引导线抑制四例。正交的输入面后续项（把 `pt.noLeader` 补进 StaPointInfo 供
自绘引导线跟随用户设置）本批未做。

2026-10-31 团级槽位协议由三槽扩为四槽已实施（README 原"top 槽实施注记"归档
于此）：新增 `cluster top` 常驻必填槽，在链接 core 之后回放（链接 core 之上、
站名之下），无交错语义、恒居"团+链接"块顶部，专放须压过连线的顶层标记。
动机：default 的运行方向箭头原绘于 core 槽，链接 core 在其后回放会盖住箭头
（换乘通道末端尤为明显）。兼容性沿用"空着 = 委托"约定——旧样式不知 top 槽、
一笔不画即委托 default 补画箭头，旧脚本零修改自动获得修复；沙箱协议回传整个
slots 对象，加字段不破坏旧脚本；`StationStyle` 接口签名与存档格式不变。
语义边界：透明模式维持不画箭头（default 的 transparentMode 分支不变）；
`clusterZOrder: 'under'` 时 top 随"团+链接"块整体垫底；链接自身不设 top 槽；
点级 drawPoint 不加后置通道——"链接中段压过非端点车站"列为已知边界。
连带受益：自绘站名框类样式（如 style-hub-name-box）的团级站名框可移入 top 槽
解决被链接 core 覆盖的问题（core 槽的内核填充复刻须留在 core）。改动面：
types.ts（`StaClusterLayeredCanvas` 加 `top`）、defaultStaStyle（emitRunningArrow
core→top）、sandboxHost（epilogue 录制器、`ClusterSlotsRec`、defer 合并、
flushClusters 槽名单与单团抛错回退、recordDefault 共 6 处）、clusterCvsWorker
（`ClusterRecording`、`ensureClusterRecordings`、`renderClusters` 层并集）、
mainCvsDispatcher（`renderClustersAndLinks` 末尾加 top pass）、avatar.ts、
staStyleLabDriver / labGalleryPng（lab 槽名单与回放）、StaStyleLab.vue 画廊页；
测试：staStyleRender 双适配器槽名单补 top、箭头用例改验 top 槽并新增"core 层
不含箭头"反例，sandboxStaStyle 各 mock/断言补 top（"五槽"措辞同步）。

2026-10-31 后续（上条"连带受益"的落地修正）：style-hub-name-box 的团级站名框
并未止步于"整框移入 top 槽"——整框置顶虽防压盖，但框白底切断连线黑带、框描边
横跨连线，相交处呈"丁字路口"。最终采用**按内置样式色彩结构分槽**的融合方案
（defaultStaStyle 的团/链三槽本就是"exchange 外圈/黑带在 body、staFill 白芯在
core"的同构设计，同层相交自然融合）：站名框黑色描边入 body（与连线黑色带同层
融合为连续外侧描边）、白色填充入 core（连线白芯在框描边入口处冲开缺口流入
框内）、仅站名文字入 top。配套细节：core 槽填充在 body 槽描边之后回放，会盖住
描边内半侧，团级分槽画描边时线宽需加倍补偿；透明模式照常分槽绘制（回放层序
不因 transparentMode 改变，透明化仅是样式自身分支——default 只画 carpet 0.7）。
该模式已写入 agent-brief"团级槽位"段，style-hub-name-box 为参考实现。

2026-11-02 **样式参数（style params）机制落地**（staStyle 与 tagStyle 共用，
设计/批次记录见 `../diy-style-params/README.md`；作者契约见
`authoring/agent-brief.md` §8）：样式在 register 对象上声明 `params` 数组
（五型 number/boolean/color/enum/string，scope global/unit/both），经 styleMeta
握手校验（逐项降级）挂上 `paramDecls`；用户值分全局（config.staStyleParams，
按注册表 key）与单元级（存档 `ControlPoint.staStyleParams` /
`TextTag.tagStyleParams`）两层，按"单元级 ?? 全局 ?? 声明默认"决议
（`recordCanvas/params.ts` 的 resolveStyleParams）后作为脚本方法末位参数透传
（drawPoint/drawCluster/drawLink/drawTag/meta）；决议值进全部录制与 meta/认领
签名，参数变化自动重录。团/链接只收全局决议值，点级覆盖经
`info.pts[i].styleParams`（tag 侧 `info.tag.tagStyleParams`）供脚本自行聚合。
UI：全局值在样式链编辑器条目"参数"弹窗（共享 StyleParamsForm），单元级在
ControlPointOptions/TextTagOptions 的参数区块（声明并集、follow-global 语义）。

2026-11-04 **样式链单元类别作用域落地**（`config.staStyleChainScopes`，仅车站
样式）：链上每个样式条目提供 4 个勾选框（单线站/单点换乘站/车站团/车站团
成员，全默认勾选），取消勾选的类别该样式不认领，按"样式自己放弃"的同一
defer 语义顺延给链上下一样式（绘制与 meta 一并顺延）。类别口径：点级按
`inCluster`（→ 车站团成员）与线路族数（`parent||id` 去重，≤1 单线站 /
≥2 单点换乘站，plain 点不受约束）；团级三类单元（真实团、链接端点伪集群、
asIs 链接团）与 pointLink 统一归"车站团"。实现为解析期包装器
`ScopedStaStyle`（`staStyle/scope.ts`，含取消勾选才包装、否则零开销直通）：
既有 defer 是静态接线无法表达逐单元动态跳过，包装器持 `next`（链解析时
接线、链尾 default）在 drawPoint/drawCluster/drawLink/meta/peekPointClaim
五通道逐调用判定转发；内层沙箱样式的 deferTarget 指向下一包装器，样式自身
defer 同样经下游作用域过滤。团级与链接录制指纹并入 `staStyleChainScopes`
（勾选变化须整体重录）；`getActiveSandboxedStaStyles` 解壳判定。
UI：共享面板 spec 新增可选 `chainScopes` 协议（标签样式不注入）。
测试：`staStyleScope.test.ts` 10 例（分类、顺延、meta/探针、defer 合一、解壳）。

2026-11-09 **多粒度级联批次 A 落地**（数据模型 + 决议核心，设计见
[leveled-chains.md](leveled-chains.md)；渲染接线属批次 B，本批行为不变）：
存档字段 `ControlPoint/Line/LineGroup.staStyleChain/staStyleChainScopes/
staStyleChainSpread`（三处同构可选字段）+ `Line/LineGroup.staStylePriority`；
config 新增 `staStyleChainSpread`（必填 + configDefault `{}` 兜底）。
`chain.ts` 重构：`resolveStaStyleChain` 拆为纯函数
`resolveStaStyleList(levelCfg, seen)`（单级解析：注册表查找、'default'/未注册
截断、跨级去重、ScopedStaStyle 包装）+ `wireStaStyleEntries`（deferTarget/next
接线与单样式重置，逻辑与旧实现逐行等价），产物条目
`ResolvedStaStyleEntry` 携带出处元数据（level/priority/position/spread/
scopeAllowsCluster/memberOrder）供级联与合并排序；`resolveStaStyleChain` 变为
全局级的薄封装（行为不变，既有 184 例 sta-style 测试全绿回归）。
新增 `staStyle/cascade.ts`：代表线路/组的优先级竞争（`getStaStyleOwnerLine/
Group`——设链候选中 staStylePriority 最大者，并列按族内主线/存档顺序兜底）、
点级联（`cascadeEntriesForPoint`/`resolveStaStyleCascadeForPoint`，
点→线→组→全局拼接 + 传染前置绝对排最前）、团/链接全成员竞争合并
（`mergeUnitEntries` + `resolveStaStyleForCluster/ForLink`，§4.3 优先级元组
排序、scope 未勾 cluster 的条目静态滤除）、传染洪泛
（`computeStaStyleSpread`：并查集求"团-链接连通分量"，弱=本团成员点前置、
强=分量全体前置，碰撞按元组 + 来源团顺序，dot/dotCover 不跨越）。
测试：`staStyleLeveledChain.test.ts` 18 例（级联优先级/跨级去重/scope 顺延/
none 截断/代表线路与组竞争/族内主线/悬空组/团合并/双端点合并死配置消除/
弱强传染/D5 不绕过/dot 隔离/缺省等价）。memo（§6）随批次 B 接线落地。

2026-11-10 **多粒度级联批次 A2 落地**（参数分层，leveled-chains.md §9.4）：
`Line/LineGroup.staStyleParams` 字段——键控与点级一致（按参数名、作用于
当前认领样式），归属候选 = 设了参数的族内主线/组（**不要求设链**，与链
归属同一 staStylePriority 竞争规则，`owner.ts` 的
`getStaStyleParamsOwnerLine/Group`）；`collect.ts` 预合并
`mergeLeveledStaStyleParams`（点 ?? 线 ?? 组逐键覆盖，三层全缺省短路返回
undefined、仅点层返回原引用，行为逐字节不变），决议口径不变（并入 unit 层，
变为"点 ?? 线 ?? 组 ?? 全局 ?? 默认"）；链接参数维持只看全局值。团外层
指纹成员参数项改预合并值。测试：`staStyleLeveledParams.test.ts` 22 例；
`AARC.Diff.Test` 补 keyed 数组元素参数字段用例。

2026-11-10 **多粒度级联批次 B 落地**（渲染接线 + 级联运行时，功能自此可用）：
§5 全部接线点逐单元化——pointCvsWorker 逐点 `getStaStyleForPoint`、
clusterCvsWorker/pointLinkCvsWorker 逐团/逐链接按合并链录制（外层指纹升级为
逐团"链 id:recVersion + 链参数 + 成员预合并参数 + 条目元数据"）、点级 meta
改问级联、导出前排空取全局 ∪ 点/线/组链的沙箱样式并集（clusterZOrder 维持
帧级全局链首）。memo 层落地为 `cascadeRuntime.ts`：点级引用元组 memo、洪泛
两级失效（cheap/主动校验）、链对象身份缓存 + 即时重接、归属签名 memo
（owner.ts）；实测超预算后启用帧级全局签名短路（`prepareStaCascadeFrame`，
门内热帧逐点 ~12ms）；undo/协作通道挂 `clearStaCascadeMemo()`。
测试：`staStyleCascadeRuntime.test.ts` 14 例。

2026-11-10 **多粒度级联批次 C 落地**（UI）：`sidebars/configs/shared/` 新增
`StaStyleChainEditor.vue`（轻量链编辑器：上移/移除/添加 + 四 scope 勾选 +
spread 三态，写入按 memo 约定换引用并剪空）与 `StaStyleCascadePreview.vue`
（级联预览纯渲染组件）；新增 `cascadeDescribe.ts` 的
`describeStaStyleCascade`（各级链摘要/归属者/认领范围并集/线路级候选与
优先级/spread 矛盾警告/感染态——复用渲染同源洪泛结果）。三处接入：
ControlPointOptions"车站样式"区块（置于参数区块上方）、LineOptions 主线
"车站样式"行（含 staStylePriority 输入；支线只显示"跟随主线"提示）、
LineGroupConfig 每组可展开样式区块；全局面板链条目同步获得 spread 三态
（`spec.chainSpread`）。顺带修复：全局面板 scopes 写入原为外层对象原位
改值（批次 B 的引用 memo 读不到），改为换外层引用。测试：
`staStyleCascadeDescribe.test.ts` 8 例。

2026-11-10 **多粒度级联批次 D 落地**（收尾）：README §4.2/§4.4 补级联指针；
`AARC.Diff.Test` 补链/scopes/spread/priority 新字段 diff 用例。多粒度级联
功能（设计 [leveled-chains.md](leveled-chains.md)）至此完整落地，仅余
§9 开放问题（支线链、线/组级参数编辑入口、认领态预览）留待后续。

2026-11-10 **线/组级参数编辑入口落地**（§9.4 遗留 UI 项，批次 C 追加）：
LineOptions"车站样式"行与 LineGroupConfig 组样式区块内嵌共享组件
`StaStyleUnitParamsEditor.vue`（折叠式参数表单：声明并集、fallback 显示、
写回剪空、防抖重绘）；声明并集/fallback 由 cascadeDescribe 纯函数
`staStyleLeveledParamDecls`（逐层截断、global 作用域过滤、同名合并链序
优先）/`staStyleParamFallbacksOf`（下层单元值 ?? 全局 ?? 默认）供给；
点级参数表单 fallback 同步升级为分层决议（归属线 ?? 归属组 ?? 全局 ??
默认，"跟随全局"改"跟随上级"）。支线/地形线不渲染入口。

2026-11-11 **级联跨级去重修订为 key + scope 配置签名**（leveled-chains.md
§4.1 修订）：原"按 key 去重"会把低级链上同一样式的不同 scope 配置吞掉
——全局挂 X 全勾选、线路组挂 X 取消勾选"单线站"时，组的单线站落到内置
兜底而非全局的 X。修订后去重键为 `key|scope 签名`（`staScopeDedupSig`，仅
记录被取消勾选的类别）：同 key 不同 scope 的条目在级联中并存，高级取消
勾选的类别顺延到低级同一样式；同 key 同 scope 仍只留最高级（级内重复
跳过语义不变），spread 不进复合键。`ResolvedStaStyleEntry` 新增
`dedupKey`，链解析/团合并/运行时前置的 seen 一律改用之；
`staStyleLeveledChain.test.ts` 补 3 例。

2026-11-13 **参数跟随认领修订落地**（leveled-chains.md §9.4 补充拍板）：
各级样式参数只作用于该级链**实际认领的单元类别**——此前参数预合并
（点 > 线 > 组逐键覆盖）不感知认领，去重修订后低级同一样式接管高级取消
勾选的类别时仍吃高级参数（"组级样式渲染却跟随线路参数"）。修订后
`mergeLeveledStaStyleParams(pt, category)` 按渲染单元类别过滤各层
（`levelClaimsCategory`：未设链 = 全认领，批次 A2 正交字段拍板不推翻；
设链看 'default' 截断前有无 scope 允许该类别的条目，静态近似——不考虑
运行时 defer 与未注册截断）；`collectClusterInfo` 成员参数表按 'cluster'
重过滤（与点级表分开），团外层指纹同口径；ownerCache 签名补 scopes
引用。`staStyleLeveledParams.test.ts` 补 7 例。

2026-11-13 **线/组级参数编辑改为 Prompt 弹窗**：`StaStyleUnitParamsEditor`
由内嵌折叠表单改为与全局"参数"弹窗一致的交互——"样式参数"入口按钮
（含已设置计数）打开 Prompt，内含参数表单、"全部恢复默认"（清空本层覆盖、
跟随上级/全局）与"完成"按钮；写回剪空与防抖重绘逻辑不变。另：链编辑器
"添加"下拉文案改为"+添加使用的车站样式"并覆盖 SideBar 的 select 190px
宽度限制（满宽 + 文字居中，Firefox 用 text-align-last）；存档无自定义
车站样式时，点/线/组三级区块只显示"请先添加车站样式以在此处使用"；
"传染"行新增 `StaSpreadHelp` 说明按钮（链编辑器与全局面板共用），点击
弹出 Prompt 解释 关/团内/点连接 三态含义（点连接用创建处术语说明：
粗线/细线/"车站团"型连线参与扩散，虚线（原）/虚线（覆）不参与）；
`staStyleLeveledChain.test.ts` 补 dotCover 不跨越、thin/cluster 型连线
参与洪泛 2 例。线/组级"样式参数"入口按钮挪到"添加使用的车站样式"select
正上方（`StaStyleChainEditor` 新增 `beforeAdd` 具名插槽，LineOptions 与
LineGroupConfig 将 `StaStyleUnitParamsEditor` 移入）。

2026-12-08 录制协议变换指令落地（设计/性能/兼容性论证见
`docs/diy/record-transform.md`）：RecCanvas/RecInstruction 新增
save/restore/translate/rotate（复用 call 通道），坐标语义修订为"当前变换下
的逻辑坐标"；校验器强制 save/restore 配对平衡（前缀深度 ≥0、结尾归 0、
嵌套 ≤32）；`shiftRecInstructions` 借协议获得 translate 重写为 O(1) 前缀
注入（陈旧平移对任意含变换录制严格正确，热路径净提升）；三处沙箱 prelude
（sta/tag/customTool）假 ctx 同步；svgcanvas 四方法齐全，SVG 导出兼容。
staStyle 侧收益：样式可绘制旋转图形/文字（此前"任意 transform 不进子集"
的限制解除，scale/clip/globalCompositeOperation 仍不进）。

2026-12-09 变换指令追加 scale（真实需求 = demo-outline 标签样式的"左右
镜像"参数，`translate + scale(-1, 1)`）：协议/校验器/双适配器/三处 prelude
同构扩展，svgcanvas `scale` 齐全故 SVG 导出兼容；非均匀 scale 的
lineWidth/lineDash 扭曲为脚本自担语义（brief 注明，镜像 |scale|=1 不受影响）。
子集剩余排除项收敛为 clip/globalCompositeOperation。

## 附：拆分步骤实施记录与开放问题清单

> 以下两节已完成历史使命（步骤全部落地、问题大多已拍板），自主文档归档至此，
> 原小节编号保留备查。

## 6. 不改变行为的拆分步骤

按以下顺序实施，每步可独立验证（`pnpm --filter aarc-core test:run` + 人工对比截图）：

1. **定义类型**：新建 `src/models/cvs/staStyle/`（或 `src/models/staStyle/`）目录，
   放入第 4 节的纯类型定义（`StaPointInfo`、`StaClusterInfo`、`StaRenderFrameContext`、
   `StaCanvas`、`StaClusterLayeredCanvas`、`StaMeta`、`StationStyle`）及指令列表
   的录制格式类型。
2. **提取信息收集**：在 pointCvsWorker / clusterCvsWorker 中把"收集 info"的逻辑抽成
   纯函数（不碰 ctx），保持现有调用点不变。
3. **移植 DefaultStationStyle + 执行适配器**：新建 `defaultStaStyle.ts`，把
   `renderPoint` 与 `renderClusters` 的绘制体逐行搬入 `drawPoint` / `drawCluster`，
   通过"直连 `CvsContext` 的执行适配器"绘制。原 worker 改为：收集 info → 调
   default 样式。逐像素对照以下行为要点：
   - 十字的"背景挖空层+实体层"双层 `repetitions`（`pointCvsWorker.ts:177`）
   - active 尺寸倍率 2.2 / 1.6、颜色 `#000`；`#999` 写死灰
   - FOB 简化阈值公式与导出时关闭（`:89`）——FOB 逻辑留在宿主侧（worker 渲染
     循环），不进样式；拆分后作为宿主侧行为对照
   - span 淡化配色与每帧结果缓存（`:100`）
   - cluster 三层宽度公式、透明模式 alpha 0.7、linkMark `#ccc`、ill 圆点兜底
   - 签名缓存、伪集群、dot 排除、视口剔除外扩公式——这些留在宿主侧，不进样式
4. **实现录制适配器 + 回放器**：StaCanvas 的录制实现与指令回放器（回放器是唯一
   接触 `CvsContext` 的组件）。自测：default 样式改走"录制→回放"路径后与第 3 步
   截图一致，然后默认仍走执行适配器（零开销）。（2026-10-18 实施修订：点级默认
   走执行适配器；**团级固定走录制→回放**，原因见 4.1 双适配器——"两路径截图一致"
   的自测由 `staStyleRender.test.ts` 的调用序列断言常量化。）
5. **注册表接入**：worker 通过 `staStyleRegistry.get(save/config 选中的 id)` 取样式，
   未注册/未设置时落到 `default`。此步后行为仍应不变（选中 default）。
   （2026-10-18 已接线：`getStaStyle(cs.config.staStyle)`，未知 id 回退 default。）
   （2026-10-18 实施状态：`registry.ts` 已建，default 永驻；`config.staStyle` /
   点级 `staStyle` 的存档接线未做，属后续。）
6. **补特征测试**：上述对照项中未被现有测试覆盖的（如 FOB 阈值、active 倍率、
   三层宽度公式），在拆分时顺手补进 `src/tests/unit/cvs/`，作为重构的护栏。
   （2026-10-18 实施状态：已补 `staStyleRender.test.ts` 16 例——十字双层、active
   倍率、`#999`/`#000`、族/非族取色、三层宽度公式、alpha 0.7、`#ccc` linkMark、
   ill 兜底、dot 排除、全锁定不渲染、FOB 阈值公式（边界严格小于、`staFob` 系数、
   active/导出不简化）。）
7. **（后续阶段）** 再接沙箱样式宿主（第 5 节），属新功能，不属于"不改变行为"范围。
   （2026-10-18 已实施，见 5.6。）

风险点：

- `pt.sta` 在渲染中被自动改写（`pointCvsWorker.ts:148`）——这是渲染副作用，
  拆分时应显式化（信息收集中计算"有效 sta"，回写存档的逻辑保持在原处），
  避免绘制路径与改写路径分离后出现两处真相。
- `getStaColorFromSpan` 依赖 lineSpanStore/lineStateStore 的派生缓存，信息收集阶段
  读取（而非绘制阶段）才能保证缓存语义不变。
- SVG 导出走 `SvgCanvasContext`，执行适配器/回放器只用 `CvsContext` 公开 API 即可
  兼容，但需要为 `drawCross` 等效图元确认 svgcanvas 的 moveTo/lineTo/stroke 行为
  一致（现有 `drawCross` 已用于导出，预期无碍）。
- 双适配器漂移：执行适配器与录制适配器是同一 StaCanvas 接口的两个实现，需测试
  保证两者对同一调用序列产出一致（第 4 步的自测即为此设）。
  **2026-10-18 已实施**：参数化一致性测试锁定两路径——同一脚本分别驱动执行适配器
  与"录制+回放"，ctx 调用序列逐一相等（剥除回放器自带的 save/restore 包裹层）。
  覆盖 StaCanvas 全表面（矩形/虚线/属性读回/arc 可选参数）与 default 样式
  drawPoint 六场景、drawCluster 四场景（含透明模式/ill/linkMark），见
  `staStyleRender.test.ts`"双适配器一致性"块。
- 点级 line ref 解析失败的兜底链为 `?? color.base ?? palette.mark`，旧码为
  `?? '#999'`：仅在 `getStaColorFromSpan` 返回 undefined 时（点在 relatedLines 中
  却找不到线索引，近乎不可达）有差异，2026-10-18 评估为可接受，留此备查。

## 7. 开放问题（实现前需拍板）

1. **样式粒度**：点级 `staStyle` 字段是否第一版就做？还是先只做存档级全局样式？
   （点级影响存档模型与协作 diff，建议二期。）
2. **cluster 几何计算的归属**：`clustersToPolys`（vert/inc/minArea/角平分线）是纯函数，
   计算结果（团轮廓顶点）由宿主算好后放入 `StaClusterInfo.outline`，还是交给样式
   自行决定？前者 default 一致性有保证、签名缓存粒度不变，后者样式自由度最大。
   ~~建议前者起步。~~（2026-10-16 已拍板：前者。`outline` 已加入 `StaClusterInfo`，
   见第 3 节。）
3. **站名避让**：自定义几何若超出 `maxStaSize` 推算的占位，`staNameCvsWorker` 的
   缩放/避让是否需要样式提供"站名锚点"？第一版可约定"样式几何不得超过
   `maxStaSize` 推算范围"，超出的部分不保证站名避让。样式确需更大占位时，经
   `StaMeta.nameSize` 显式声明（见 4.1），宿主按声明值缩放/避让站名。
4. **沙箱样式的协作一致性**：自定义样式只存在于本地沙箱，协作者各自渲染各自的
   录制结果——同一存档在不同机器上像素可能不同。是否需要在协作房间中分发样式
   脚本（涉及信任边界，建议明确"样式不参与协作，各自本地渲染"）。
   （2026-10-19 已拍板并实施：**样式脚本作为 `save.staStyles` 内嵌资源随存档
   参与协作**（含 diff 同步），协作者各自在本地沙箱运行同一脚本，渲染一致；
   见 docs/resources/StaStyle变为资源.md 决策 1。）
5. **sandbox-runner 的会话 API 形态**（第 5.4 节 #1）在改包前最好先对齐其维护者
   的接口风格（该包测试齐全、协议简单，薄封装即可）。
   （2026-10-16 复查：需求 1、2、4 已实现，见 5.4 节状态表。）
6. **团级 downplay 聚合规则**（第 8.3-2 节）：按"全成员点全 span 淡化才淡化"还是
   "任一成员点未淡化即不淡化"？（语义等价，后者实现略简。）
   （2026-10-18 已拍板：不单选——规则参数化为 `ColorRef.clusterRule`
   （`'all'`/`'any'`/`'none'`）由样式在录制时声明、回放器每帧求值，default 用
   `'all'`；见 8.3-2。）
7. **非线路族共点站 `#999` 是否随淡化映射**（第 8.4 节）：建议第一版维持 `#999`
   不变，列为后续增强。
8. **站名与点链接的淡化感知**：现状均不感知 downplay，不在本次拆分范围，
   是否单独立项？

