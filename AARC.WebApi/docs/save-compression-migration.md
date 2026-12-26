# 存档压缩性能问题诊断与存量数据迁移方案

> 状态：设计文档（问题已确认，方案待实施）
> 涉及项目：AARC.WebApi、AARC.Diff、aarc-web（SaveDiffs 页面）
> 实测数据（2026-12-05，本机 Release 直跑，基准程序在 temp/lzbench）：16M 字符全重复内容 LZ 压缩 20.35s / 解压 0.074s；16M 字符模拟存档 JSON LZ 压缩 6.38s / 解压 0.896s；同一 JSON gzip 压缩仅 0.262s（约 24 倍差距）。压缩耗时随尺寸翻倍增长约 2.8~4 倍（增长指数 ≈1.4~1.5），实证超线性。

## 1. 问题描述

### 1.1 症状

后端偶发长时间高 CPU 占用（单核/多核被打满，持续数十秒到分钟级），无固定触发周期，与"大存档被保存或打开"这一事件强相关。

### 1.2 根因：LZStringCSharp 压缩算法的超线性复杂度

后端所有存档数据压缩都经过 `Services/Saves/SaveDataCompression.cs` → `LZString.CompressToUint8Array`，引用的 LZStringCSharp 1.4.0 是 lz-string JS 的逐行移植（[源码](https://github.com/kreudom/lz-string-csharp/blob/master/LZString.cs)）。其 `_compress` 核心循环存在三个问题：

1. **逐字符字符串拼接**：每个输入字符执行 `context_wc = context_w + context_c`。对高重复度数据（存档 JSON 正是如此——大量重复的 `"pos":`、`"id":` 等键名），`w` 会持续增长到数百上千字符才重置，每次拼接整串拷贝。整体复杂度约 O(n^1.5)，最坏 O(n²)。10MB 的高重复 JSON 意味着数十亿次字符拷贝和海量 GC，单核 100% 可持续数十秒到数分钟。
2. **无界字典**：`Dictionary<string,int>` 的 key 是完整子串，随输入无界增长，内存膨胀严重。
3. **热循环低效**：循环内反复 `Math.Pow`、逐字符 `uncompressed[ii].ToString()` 分配。

触发路径（每条都是整存档量级输入）：

| 路径 | 代码位置 | 触发时机 |
|---|---|---|
| 保存时全量压缩 | `Repos/Saves/SaveRepo.cs` `UpdateData` → `SaveDataCompression.Compress` | 每次保存（含所有者） |
| 旧档解压 + diff + diff 压缩 | `SaveRepo.cs` `UpdateDataAndDiff` → `SaveDiffService.CreateDiff` | 非所有者保存 |
| 打开存档全量解压 | `SaveRepo.cs` `LoadData` → `Decompress` | 每个查看者每次打开 |

### 1.3 放大因素

- **Diff 输入无大小限制**：`Controllers/Saves/SaveController.cs` 的 `UpdateDataCompressed` 用 `GZipStream` 直接 `ReadToEnd()`，解压后大小无任何限制（multipart 默认上限 128MB，gzip 对高重复数据压缩比可达 ~1000:1，理论可解出数十 GB——gzip 炸弹）。`UpdateData` 的 form 字符串受默认 form value 上限（约 4MB）隐式保护，两条路径限额不一致。
- **CPU 重活放在数据库事务内**：`SaveRepo.UpdateDataAndDiff` 在 SQLite/SQL Server 事务内执行解压 + diff + LZString 压缩，长时间持有写锁，会连带阻塞所有其他请求。
- **diff 结果二次放大**：全量重写场景下 diff ≈ 2× 存档大小，再喂给超线性的 LZString 压缩。
- `DiffUtils.DeepEquals.CompareObject` 对每个对象节点分配两个数组 + 两个字典，常数开销大（线性但 GC 压力大）。

注：Diff 算法本身（`AARC.Diff`）已字典化，是线性的，无 LCS 类复杂度爆炸；`JsonDocument` 默认 MaxDepth=64 也不会栈溢出。协作（CollabRoomManager）与聊天模块的队列、patch、快照均有界且有限流，已排除。

### 1.4 修复措施概览

1. **换掉存档本体的压缩算法**（治本，详见下文第 2、3 节）。
2. **输入限制**（已实现）：`UpdateDataCompressed` 解压流加计数上限（`SaveDataLimits.MaxSaveJsonChars`，边解压边计数、超限即抛，不物化完整字符串；初版 16M 字符，后收紧为 **3M 字符**——实地检查 >2M 字符的存档在前端几乎无法打开/编辑（疑为脚本写入），冻结可接受），`UpdateData` 经 `[RequestFormLimits(ValueLengthLimit)]` 与 `ThrowIfSaveDataTooLarge` 对齐同一上限；`UpdateDataCompressed` 的 multipart 请求体经 `[RequestFormLimits(MultipartBodyLengthLimit)]` 限 16MB（作用域 attribute，不全局收紧 FormOptions，避免影响 UserFile/SVG 上传）。
3. **diff 限幅**（已实现）：`SaveDiffService.Package` 的 diff JSON 超过 `SaveDataLimits.MaxDiffJsonChars`（4M 字符）时截断——`Data` 置空、`Length` 保留原始长度；截断条目与正常条目（压缩后非空）可区分，前端对空 data 显示"缺少值"。diff 压缩已从 LZString 切换为 gzip（见第 2 节），超线性压缩路径至此完全消除。
4. **结构性改动**（已实现）：`SaveRepo.UpdateDataAndDiff` 把解压 + diff + 压缩全部挪到事务外（`SaveDiffService` 拆分为纯计算的 `BuildDiff` 与写入的 `AddDiff`），事务内只保留实体写入；并发安全仍由心跳机制保证（同一时刻只有心跳持有者能进入保存流程）。
5. **可观测性**：压缩/diff 入口记录输入长度与耗时，超阈值 `LogWarning`。

## 2. 新压缩算法选型

存档本体（`Save.DataCompressed`）改用 .NET 内置的 `System.IO.Compression`：

| 候选 | 优点 | 缺点 | 结论 |
|---|---|---|---|
| **GZipStream** | 有 magic bytes（`1F 8B`）可嗅探格式；压缩比对 JSON 足够好 | 速度略低于 Brotli | **采用** |
| BrotliStream | 比 gzip 快、比 gzip 体积小 | **无 magic bytes**，无法嗅探存量格式 | 排除 |
| 保留 LZString | 无需迁移 | 超线性 CPU，即本问题本身 | 排除 |

选 gzip 的核心理由：**存量 LZ 数据没有自描述头**，必须靠"新格式有确定 magic、旧格式没有"来区分两种编码，gzip 恰好满足。`GZipStream`（`CompressionLevel.Optimal`）对这个量级的 JSON 压缩速度比 LZStringCSharp 快几个数量级。

**SaveDiff.Data 已同步迁移为 gzip**（原决策为"不换格式"，经可行性分析后实施）：后端 `SaveDiffService.Package` 新数据一律 gzip 压缩；前端 `SaveDiffs.vue` 按头字节双格式解码——gzip magic `1F 8B` 走原生 `DecompressionStream('gzip')`（零新依赖），存量 LZ 数据继续走 lz-string 的 `decompressFromBase64`（依赖保留）。diff JSON 根恒为 `'{'`，LZ 首字节恒为 `0x37`，两种格式在数据域内无歧义。存量 39 万余条 LZ diff 不迁移（历史审核数据，按需解码即可）。DTO 字段 `lzJsonDataBase64` 名称保留（仅 base64 of bytes，无 API 形状变动），字段语义以注释说明。

## 3. 存量数据迁移分析

### 3.1 受影响数据盘点

| 数据 | 位置 | 现状 | 迁移动作 |
|---|---|---|---|
| 存档明文（旧字段） | `Save.Data`（string?） | 早期未压缩的遗留，`LoadData` 兜底读取 | 压缩为 gzip 写入 `DataCompressed`，置空 `Data` |
| 存档压缩数据 | `Save.DataCompressed`（byte[]?） | 全部为 LZString Uint8Array 格式 | LZ 解压 → gzip 重压缩 |
| diff 数据 | `SaveDiff.Data`（byte[]） | 存量 LZ；新数据已改 gzip（前端双格式嗅探，见第 2 节） | 存量**不迁移**；写入路径已切 gzip（已实现） |

备份文件（`SaveBackupFileService`，zip 存档）已是 `System.IO.Compression`，无需迁移。

### 3.2 格式识别方案（不写新列 vs 新增格式列）

**推荐：magic bytes 嗅探，不加列（已按此实现）。**

- 新写入的 gzip 数据前两字节恒为 `1F 8B`；
- **域内无歧义证明（实施时发现，强于原设计）**：LZ 输出首字节由首字符的低位编码决定，存档 JSON 根恒为 `'{'`，因此 LZ 数据首字节恒为 `0x37`，数学上不可能等于 gzip magic `0x1F`。原方案担心的"LZ 数据前两字节恰好为 1F 8B"在存档数据域内不会发生，跨格式回退成为不必要的死代码，实现中已去除；
- 兜底改为更实用的 **JSON 根校验**：LZ 无校验和，损坏数据会静默解出垃圾字符串；`Decompress` 要求解码结果以 `'{'` 开头（跳过前导空白），否则返回 null，调用方回退到旧字段 `Data`。gzip 自带 CRC32，损坏可可靠检出。

备选：给 `Save` 加 `DataCompressionFmt` 字节列（0=LZ，1=gzip）。更严谨但要多一次 EF migration，且历史列全是 LZ（默认值即可），收益相对嗅探不大。

### 3.3 迁移策略对比

| 策略 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| **懒迁移（推荐主策略）** | 读取路径按需识别格式解码；**写入路径统一写 gzip**——存档一旦再被保存即自然迁移 | 零停机、零额外任务；活跃存档（真正会被打开/编辑的）很快全部迁移 | 死存档永远留在 LZ 格式（反正也没人读） |
| 批量离线迁移 | 一次性脚本扫全表重写 | 彻底、DB 立即瘦身 | 需要停机或承担并发写冲突；**最慢的行恰恰是最大的 LZ 炸弹**——批量任务自己就会触发本问题，必须限速/限量 |
| 混合 | 懒迁移为主 + 可选批量任务处理冷数据 | 兼顾 | 复杂度最高 |

**推荐采用懒迁移**，理由：

1. LZ 数据的读取成本只在"被打开"时产生，冷存档不打开就没有成本；
2. 高 CPU 风险主要来自**写入路径**（保存时压缩），懒迁移后第一次保存即写 gzip，之后该存档永久脱离 LZ 链路；
3. 生产环境数据量（单实例 SQLite / 小型 SQL Server）不值得为死数据承担批量任务的停机与冲突风险。

如后续确实要清理冷数据，再用第 3.4 节的批量脚本做一次性收尾（脚本因此可以慢慢跑，不赶时间）。

### 3.4 （可选）批量迁移脚本设计要点

若实施批量迁移（独立 console 工具或 WebApi 管理端点均可），要点：

1. **分页扫描**：按 `Id` 游标分页（每页 50~100 行），只取 `Id, Data, DataCompressed`，避免一次物化全表。
2. **跳过非 LZ 行**：`DataCompressed` 以 `1F 8B` 开头（已迁移）或两者皆空的行直接跳过。
3. **大小护栏**：单行解压后超过阈值（同第 1.4 节上限）时**不迁移、记录日志**——这些行正是超线性 LZ 解压的炸弹，应留给人工处理或先截断评估。
4. **限速**：每行处理完 `Task.Delay` 几十毫秒，或按时间片工作（跑 5 分钟停 1 分钟），避免批量任务本身制造 CPU 高峰。
5. **并发写安全**：迁移期间用户可能正在保存同一存档。逐行采用"读 → 转换 → `ExecuteUpdate` 且 `WHERE` 条件校验原值未变（或比较 LastActive）"的乐观并发；校验失败跳过该行留待下一轮，不加长事务。
6. **进度与日志**：记录已处理/跳过/失败计数与总行数，失败行（解压异常）不影响后续行。
7. **耗时估算**：`Σ(行解压大小) / LZString 解压速率`。LZ 解压近似线性但慢（字典存完整字符串），经验上按每秒数十 MB 估算，再加限速系数。

### 3.5 一致性与正确性验证

1. **双格式共存期**：`SaveDataCompression` 改为"读取嗅探双格式、写入只写 gzip"。这是迁移期的唯一事实入口，`LoadData`/`UpdateDataAndDiff`/备份应用等所有读取点自动受益。
2. **往返校验**：迁移工具或单元测试对每个抽样行验证 `gzip decompress(gzip compress(x)) == x`；对旧格式验证 `LZ decompress` 与嗅探分支结果一致。
3. **回归测试**（已实现于 `AARC.WebApi.Test/Saves/SaveDataCompressionTests.cs`）：LZ 样本解码、gzip 样本解码与往返、"LZ JSON 首字节恒为 0x37 不撞 gzip magic"的域内保证（替代原计划中"构造首字节 1F 8B 的 LZ 样本"——域内不存在）、垃圾字节/损坏 gzip/非 JSON 内容被 `'{'` 根校验过滤为 null。
4. **端到端冒烟**：迁移后验证——打开存档（含旧 LZ 存档）、保存（所有者/非所有者）、diffs 页面渲染、备份应用、导出工程文件。
5. **前端零改动**：本方案不动 `LoadData` 返回的明文 JSON，也不动 diff 的 LZ 格式，前端无感知。

### 3.6 回滚与备份

1. 迁移/上线前备份数据库文件（SQLite 直接拷贝 `.db`；SQL Server 用数据库备份）。
2. 懒迁移是**单向但无损**的：旧 LZ 数据仍可读，代码回滚到旧版本也能读 gzip 之外的所有旧数据；但若回滚代码，新版本写入的 gzip 行将无法被旧代码解压——因此回滚代码前需确认回滚窗口内没有新写入，或接受回滚后重新保存受影响存档。
3. 批量迁移脚本必须支持**断点续跑**（游标按 Id，跳过已迁移行天然幂等），中途失败重跑不会产生半迁移状态。

### 3.7 上线顺序建议

1. 第一步（防炸，独立可上）：输入限制 + diff 限幅 + 事务外移 + 观测日志。此步不迁数据，先把"CPU 炸弹"引信拆掉。**进度：输入限制、diff 限幅与事务外移已实现**（`SaveDataLimits`、`SaveDiffService.Package/BuildDiff/AddDiff`，测试在 `AARC.WebApi.Test`）；观测日志待做。
2. 第二步（换算法）：`SaveDataCompression` 双格式嗅探读取 + gzip 写入，懒迁移生效。**已实现**：写入统一 gzip（`GZipStream`），读取按 magic 嗅探双格式并做 `'{'` 根校验（见第 3.2 节的域内证明）；存量 LZ 数据随下次保存自然重写为 gzip。实测 16M JSON：LZ 压缩 6.38s → gzip 压缩 0.262s（约 24 倍）。
3. 第三步（可选收尾）：批量迁移脚本处理冷数据，或长期保留懒迁移不做收尾。
