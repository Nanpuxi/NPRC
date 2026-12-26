# UserFile 浏览页（我的资源 / 资源广场）重制方案

> 本文分析「我的资源」与「资源广场」两个页面的现状问题，给出新增"收藏人数"字段、
> 对齐搜索与浏览范围、无限滚动加载及整体 UI 重制的推荐方案与实现步骤。

## 1. 现状分析

### 1.1 页面与组件结构

| 页面 | 文件 | 顶部栏入口 |
|---|---|---|
| 我的资源 | `aarc-web/src/pages/files/UserFileList.vue` | 资源 → 我的资源（`aarc-web/src/app/topbar/topbarData.ts:61`） |
| 资源广场 | `aarc-web/src/pages/files/UserFileMarket.vue` | 资源 → 资源广场（同文件 :65） |
| 共用卡片列表 | `aarc-web/src/pages/files/component/UserFiles.vue` | 被两个页面引用 |

**我的资源（UserFileList.vue）**

- 展示当前用户自己上传的资源，支持：排序（更新/名称）、名称前缀筛选（`GetPrefixes`，按 `-` 分隔的第一段）、类型筛选、按名搜索、上传（`UserFileUpload` 侧栏）、卡片内编辑/删除/授权管理。
- 分页：`pageSize = 50`、skip 递增，靠手动点击「加载更多」按钮翻页（UserFileList.vue:143-151）。
- 页面 H1 写的是「资源库」，与顶部栏「我的资源」不一致。

**资源广场（UserFileMarket.vue）**

- 未搜索时：调用 `userFileRecommend.get(10, type)`，仅展示 **10 条随机推荐**，无排序、无翻页、无法浏览更多（UserFileMarket.vue:26-31）。
- 搜索时：调用 `userFile.search(str, 'time', 0, 50, type)`，一次性取前 50 条，排序硬编码为 time，无加载更多（UserFileMarket.vue:40）。
- 搜索触发依赖 blur/回车，且有独立的「清空搜索」按钮，交互路径与「我的资源」页不一致。

**共用卡片（UserFiles.vue）**

- 200px 卡片：缩略图、名称、所有者名、复制链接、收藏星标（`UserFavoriteStar`）、编辑齿轮（仅 `allowEdit` 时）。
- 卡片只反映"我是否收藏"（`isFavorited`），没有任何热度信息。

### 1.2 后端接口

| 接口 | 位置 | 说明 |
|---|---|---|
| `GET UserFile/Get` | `UserFileController.cs:72` | 仅自己的资源（`GetUserFiles`，skip/take/search/orderby/type） |
| `GET UserFile/Search` | `UserFileController.cs:85` | 匿名可访问，`SearchAccessible`：全表按名匹配 → 取前 300 候选 → 按请求者身份逐条 `AuthGrantCheckService.CalculateFor` 过滤 |
| `GET UserFileRecommend/Get` | `UserFileRecommendController.cs:35` | 匿名可访问，从"有 To=All 的 View 允许授权（本体级或所有者级）"的最新 300 条中随机取 N 条，再做精确鉴权 |
| 收藏 | `UserFavoriteController.cs` / `UserFavoriteRepo.cs` | `UserFavorite` 表：`OwnerUserId + Type + ObjectId + Group + Deleted` |

### 1.3 关键问题

**（1）搜索范围宽于浏览范围（用户已感知）**

两条路径的"可见集合"定义不同：

- 浏览（推荐，`UserFileRecommendController.Get`）：只考虑存在 **To=All** 允许授权的资源；
- 搜索（`UserFileRepo.SearchAccessible`，`UserFileRepo.cs:274-309`）：对全表做名称匹配后按请求者精确鉴权，因此还会命中：
  - 授权给 **AllMembers**（全体正式用户）的资源 —— 正式用户能搜到，但广场永远不展示；
  - 授权给 **指定用户**（To=User）的资源；
  - 自己的资源。

**（2）300 条候选池截断导致分页语义错误**

