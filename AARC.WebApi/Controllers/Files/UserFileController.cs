// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Models.DbModels.Enums;
using AARC.WebApi.Models.DbModels.Identities;
using AARC.WebApi.Repos.Files;
using AARC.WebApi.Services.App.ActionFilters;
using AARC.WebApi.Services.Files;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace AARC.WebApi.Controllers.Files
{
    [Authorize]
    [ApiController]
    [Route(ApiConsts.routePattern)]
    public class UserFileController(
        UserFileRepo userFileRepo,
        UserFileService userFileService
        ) : Controller
    {
        [HttpPost]
        [UserCheck(UserType.Member)]
        public bool Upload(
            IFormFile? userFile,
            IFormFile? userFileThumb,
            [FromForm]string? displayName,
            [FromForm]string? intro,
            [FromForm]UserFileType type = UserFileType.Icon,
            [FromForm]int? overwriteId = null)
        {
            if (overwriteId.HasValue)
                userFileRepo.Overwrite(overwriteId.Value, userFile, userFileThumb, intro);
            else
                userFileRepo.Add(userFile, userFileThumb, displayName, intro, type);
            return true;
        }

        [HttpGet]
        [UserCheck(UserType.Member)]
        public UserFileDto? FindExisting([FromQuery]string displayName, [FromQuery]UserFileType type)
        {
            return userFileRepo.FindExisting(displayName, type);
        }

        [HttpPost]
        [UserCheck(UserType.Member)]
        public bool Edit(
            [FromForm] int id,
            [FromForm] string? displayName,
            [FromForm] string? intro)
        {
            userFileRepo.Edit(id, displayName, intro);
            return true;
        }

        [HttpDelete]
        [UserCheck(UserType.Member)]
        public bool Delete([FromForm] int id)
        {
            userFileRepo.Delete(id);
            return true;
        }
        
        [HttpGet]
        public List<UserFileDto> Get(int skip = 0, int take = 50, string? search = null, string? orderby = null, UserFileType? type = null)
        {
            return userFileRepo.GetUserFiles(skip, take, search, orderby, type);
        }

        [HttpGet]
        public List<string> GetPrefixes()
        {
            return userFileRepo.GetPrefixes();
        }

        [AllowAnonymous]
        [HttpGet]
        public List<UserFileDto> Search(string? search = null, string? orderby = null, int skip = 0, int take = 50, UserFileType? type = null, bool excludeOwn = false, bool includeRecentFavCount = false)
        {
            return userFileRepo.GetAccessiblePaged(search, orderby, type, skip, take, excludeOwn, includeRecentFavCount);
        }

        /// <summary>
        /// 按 uniqueName 输出文件内容（匿名可访问，与 /userfile 静态路径等价）。<br/>
        /// 覆盖上传后物理文件（md5 URL）会变，但本路径按 uniqueName 解析、始终指向最新内容，
        /// 适合作为存档数据源的长期引用。<br/>
        /// 缓存策略：ETag 取内容 md5（StoreName），并要求每次回源校验（no-cache），
        /// 内容未变时由 ETag/LastModified 命中 304，变化时客户端能拿到新版。
        /// </summary>
        [AllowAnonymous]
        [HttpGet]
        public new IActionResult Content(string uniqueName)
        {
            var info = userFileRepo.GetContentInfo(uniqueName);
            if (info is null)
                return NotFound();
            var (storeName, lastActive) = info.Value;
            var path = userFileService.GetPhysicalPath(storeName);
            if (!global::System.IO.File.Exists(path))
                return NotFound();
            var contentType = Path.GetExtension(storeName).ToLowerInvariant() switch
            {
                ".json" => "application/json",
                ".svg" => "image/svg+xml",
                ".png" => "image/png",
                ".jpg" or ".jpeg" => "image/jpeg",
                ".webp" => "image/webp",
                _ => "application/octet-stream"
            };
            Response.Headers.CacheControl = "no-cache";
            var etag = new EntityTagHeaderValue($"\"{storeName}\"");
            return PhysicalFile(path, contentType, lastActive, etag, true);
        }
    }
}
