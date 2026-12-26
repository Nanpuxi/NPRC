// ===== AARC COPYRIGHT HEADER BEGIN =====
// Copyright (c) 2024-2026 Au (Aurouscia/au114514/18971501210@189.cn).
// 本文件属于 AARC 项目，以 AGPLv3（GNU Affero General Public License v3.0）发布。
// 你可以自由使用、修改和再分发本文件，但须保留一切版权声明；
// 任何衍生作品（基于本项目修改、从本项目合并更改、从本项目 cherry-pick 提交、从本项目复制粘贴源码等方式）在分发或通过网络向用户提供服务时，必须按 AGPLv3 许可证开源。
// 完整的许可证文本见仓库根目录的 LICENSE 文件。
// ===== AARC COPYRIGHT HEADER END =====

using AARC.WebApi.Controllers.System;
using AARC.WebApi.Services.App.HttpAuthInfo;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Caching.Memory;

namespace AARC.WebApi.Utils;

public class RateLimitMiddleware
{
    private readonly RequestDelegate _next;
    private readonly IMemoryCache _cache;
    private static RateLimitAttribute DefaultRateLimitAttribute 
        => new(20, 20);

    public RateLimitMiddleware(RequestDelegate next, IMemoryCache cache)
    {
        _next = next;
        _cache = cache;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        // 必须是 Controller 动作才限流
        var endpoint = context.GetEndpoint();
        if (endpoint is null) { await _next(context); return; }

        // 如果是对于 ProxyController 的请求：直接放行
        var desc = endpoint.Metadata.GetMetadata<ControllerActionDescriptor>();
        if(desc is not null && desc.ControllerTypeInfo.Name == nameof(ProxyController)) {
            await _next(context);
            return;
        }

        // 如果是 SignalR Hub 请求：直接放行，避免 WebSocket/长轮询的频繁请求被限流
        if (endpoint.Metadata.GetMetadata<HubMetadata>() is not null)
        {
            await _next(context);
            return;
        }

        var rateLimit = GetRateLimit(endpoint);  // 读 Attribute
        if (rateLimit is null) { await _next(context); return; }

        var subject = GetSubject(context);
        var cacheKey = $"rateLimit:{subject}:{endpoint.DisplayName}"; 
        
        var span = TimeSpan.FromSeconds(rateLimit.Seconds);
        var maxReq = rateLimit.MaxRequests;

        // 原子操作：拿到或创建该 IP 的时间戳队列
        var queue = _cache.GetOrCreate<Queue<DateTime>>(cacheKey, entry =>
        {
            entry.SlidingExpiration = span;   // 无访问就自动回收
            return new Queue<DateTime>(maxReq);
        })!;

        lock (queue)   // 队列实例维度锁，粒度足够小
        {
            // 踢掉过期时间戳
            while (queue.Count > 0 && DateTime.UtcNow - queue.Peek() > span)
                queue.Dequeue();

            // 超过阈值 => 短路
            if (queue.Count >= maxReq)
            {
                context.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                return;
            }

            queue.Enqueue(DateTime.UtcNow);
        }

        await _next(context);
    }
    
    // 读取 Attribute 并缓存
    private RateLimitAttribute? GetRateLimit(Endpoint endpoint)
    {
        // 用 DisplayName 当缓存 key（Controller:Action）
        var key = $"meta:{endpoint.DisplayName}";
        return _cache.GetOrCreate(key, entry =>
        {
            entry.SlidingExpiration = TimeSpan.FromHours(24); // 编译完基本不会变
            // 先读方法，再读控制器，都没有就用全局默认值
            return endpoint.Metadata.GetMetadata<RateLimitAttribute>()
                ?? DefaultRateLimitAttribute;
        });
    }

    // 限流主体：已登录按用户维度计数，未登录退回 IP 维度
    // （登录、找回密码等匿名接口没有 uid，只能按 IP 兜底）
    private static string GetSubject(HttpContext context)
    {
        var uid = HttpUserIdProvider.GetUserIdFrom(context.User);
        return uid > 0 ? $"uid:{uid}" : $"ip:{GetClientIp(context)}";
    }

    private static string GetClientIp(HttpContext ctx)
    {
        var ip = ctx.Request.Headers["X-Forwarded-For"].ToString();
        if (!string.IsNullOrWhiteSpace(ip))
            return ip.Split(',', StringSplitOptions.RemoveEmptyEntries)[0].Trim();
        return ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }
}

[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class, Inherited = false, AllowMultiple = false)]
public sealed class RateLimitAttribute : Attribute
{
    public int Seconds { get; }
    public int MaxRequests { get; }

    public RateLimitAttribute(int seconds, int maxRequests)
    {
        Seconds = seconds;
        MaxRequests = maxRequests;
    }
}

public static class RateLimitExtensions
{
    public static IApplicationBuilder UseIpRateLimit(this IApplicationBuilder builder)
        => builder.UseMiddleware<RateLimitMiddleware>();
}