`SearchAccessible` 先 `Take(300)` 再做 skip/take（UserFileRepo.cs:292-307），推荐接口同样只看最新 300 条。结果：

- 搜索/浏览都无法触及第 300 条之后的（更旧的）资源，无限滚动无从谈起；
- 鉴权过滤发生在 skip 之前，skip 实际跳过的是"过滤后的可见项"，候选池本身却是按全表截断的，页越大越荒谬。

**（3）无"收藏人数"数据**

`UserFileDto`（UserFileRepo.cs:357-372）只有 `IsFavorited` / `FavoriteId`（针对当前请求者），没有聚合计数。注意 `UserFavorite` 同一用户可对同一 ObjectId 有多条记录（不同 Group 各一行，见 `SetGroups`），**计数必须按 OwnerUserId 去重**；另有 ObjectId=0 的分组标记行需排除。收藏接口 `[UserCheck]` 默认放行游客（`UserCheckFilter.cs` 的默认 Level=Tourist），因此"仅统计正式账号（Member）"需要在统计时 join Users 表过滤 `User.Type == UserType.Member`（UserType 定义：Tourist=0 / Member=1 / Admin=8）。

**（4）交互不一致与不友好**

- 两页都没有无限滚动；「我的资源」靠手动按钮，广场根本无法翻页；
- 广场无排序选项，"推荐 10 条随机"无法发现更多内容；
- 搜索触发方式（blur/enter）、清空方式、空态文案两页各不相同；
- 页面标题「资源库」与入口名「我的资源」不一致。

## 2. 推荐改动方案

### 2.1 收藏人数（FavoriteCount）

- `UserFileDto` 新增 `FavoriteCount int`。
- 统计口径：`UserFavorite` 中 `Type == UserFavoriteType.UserFile`、`ObjectId == 资源Id`、未删除的记录，join `Users` 后 `OwnerUser.Type == UserType.Member`，按 `OwnerUserId` **去重计数**（排除游客与 Admin——严格按"正式账号（Member）"字面口径；如希望 Admin 计入，改为 `Type >= Member`，需在实现前确认）。
- 实现：在 `UserFavoriteRepo` 增加 `GetMemberFavoriteCountMap(List<int> userFileIds)`，返回 `Dictionary<int, int>`；在 `UserFileRepo.GetUserFiles` 与 `GetUserFileDtosByIds` 这两个统一的 DTO 出口处填充（两处已负责填 IsFavorited，改动面最小）。
- 不需要数据库迁移（实时聚合）。资源量级上来后如成热点，可再考虑冗余计数列 + 收藏/取消时维护，属后续优化，不在本期。
- API 变更后按 `AGENTS.md` 运行 `gen-ts-client.ps1` / `gen-ts-client.sh` 重新生成 ts 客户端。

### 2.2 对齐搜索与浏览范围（推荐方案 A）

把「资源广场」的浏览与搜索统一为**同一可见性语义：当前请求者可见**（即现在搜索的语义），浏览 = 不带关键词的同一查询：

- 后端：`UserFileRepo` 新增统一方法 `GetAccessiblePaged(search, orderby, type, skip, take)`：
  - SQL 侧粗筛（避免全表逐条鉴权）：所有者是自己，或存在指向 All / AllMembers / 当前用户 的 View 允许授权（本体级或所有者级）——可复用 `AuthGrantCheckService.AnyAllowEntryFor` 的思路扩展为可过滤的查询；
  - 排序后按窗口（如每次 100 条）流式取候选，`CalculateFor` 精筛，攒满一页返回；skip 在精筛后的可见流上生效，彻底消除 300 池截断；
  - `UserFileController.Search` 改为接受可空 search（空串 = 浏览全部），直接调上述方法。
- 广场浏览与搜索走同一接口、同一语义：未输入关键词时展示全部可见资源的分页列表（默认按更新时间排序）。
- 原 `UserFileRecommendController` 的随机推荐降级为可选保留项（例如广场顶部"随便看看"横排），不再是浏览主路径。

