# DIY 资源 demo 工作台：车站样式/标签样式/自定义工具统一目检方案（计划）

> 状态：**第一版已实施**（2026-11-19，commit 见 git log）。目标：为三类 DIY 资源（staStyle /
> tagStyle / customTool）提供统一的人类侧目检通路——复用 aarc-web 内置
> demo 存档（体验环境），把各 lab 工作区的资源经 dataSource 通路注入，
> 资源在**真实编辑器**里完整运行；外围只做"复制脚本 + dataSource 数组注入"。
> 存档数据本身可替换，引导有需要的用户自行替换。
> 本方案替代此前"自定义工具画廊页（`/#/CustomToolLab`）"设想
> （对比见 §1.1，对三类资源同等适用）。
>
> 实施偏差/拍板回写：
> - **开放问题 1 拍板 (a) 全量**——实际规模远小于预估（staStyle 5 / tagStyle 5 /
>   customTool 2，上限 32 条内），全量同步无沙箱会话压力；
> - **开放问题 3 已解决**——演示载体新建 `tagStyleLab/styles/demo-outline.json`
>   （demo-描边标签），车站侧迁入 `staStyleLab/styles/demo-diamond.json`；
> - staStyleLab/styles 下的 `archive/` 子目录被同步脚本忽略（只读顶层 *.json）；
> - 生成物 gitignore 后，原入库的 `aarc-web/public/demoDataSource/staStyles.json`
>   已 git rm --cached（内容即迁入的 demo-diamond）。

## 1. 构想分析

### 1.1 结论：构想成立，且比画廊页方案更优

所需链路**生产代码已全通**，三类资源零新机制开发：

```
devSave.dataSources 含对应 type 的 demo 条目
  → loadSaveIntoEditor（editorSession.ts:80）autoUpdateDataSources
  → mergeDataSourceItems 并入 save 对应数组（dataSourceOps.ts）
  → 各加载器 ensureAllLoaded（editorSession.ts:81-84）
  → 沙箱会话建立 → 样式链 / 标签链 / 工具箱 UI + 渲染锚点全通
```

对照画廊页（StaStyleLab/TagStyleLab 页的扩展版）方案：

| 维度 | demo 存档注入（本方案） | 画廊页 |
|------|------------------------|--------|
| 真实渲染管线 | ✅ renderMainCvs/activeCvs 原样 | 需整帧复刻（现有样式页也未复刻，只画简化层） |
| 原生配置 UI（样式链/标签链编辑、工具箱表单/列表/按钮/文件/错误徽标） | ✅ 原生 | 需逐一复刻 |
| 交互验证（改参数看重绘、点 action、选中感知） | ✅ 真实 | 需再造一套 |
| 工程量 | 1 个同步脚本 + devSave 数组加条 | 3 套页面/路由/面板/驱动 |
| 面向人群 | 想"在编辑器里试用"的创作者/用户 | 快速浏览的创作者 |

demo 方案以约 1/10 的工程量覆盖目检核心价值（"我的资源在真实编辑器里
长什么样、能不能用"）。画廊页（含 customTool 画廊页）可无限期搁置。

### 1.2 三类资源现状（调研结论）

| 资源 | merge/fetch 支持 | devSave demo 条目 | public 文件 | Editor demo 演示配置 | lab 工作区 |
|------|:---:|:---:|:---:|:---:|:---:|
| 车站样式 staStyles | ✅ | ✅ `demo-车站样式`（1 条） | ✅ 但**手工维护**，仅 1 个 `demo-菱形车站` | ✅ 按名应用 staStyleChain（`Editor.vue:239-242`） | ✅ staStyleLab/styles（数十个样式未进 demo） |
| 标签样式 tagStyles | ✅（fetch/merge/chain 机制全通） | ❌ 缺 | ❌ 缺 | ❌ 缺（tagStyleChain 机制现成，config.tagStyleChain） | ✅ tagStyleLab/styles |
| 自定义工具 customTools | ✅ | ❌ 待加 | ❌ 待加 | ❌（工具箱自动出现，无需演示配置） | ✅ customToolLab/tools |

- **staStyles 的特殊性**：dataSource 载荷是**内嵌 code 的资源条目数组**
  （`StaStyleResource[]`，merge 原样推入并分配新 id）。现有
  `public/demoDataSource/staStyles.json` 是入库的手工件——本方案将其改为
  脚本从 staStyleLab/styles 生成（`demo-菱形车站` 移入 staStyleLab 作为
  普通样式文件，顺带获得 lab 全场景校验）。
