// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using System.Text.Json;
using System.Text.Json.Nodes;

namespace AARC.Diff;

public static class DiffGenerator
{
    public static JsonNode Diff(JsonDocument oldObj, JsonDocument newObj, DiffOptions options)
    {
        JsonNode writeTo = new JsonObject();
        CheckJsonDocument(oldObj);
        CheckJsonDocument(newObj);
        DiffGeneratorObject.Diff(oldObj.RootElement, newObj.RootElement, options, [], writeTo);
        return writeTo;
    }

    public static JsonNode Diff(Stream oldJson, Stream newJson, DiffOptions options)
        => Diff(ParseStream(oldJson), ParseStream(newJson), options);
    public static JsonNode Diff(string oldJson, Stream newJson, DiffOptions options)
        => Diff(ParseString(oldJson), ParseStream(newJson), options);
    public static JsonNode Diff(Stream oldJson, string newJson, DiffOptions options)
        => Diff(ParseStream(oldJson), ParseString(newJson), options);
    public static JsonNode Diff(string oldJson, string newJson, DiffOptions options)
        => Diff(ParseString(oldJson), ParseString(newJson), options);

    private static JsonDocument ParseStream(Stream json)
    {
        JsonDocument doc;
        try { doc = JsonDocument.Parse(json); }
        catch { throw new DiffException("json格式异常", []); }
        CheckJsonDocument(doc);
        return doc;
    }
    private static JsonDocument ParseString(string json)
    {
        JsonDocument doc;
        try { doc = JsonDocument.Parse(json); }
        catch { throw new DiffException("json格式异常", []); }
        CheckJsonDocument(doc);
        return doc;
    }

    private static void CheckJsonDocument(JsonDocument doc)
    {
        if (doc.RootElement.ValueKind != JsonValueKind.Object)
            throw new DiffException("json不是对象", []);
    }
}