备选方案 B（不推荐）：把搜索收窄到"有 To=All/AllMembers 允许条目"的集合，即浏览语义。优点是广场更"干净"、不暴露定向分享的资源名；缺点是与现状相比搜索能力变弱（被定向分享者无法按名找到资源），且"对齐"代价更大。若产品层面认为定向分享不应出现在广场，可选 B；否则选 A。

### 2.3 无限滚动

- 仓库内目前没有任何 IntersectionObserver/无限滚动实现（「我的收藏」等也是手动翻页），需新增一个可复用机制，建议做成小组件：`aarc-web/src/components/common/InfiniteLoad.vue` —— 渲染一个哨兵 div + 加载/完结态，内部用 IntersectionObserver，进入视口且非 loading、非 noMore 时 emit `reach`；父组件负责取数与追加。
- 两个页面统一为：每批 30~50 条，滚动到底自动加载；保留"没有更多了 / 清空搜索"的完结态文案（沿用 UserFileList 现有文案风格）。
- 注意筛选/排序/搜索变化时重置列表与哨兵状态；组件卸载时 disconnect observer。

### 2.4 UI 重制要点

- **UserFiles.vue 卡片**：收藏星标旁显示 `FavoriteCount`（>0 才显示数字）；名称下方可展示类型徽标与简介（截断）；`allowEdit` 时保留编辑入口。卡片信息区高度随内容调整（当前固定 65px）。
- **资源广场（UserFileMarket.vue）**：浏览与搜索合并为单一列表 + 顶部工具栏（类型筛选、排序：最新/收藏人数/近期收藏暴增/名称、搜索框）；移除"推荐/搜索"两套渲染分支；排序"收藏人数""近期收藏暴增"需要后端 orderby 支持（见 2.5）。
- **我的资源（UserFileList.vue）**：H1 改为「我的资源」与入口一致；手动「加载更多」换成 InfiniteLoad；工具栏样式与广场对齐（同一套布局/触发方式：输入防抖或回车，统一清空交互）。
- 两页共用卡片与滚动组件后，视觉/交互自然一致。

### 2.5 排序扩展：收藏人数（fav）与近期收藏暴增（favRecent）

**可行性结论**：两种排序都可行，但不能直接在 IQueryable 上写聚合计数排序——EF 会翻译成"每个候选行一个相关子查询"，且 `UserFavorite` 表现有索引只有 `(OwnerUserId, Type, Group)`（服务于"查某用户收藏了啥"），不支持按 ObjectId / LastActive 方向的聚合。因此采用**预聚合 + 内存排序**，并补两个索引。

**查询形态**（`GetAccessiblePaged` 内分支）：

- orderby 为 `fav` / `favRecent` 时：粗筛后的候选 id **全量物化**（纯 int 列表）→ 调 `GetMemberFavoriteCountMap(type, ids, since)` 做**一次** GROUP BY（`COUNT(DISTINCT OwnerUserId)`，仅统计 Member 及以上，与 2.1 口径一致）→ 内存按计数倒序（Id 倒序决胜）→ 走与时间/名称排序相同的窗口精筛攒页；
- `favRecent` 的 `since` 取近 7 天（常量 `recentFavoriteDays`，后续可按运营需要调整）。

**`LastActive` 语义修正（暴增排序的前置）**：`UserFavorite.LastActive` 原本不等于"收藏发生时间"——`UserFavoriteRepo.Add` 复活已删除收藏（取消后再收藏）时不更新时间。修复为复活时同步 `LastActive = now`。其余噪声经"按 OwnerUserId 去重计数"自然消除：同一用户给同一资源加分组产生的新行不会重复计数；取消后重新收藏本来就该计入近期。因此不引入专用 `FavoritedAt` 列。

**索引**（Sqlite + Sqlserver 双迁移）：

- `(Type, ObjectId, Deleted)`：服务全量/候选集内的按资源聚合；
- `(Type, Deleted, LastActive)`：服务近期时间窗范围聚合。

