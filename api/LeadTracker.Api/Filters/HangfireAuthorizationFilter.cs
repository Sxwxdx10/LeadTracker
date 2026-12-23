using Hangfire.Dashboard;

namespace LeadTracker.Api.Filters;

public class HangfireAuthorizationFilter : IDashboardAuthorizationFilter
{
    public bool Authorize(DashboardContext context)
    {
        var httpContext = context.GetHttpContext();
        var user = httpContext.User;

        return user?.Identity?.IsAuthenticated == true && user.IsInRole("Admin");
    }
}
