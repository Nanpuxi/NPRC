// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

namespace AARC.WebApi.Utils;

public static class ListExtensions
{
    public static List<T> DistinctAndTake<T>(this List<T>? source, int x)
    {
        if (source is null || x <= 0)
            return [];

        var distinctSet = new HashSet<T>(source);
        var distinctList = distinctSet.ToList();

        if (distinctList.Count <= x)
            return distinctList;
        return distinctList.Take(x).ToList();
    }

    /// <summary>
    /// 按 keyList 中 key 的顺序对列表进行排序。不在 keyList 中的元素排在末尾。
    /// </summary>
    public static void OrderByKeyList<T, TKey>(
        this List<T> source, Func<T, TKey> keySelector, List<TKey> keyList)
        where TKey : notnull
    {
        var orderDict = keyList
            .Select((key, idx) => (key, idx))
            .ToDictionary(x => x.key, x => x.idx);
        source.Sort((a, b) =>
        {
            int orderA = orderDict.TryGetValue(keySelector(a), out var idxA) ? idxA : int.MaxValue;
            int orderB = orderDict.TryGetValue(keySelector(b), out var idxB) ? idxB : int.MaxValue;
            return orderA.CompareTo(orderB);
        });
    }
}