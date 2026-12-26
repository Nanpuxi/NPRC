// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.Text.Json;
using System.Text.Json.Nodes;
using AARC.WebApi.Models.DbModels.Saves;
using AARC.Diff;
using AARC.WebApi.Models.Db.Context;
using AARC.WebApi.Repos;
using AutoMapper;
using AutoMapper.QueryableExtensions;
using Microsoft.EntityFrameworkCore;

namespace AARC.WebApi.Services.Saves;

public class SaveDiffService(
    AarcContext context,
    IMapper mapper,
    ILogger<SaveDiffService> logger)
{
    private DbSet<SaveDiff> SaveDiffs => context.SaveDiffs;
    private IQueryable Users => context.Users.Existing();
    public void CreateDiff(JsonDocument oldSave, JsonDocument newSave, int saveId, int userId, bool saveChanges)
    {
        var res = BuildDiff(oldSave, newSave, saveId, userId);
        AddDiff(res, saveChanges);
    }

    /// <summary>
    /// 纯计算：生成 diff 实体但不写入数据库——可在数据库事务外调用，
    /// 使解压/diff/压缩等高 CPU 工作不占用事务写锁（见 docs/save-compression-migration.md）
    /// </summary>
    public SaveDiff BuildDiff(JsonDocument oldSave, JsonDocument newSave, int saveId, int userId)
    {
        JsonNode diffNode;
        try
        {
            var options = CreateOptions();
            diffNode = DiffGenerator.Diff(oldSave, newSave, options);
        }
        catch (Exception ex)
        {
            logger.LogError(ex,
                "创建存档diff失败：saveId={SaveId}, userId={UserId}。" +
                "若是DiffException，通常是客户端save.ts/config.ts新增了数组而SaveDiffService.CreateOptions未同步",
                saveId, userId);
            throw;
        }
        var diffJson = diffNode.ToJsonString();
        return Package(diffJson, saveId, userId, SaveDataLimits.MaxDiffJsonChars, logger);
    }

    /// <summary>
    /// 把 <see cref="BuildDiff"/> 的产物写入上下文（配合事务外移使用）
    /// </summary>
    public void AddDiff(SaveDiff diff, bool saveChanges)
    {
        SaveDiffs.Add(diff);
        if (saveChanges)
            context.SaveChanges();
    }

    /// <summary>
    /// 把 diff JSON 打包为 SaveDiff 实体。<br/>
    /// 压缩格式：新数据一律 gzip（存量为 LZString，前端 SaveDiffs 页面按 gzip magic
    /// 1F 8B 嗅探双格式解码，见 docs/save-compression-migration.md）。<br/>
    /// 超过 maxChars 时截断：Data 置空、Length 保留原始长度；
    /// 截断条目的 Data 为空数组，与正常条目（压缩后非空）可区分，前端显示"缺少值"。
    /// </summary>
    public static SaveDiff Package(string diffJson, int saveId, int userId, int maxChars, ILogger? logger = null)
    {
        if (diffJson.Length > maxChars)
        {
            logger?.LogWarning("存档diff过大被截断：saveId={SaveId}, userId={UserId}, 长度{Length}",
                saveId, userId, diffJson.Length);
            return new SaveDiff
            {
                Length = diffJson.Length,
                Data = [],
                UserId = userId,
                SaveId = saveId,
                Time = DateTime.Now,
            };
        }
        return new SaveDiff
        {
            Length = diffJson.Length,
            Data = SaveDataCompression.Compress(diffJson),
            UserId = userId,
            SaveId = saveId,
            Time = DateTime.Now,
        };
    }

    public List<SaveDiffDto> GetDiffs(int saveId, int userId, int skip, int take)
    {
        if (saveId == 0 && userId == 0)
            throw new RqEx("saveId和UserId不能同时为0");
        take = Math.Clamp(take, 1, 20);
        var q = SaveDiffs.AsQueryable();
        if(saveId > 0)
            q = q.Where(x => x.SaveId == saveId);
        if (userId > 0)
            q = q.Where(x => x.UserId == userId);
        var res = q
            .OrderByDescending(x => x.Id)
            .Skip(skip)
            .Take(take)
            .ProjectTo<SaveDiffDto>(mapper.ConfigurationProvider)
            .ToList();
        
        var userIds = res.Select(x => x.UserId).Distinct().ToList();
        var userNames = context.Users
            .Where(u => userIds.Contains(u.Id))
            .ToDictionary(u => u.Id, u => u.Name);
        foreach (var item in res)
        {
            if (userNames.TryGetValue(item.UserId, out var name))
                item.UserName = name;
        }
        return res;
    }

    /// <summary>
    /// 创建DiffGenerator的选项对象<br/>
    /// 此处与客户端的save.ts绑定，那边如果新增了数组，这边必须同步跟进<br/>
    /// 肯定向后兼容，而只有前端程序可能版本落后，所以不存在版本问题
    /// </summary>
    public static DiffOptions CreateOptions()
    {
        return new DiffOptions
        {
            KeyedArrayConfigs = [
                new KeyedArrayConfig(["points"], false),
                new KeyedArrayConfig(["lines"], true),
                new KeyedArrayConfig(["lineStyles"], true),
                new KeyedArrayConfig(["lineGroups"], true),
                new KeyedArrayConfig(["textTags"], false),
                new KeyedArrayConfig(["textTagIcons"], true),
                new KeyedArrayConfig(["patterns"], true),
                new KeyedArrayConfig(["styleSlices"], false),
                new KeyedArrayConfig(["timeSlices"], false),
                new KeyedArrayConfig(["dataSources"], false),
                new KeyedArrayConfig(["staStyles"], true),
                new KeyedArrayConfig(["tagStyles"], true),
                new KeyedArrayConfig(["customTools"], true),
                new KeyedArrayConfig(["selectionGroups"], false)
            ],
            LongArrayConfigs = [
                new LongArrayConfig(["pointLinks"], PtLinkEqMark),
                new LongArrayConfig(["config", "snapRayAngles"], x => x.ToString()),
                new LongArrayConfig(["config", "snapRayAnglesForFree"], x => x.ToString()),
                new LongArrayConfig(["config", "pinyinConvertPresets"], PresetNameMark),
                new LongArrayConfig(["config", "staStyleChain"], x => x.ToString()),
                new LongArrayConfig(["config", "tagStyleChain"], x => x.ToString()),
                new LongArrayConfig(["config", "lineGroupDefault", "staStyleChain"], x => x.ToString()),
                //标签样式级联（2026-11-29）：默认分组的组级标签样式链（Line/LineGroup
                // 的 tagStyleChain 在键控数组元素内部，走 keyed obj replace，无需注册）
                new LongArrayConfig(["config", "lineGroupDefault", "tagStyleChain"], x => x.ToString()),
                //批次 D 剩余（2026-11-18）：自定义工具禁用列表（string[]，同 staStyleChain 一档）
                new LongArrayConfig(["config", "customToolDisabled"], x => x.ToString())
            ]
        };

        static string PresetNameMark(JsonElement preset)
        {
            if (preset.TryGetProperty("name", out JsonElement name))
            {
                if (name.ValueKind != JsonValueKind.String)
                    throw new InvalidOperationException("pinyinConvertPreset的name属性非string");
                return name.GetString()!;
            }
            throw new InvalidOperationException("pinyinConvertPreset的name属性缺失");
        }

        static string PtLinkEqMark(JsonElement link)
        {
            if (link.TryGetProperty("pts", out JsonElement pts))
            {
                if (pts.ValueKind != JsonValueKind.Array || pts.GetArrayLength() != 2)
                    throw new InvalidOperationException("pointLink的pts属性异常");
                try
                {
                    var num0 = pts[0].GetDecimal();
                    var num1 = pts[1].GetDecimal();
                    return $"{num0}-{num1}";
                }
                catch
                {
                    throw new InvalidOperationException("pointLink的pts属性非number[]");
                }
            }
            throw new InvalidOperationException("pointLink的pts属性缺失");
        }
    }
}

public class SaveDiffDto
{
    public int Id { get; set; }
    public int SaveId { get; set; }
    public int UserId { get; set; }
    public string? UserName { get; set; }
    /// base64 编码的 diff 数据：新数据为 gzip（头字节 1F 8B），存量为 lz-string，前端按头字节嗅探
    public string? LzJsonDataBase64 { get; set; }
    public int Length { get; set; }
    public int AddedCount { get; set; }
    public int RemovedCount { get; set; }
    public int ModifiedCount { get; set; }
    public string? Time { get; set; }
}

public class SaveDiffDtoProfile : Profile
{
    public SaveDiffDtoProfile()
    {
        CreateMap<SaveDiff, SaveDiffDto>()
            .ForMember(
                destinationMember: x => x.Time,
                memberOptions: mem => mem.MapFrom(x
                    => x.Time.ToString("yyyy-MM-dd HH:mm")))
            .ForMember(
                destinationMember: x => x.LzJsonDataBase64,
                memberOptions: mem => mem.MapFrom(x
                    => Convert.ToBase64String(x.Data)));
    }
}