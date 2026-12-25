using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.Infrastructure.Middleware;

public class TenantResolutionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<TenantResolutionMiddleware> _logger;

    public TenantResolutionMiddleware(RequestDelegate next, ILogger<TenantResolutionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context, ITenantContext tenantContext, LeadTrackerDbContext dbContext)
    {
        try
        {
            var path = context.Request.Path.Value?.ToLowerInvariant();
            if (ShouldSkipTenantResolution(path))
            {
                await _next(context);
                return;
            }

            var isAuthenticated = context.User.Identity?.IsAuthenticated == true;
            var orgIdHeader = context.Request.Headers["X-Org-Id"].FirstOrDefault();

            if (!isAuthenticated)
            {
                // Never resolve a tenant from an unauthenticated header.
                if (!string.IsNullOrEmpty(orgIdHeader))
                {
                    _logger.LogWarning("Rejected unauthenticated request that supplied X-Org-Id");
                }

                await _next(context);
                return;
            }

            var orgIdClaim = context.User.FindFirst("org_id");
            if (orgIdClaim == null || !Guid.TryParse(orgIdClaim.Value, out var jwtOrgId))
            {
                _logger.LogWarning("Authenticated request is missing a valid org_id claim");
                await WriteForbiddenAsync(context, "Organization context could not be resolved");
                return;
            }

            if (!string.IsNullOrEmpty(orgIdHeader))
            {
                if (!Guid.TryParse(orgIdHeader, out var headerOrgId))
                {
                    _logger.LogWarning("Rejected request with invalid X-Org-Id format");
                    await WriteForbiddenAsync(context, "Invalid organization header");
                    return;
                }

                if (headerOrgId != jwtOrgId)
                {
                    _logger.LogWarning("Rejected X-Org-Id {HeaderOrgId} that does not match JWT org_id {JwtOrgId}", headerOrgId, jwtOrgId);
                    await WriteForbiddenAsync(context, "Organization header does not match authenticated tenant");
                    return;
                }
            }

            var organization = await dbContext.Organizations
                .AsNoTracking()
                .Where(o => o.Id == jwtOrgId && o.IsActive)
                .Select(o => new { o.Id, o.Name })
                .FirstOrDefaultAsync();

            if (organization == null)
            {
                _logger.LogWarning("Authenticated organization {OrgId} was not found or is inactive", jwtOrgId);
                await WriteForbiddenAsync(context, "Organization is invalid or inactive");
                return;
            }

            if (tenantContext is TenantContext mutableContext)
            {
                mutableContext.OrganizationId = organization.Id;
                mutableContext.OrganizationName = organization.Name;
            }

            var userIdClaim = context.User.FindFirst("user_id");
            var userEmailClaim = context.User.FindFirst(System.Security.Claims.ClaimTypes.Email);

            if (userIdClaim != null && Guid.TryParse(userIdClaim.Value, out var businessUserId))
            {
                var businessUser = await dbContext.BusinessUsers
                    .IgnoreQueryFilters()
                    .Where(bu => bu.Id == businessUserId && bu.IsActive && bu.OrganizationId == organization.Id)
                    .Select(bu => new { bu.Id, bu.Email })
                    .FirstOrDefaultAsync();

                if (businessUser == null)
                {
                    // The access token outlives the deactivation by a few minutes, so it is refused here.
                    _logger.LogWarning("BusinessUser {BusinessUserId} not found or inactive", businessUserId);
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    await WriteJsonAsync(context, new { message = "User is invalid or inactive" });
                    return;
                }

                if (tenantContext is TenantContext userContext)
                {
                    userContext.UserId = businessUser.Id;
                    userContext.UserEmail = userEmailClaim?.Value ?? businessUser.Email;
                }
            }

            await _next(context);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in TenantResolutionMiddleware");
            if (!context.Response.HasStarted)
            {
                context.Response.StatusCode = StatusCodes.Status500InternalServerError;
                await WriteJsonAsync(context, new { message = "Unable to resolve tenant context" });
            }
        }
    }

    private static bool ShouldSkipTenantResolution(string? path)
    {
        if (string.IsNullOrEmpty(path))
        {
            return false;
        }

        return path.StartsWith("/health")
            || path.StartsWith("/swagger")
            || path.StartsWith("/api/health")
            || path.StartsWith("/api/auth")
            || path.StartsWith("/hangfire")
            || path.StartsWith("/api/monitoring/health");
    }

    private static async Task WriteForbiddenAsync(HttpContext context, string message)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await WriteJsonAsync(context, new { message });
    }

    private static async Task WriteJsonAsync(HttpContext context, object payload)
    {
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsync(JsonSerializer.Serialize(payload));
    }
}