- **tagStyles 与 staStyles 同构**（`TagStyleResource[]` 内嵌 code），
  缺的只是外围三件套（条目/文件/演示配置），机制零改动。
- **customTools 是引用数组而非代码数组**：merge 把 fetched 数组原样推入
  `save.customTools`，每项是 `{name, url}` 引用、url 指向真正的工具 JSON
  （`[{name, code}]` 包装，256KB 限）——**两级结构**：refs 索引文件 +
  每工具一个 JSON 文件。与样式的单层结构不同，脚本最易写错处。

### 1.3 构想中的两处偏差（如实指出）

1. **"存档数据本身可替换"在现状下不成立**。demo 环境加载的 `devSave` 是
   打包进 bundle 的 TS 常量（`aarc-web/src/data/dev/devSave.ts`，
   `Editor.vue:231` deepClone 后装载），不是 public 下的可替换文件。
   补齐方式见 §3.5（可选增强：demo 模式支持 public 覆盖存档），或引导
   用户走"自有存档 + dataSource/收藏引入"路径（DataSourcesConfig 各类型
   收藏入口均已支持，无需新代码）。
2. **"启动前自动复制 + 注入 dataSource 数组"**：复制脚本确需新建（统一
   覆盖三类资源）；但"注入"不需要运行时做——静态写进 `devSave.dataSources`
   即可（对齐现有 5 条 demo 先例），运行时零逻辑。

### 1.4 限制与注意点

- demo 环境禁保存：样式参数覆盖（staStyleParams/tagStyleParams）、工具
  参数值（customToolParams）的改动**无法持久**，仅内存态生效——目检无碍，
  文档注明"体验环境参数不保留"。
- 合并条目 id 由 `getNewId()` 动态分配：**禁止写死 id**，演示配置一律
  按 name 查找（对齐 demoStaStyle 先例）。
- 样式/工具沙箱会话数 = 注入条目数：staStyleLab 现有数十个样式，全量
  注入意味着 demo 环境一次建数十个常驻沙箱会话——见 §6 开放问题 1。
- 生产构建的体验环境同样加载 devSave：复制步骤需同时覆盖 dev 与 build，
  否则产物内 refs 拉取 404 → 按条 errored（不崩但观感差）。
- 单文件体积限制：样式脚本数据源 256KB（sta/tag/customTool 同待遇）、
  条目数上限 32/类型（merge 侧 `maxDataSourceItemCount`）——lab 资源
  均在限内，脚本对超限给出明确报错。

## 2. 文件布局（三类资源统一）

```
staStyleLab/styles/*.json ──┐
tagStyleLab/styles/*.json ──┼──► scripts/sync-demo-lab-resources.mjs（新建，统一同步）
customToolLab/tools/*.json ─┘
        │
        ▼  aarc-web/public/demoDataSource/（生成物全部 gitignore）
staStyles.json     StaStyleResource[]（内嵌 code；含迁入的 demo-菱形车站）
tagStyles.json     TagStyleResource[]（内嵌 code）
customTools.json   CustomToolResource[] 引用索引 [{name, url}]
customTools/<name>.json   工具 JSON 原样复制（[{name, code}] 包装）
        ▲
        │  devSave.dataSources 静态条目（devSave.ts，id 取未占用常量段）：
        │  已有 demo-车站样式（staStyles）——改用生成文件，语义不变
        │  + demo-文本标签样式 { url:'/demoDataSource/tagStyles.json', type:'tagStyles' }
        │  + demo-自定义工具   { url:'/demoDataSource/customTools.json', type:'customTools' }
```

## 3. 实施步骤

### 3.1 统一同步脚本 `aarc-web/scripts/sync-demo-lab-resources.mjs`

- 三个源目录（相对仓库根解析）：staStyleLab/styles、tagStyleLab/styles、
  customToolLab/tools。**任一目录缺失/为空 → 生成空数组文件并 warn 继续**
  （不拖垮另外两类）；三个都缺失 → 报错退出。
- staStyles/tagStyles：宽容解析每个样式文件（`{name, code}` 或包装数组取
  `[0]`，与 lab 驱动同口径），预检 code 非空，打包为资源条目数组写入对应
  json；name 缺省回退文件名；**重名报错退出**（merge 按 name 判重，静默
  重名会让"删/改不生效"的假象）。
- customTools：复制每工具 JSON 到 `customTools/<file>`（同步删除源侧已
  删除的文件，"删工具即下架"），并生成 refs 索引 `[{name, url}]`。
- 体积/条数预检（256KB、32 条）在脚本侧提前报错，而不是等浏览器 errored。
- 幂等：输出内容稳定（按文件名排序），便于对比。

