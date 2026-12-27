using LeadTracker.Core.Entities;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// An organization always keeps someone who can manage it.
/// </summary>
public static class OrganizationAdmins
{
    /// <summary>
    /// Two administrators who go at once would each count on the other: whoever removes one waits for this lock, inside
    /// a transaction. A record can't be added to the organization meanwhile either.
    /// </summary>
    public static Task LockOrganizationAsync(this LeadTrackerDbContext context, Guid organizationId) =>
        context.Database.ExecuteSqlAsync($"SELECT 1 FROM \"Organizations\" WHERE \"Id\" = {organizationId} FOR UPDATE");

    /// <summary>The oldest account first.</summary>
    public static IQueryable<User> ActiveAdmins(this LeadTrackerDbContext context, Guid organizationId) =>
        from user in context.BusinessUsers
        join userRole in context.UserRoles on user.IdentityUserId equals userRole.UserId
        join role in context.Roles on userRole.RoleId equals role.Id
        where user.OrganizationId == organizationId && user.IsActive && role.Name == "Admin"
        orderby user.CreatedAt, user.Id
        select user;

    public static async Task<bool> IsLastAdminAsync(this LeadTrackerDbContext context, Guid organizationId, Guid userId)
    {
        var admins = await context.ActiveAdmins(organizationId).Select(admin => admin.Id).ToListAsync();
        return admins.Count == 1 && admins[0] == userId;
    }
}
