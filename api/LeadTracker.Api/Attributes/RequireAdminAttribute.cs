using System.Security.Claims;
using LeadTracker.Infrastructure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.Api.Attributes;

/// <summary>
/// Authorization attribute that requires admin role
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
public class RequireAdminAttribute : Attribute, IAsyncAuthorizationFilter
{
    private const string AdminRole = "Admin";

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        if (context.ActionDescriptor.EndpointMetadata.OfType<IAllowAnonymous>().Any())
        {
            return;
        }

        var user = context.HttpContext.User;
        if (user.Identity?.IsAuthenticated != true)
        {
            context.Result = new UnauthorizedObjectResult(new { message = "Authentication required" });
            return;
        }

        if (!user.IsInRole(AdminRole) || !await IsStillAdminAsync(context.HttpContext))
        {
            context.Result = new ForbidResult();
        }
    }

    /// <summary>
    /// The access token keeps the role it was issued with, so the stored role decides. Otherwise a
    /// former administrator could use the old token to take the role back.
    /// </summary>
    private static async Task<bool> IsStillAdminAsync(HttpContext httpContext)
    {
        if (!Guid.TryParse(httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier), out var accountId))
        {
            return false;
        }

        var context = httpContext.RequestServices.GetRequiredService<LeadTrackerDbContext>();
        return await context.UserRoles
            .Where(userRole => userRole.UserId == accountId)
            .Join(context.Roles, userRole => userRole.RoleId, role => role.Id, (_, role) => role.Name)
            .AnyAsync(name => name == AdminRole, httpContext.RequestAborted);
    }
}