**长期可选**：若广场访问量变大，可在 `UserFile` 上加冗余计数字段（收藏/取消时维护），全量排序退化为普通索引列排序；但"同一用户多行分组"使去重人数的冗余维护易出错，本期不做。

### 2.6 追加需求（重制实施中补充）

- **广场"排除自己"**：`Search` 接口加 `excludeOwn` 参数；广场工具栏加 checkbox（仅登录可见），窄屏下搜索框独占一行、checkbox 不换行截断。
- **管理员可见私有资源**：管理员跳过可见性粗筛（可见全部，含零授权私有资源）；但对"他人而言不公开"的资源（无 All/AllMembers 允许授权且非自己所有），DTO 标记 `FavHidden`，前端隐藏收藏星标与收藏人数（不允许管理员借此收藏私有资源；服务端收藏接口本身不做资源可见性校验，属已知边界）。
- **`u:` 搜索约定**：搜索串以 `u:用户名` 开头时按所有者精确过滤（空格后可再接名称关键词）；卡片上的用户名可点击（hover 下划线），点击即填入 `u:用户名` 并发起搜索（`UserFiles` 组件 emit `searchOwner`，由广场页处理）。
- **收藏人数即时更新**：卡片收藏状态变化时前端直接 ±1 更新 `favoriteCount`（游客收藏不计入统计，故游客操作不增减），不再重新查询。

## 3. 推荐实现步骤

1. **后端 - 收藏计数**
   - `UserFavoriteRepo` 新增 `GetMemberFavoriteCountMap`（join Users 过滤 Member、按 OwnerUserId 去重）；
   - `UserFileDto` 加 `FavoriteCount`，在 `GetUserFiles` / `GetUserFileDtosByIds` 填充；
   - `dotnet build AARC.WebApi/AARC.WebApi.csproj -o temp-build` 验证。
2. **后端 - 统一可见性查询**
   - `UserFileRepo` 新增 `GetAccessiblePaged`（粗筛 + 窗口流式精筛 + 正确 skip/take），`Search` 接口改走它并允许空 search；
   - orderby 支持 `fav` / `favRecent`（候选 id 物化 + 预聚合 + 内存排序，见 2.5）；`UserFavoriteRepo.GetMemberFavoriteCountMap` 增加 `since` 参数；修复 `Add` 复活收藏时的 `LastActive`；
   - `UserFavorite` 补 `(Type, ObjectId, Deleted)`、`(Type, Deleted, LastActive)` 双索引，生成 Sqlite + Sqlserver 双迁移；
   - `UserFileRecommendController` 保留但不再是广场主数据源；
   - build 验证后运行 `gen-ts-client.ps1` / `gen-ts-client.sh`。
3. **前端 - 基础设施**
   - 新增 `aarc-web/src/components/common/InfiniteLoad.vue`（IntersectionObserver 哨兵）；
   - `UserFiles.vue` 卡片展示 FavoriteCount 并微调布局。
4. **前端 - 两页重制**
   - `UserFileMarket.vue`：合并浏览/搜索为单列表 + 统一工具栏 + 无限滚动；
   - `UserFileList.vue`：标题对齐「我的资源」，换用 InfiniteLoad，工具栏与广场一致；
   - `pnpm --filter aarc-web type-check` 验证。
5. **收尾**
   - 新增文件运行 `node scripts/add-license-headers.mjs --write`；
   - 手动回归：游客/正式用户/资源所有者三种身份下，广场浏览与搜索命中集合一致、计数只含 Member、滚动加载直至完结态。

## 4. 影响面与风险

- `UserFileDto` 加字段属兼容变更；`Search` 接口允许空 search 属行为放宽，旧调用方不受影响。
- 统一查询的流式精筛在 skip 很大时是 O(skip) 扫描；以当前资源量级可接受，后续可按 LastActive+Id 游标（keyset pagination）优化。
- 「推荐随机 10 条」若保留需明确其产品定位（建议挪为次要模块），否则直接移除以简化心智。