### 3.2 生命周期挂接

- `aarc-web/package.json`：`predev` 调用同步脚本；`prebuild` 追加同一
  调用（生产 demo 体验环境同样可用）。
- `.gitignore` 追加：`aarc-web/public/demoDataSource/staStyles.json`
  （改生成后原入库文件移除跟踪）、`tagStyles.json`、`customTools.json`、
  `customTools/`。**注意**：现有入库的 `staStyles.json`（demo-菱形车站）
  需 git rm --cached，其内容迁入 staStyleLab/styles/demo-diamond.json。

### 3.3 devSave 注入

- `demo-车站样式` 条目 url 不变（文件名不变，仅来源变为生成物）。
- 追加 `demo-文本标签样式`、`demo-自定义工具` 两条（字段对齐 §2；
  `autoUpdate:true, overwriteSameName:false`，对齐现有 5 条写法）。

### 3.4 demo 演示配置（Editor.vue demo 分支，按名查找、禁写死 id）

- staStyle：**保持现状**（`demo-菱形车站` 应用 staStyleChain）。
- tagStyle：新增对称逻辑——按名查找 demo 标签样式并应用 tagStyleChain。
  需在 tagStyleLab/styles 新增一个 `demo-*` 标签样式作为演示载体
  （连带获得 lab 全场景校验）。
- customTool：无需配置（工具箱区域自动出现，状态徽标/表单/按钮原生）。

### 3.5 可选增强（不在第一版，另立需求）

- demo 模式支持 `public/demoSave.json` 覆盖内置 devSave：让"替换存档数据"
  字面成立（demo 分支加一次 fetch + 回退 devSave）。
- lab 的 `:png` 画廊图在 demo 页给入口（超出构想，搁置）。

## 4. 验证

1. `pnpm --filter aarc-web dev` 进 demo 环境：
   - **车站样式**：默认呈现 demo-菱形车站；样式链面板可见全部注入样式，
     切换链观察渲染变化；点级参数覆盖改值重绘生效（刷新回默认）。
   - **标签样式**：默认呈现 demo 标签样式；TagStylesConfig 面板可换样式/
     调参，标签渲染跟随。
   - **自定义工具**：工具箱尾部出现 lab 工具折叠区域，徽标 ready；
     `lab-guide` 主画布蓝色虚线网格、点"产出报告文件"出 `lab-guide-report.txt`、
     改"间距"重绘生效；`lab-follow` 选中/激活站点红/橙高亮圈（activeOverlay）。
2. 从某 lab 目录删一个资源 → 重跑 dev → demo 内对应消失。
3. 放坏 JSON / 重名 / 超限 → 同步脚本报错退出（不产出半份索引）。
4. `pnpm --filter aarc-web type-check`；`pnpm --filter aarc-web build` 后
   确认产物含生成文件。
5. 回归：demo 环境原有 dataSource（线路样式/图标/纹理/颜色集）不受影响；
   `pnpm --filter aarc-core lab:sta-style && lab:tag-style && lab:custom-tool`
   全绿（迁入/新增的 demo 样式须先过各自 lab 校验）。

## 5. 文档与引导

- 本文档回写实施状态；`docs/diy-custom-tool/README.md` 状态块注明
  "demo 环境目检通路已通，画廊页不做"。
- `AGENTS.md` 三个 lab 章节统一补"人类目检"指引：
  - 创作者：资源放对应 lab 目录 → `pnpm --filter aarc-web dev` 进 demo
    环境即见（同步脚本自动跑）；
  - 普通用户：自有存档内经各 Config 面板的"从收藏添加"/dataSource 引入
    （已有功能）。
- `authoring/agent-brief.md`（sta/tag/customTool 三份）补一条：
  "demo 环境参数改动不保留"。

## 6. 开放问题

1. ~~demo 注入范围——全量还是 demo 子集？~~ **已拍板 (a) 全量**（2026-11-19，
   第一版实施）：实际规模 staStyle 5 / tagStyle 5 / customTool 2，远低预估，
   全量同步（目录即展台，删文件即下架）；若未来样式数接近 32 条上限或沙箱
   会话明显拖慢 demo 加载，再回头做 `demo-*` 前缀过滤。
2. `public/demoSave.json` 覆盖机制（§3.5）做不做——取决于"可替换存档"
   的真实需求强度，第一版不做。
3. ~~标签样式的 demo 演示载体~~ **已解决**：新建 `demo-outline.json`
   （demo-描边标签：白底圆角框 + 线路色描边，含 hitRect）。
