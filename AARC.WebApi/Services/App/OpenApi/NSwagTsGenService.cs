// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using NJsonSchema.CodeGeneration.TypeScript;
using NSwag;
using NSwag.CodeGeneration.TypeScript;

namespace AARC.WebApi.Services.App.OpenApi
{
    public class NSwagTsGenService(
        IHttpContextAccessor httpContextAccessor)
    {
        public const string defaultOutputPath
            = "../aarc-web/src/app/com/apiGenerated.ts";
        public const string hereOutputPath
            = "./apiGenerated.ts";
        public async Task<int> GenApiTsClient(bool writeHere = false)
        {
            var document = await GetOpenApiDocument();
            var settings = new TypeScriptClientGeneratorSettings();
            settings.TypeScriptGeneratorSettings.TypeStyle = TypeScriptTypeStyle.Interface;
            settings.ClassName = "{controller}Client";
            settings.Template = TypeScriptTemplate.Axios;
            settings.UseAbortSignal = true;
            var generator = new TypeScriptClientGenerator(document, settings);
            var code = generator.GenerateFile();
            code = ReplaceFixes(code);
            var outputPath = writeHere ? hereOutputPath : defaultOutputPath;
            using var outputStream = File.Open(outputPath, FileMode.Create);
            using var writer = new StreamWriter(outputStream);
            await writer.WriteAsync(code);
            AppendFixes(writer);
            writer.Flush();
            return code.Length;
        }
        public async Task<OpenApiDocument> GetOpenApiDocument()
        {
            var http = httpContextAccessor.HttpContext
                ?? throw new Exception("获取http上下文失败");
            var scheme = http.Request.Scheme;
            var host = http.Request.Host;
            var docName = NSwagService.documentName;
            var url = $"{scheme}://{host}/swagger/{docName}/swagger.json";
            var document = await OpenApiDocument.FromUrlAsync(url);
            return document;
        }

        /// <summary>
        /// 修复 Blob 的 type 问题
        /// </summary>
        public string ReplaceFixes(string code)
        {
            return code.Replace(
                "new Blob([response.data], { type: response.headers[\"content-type\"] })",
                "new Blob([response.data], { type: String(response.headers[\"content-type\"] || \"\") })"
                );
        }

        private const string unUsedImportFix
            = "let c:CancelToken|0=0;if(c){}";
        /// <summary>
        /// 修复 CancelToken 导入未使用的问题
        /// </summary>
        public void AppendFixes(StreamWriter sw)
        {
            sw.WriteLine();
            sw.WriteLine();
            sw.WriteLine("//修复“CancelToken导入未使用”的问题");
            sw.WriteLine(unUsedImportFix);
        }
    }
}
