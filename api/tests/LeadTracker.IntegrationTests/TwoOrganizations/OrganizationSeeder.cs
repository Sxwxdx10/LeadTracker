using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Creates a complete <see cref="SeededOrganization"/>. When a new kind of record is added to the
/// product, add it here: <c>TwoOrganizationsSetupTests</c> fails until every kind is covered.
/// </summary>
internal static class OrganizationSeeder
{
    public static async Task CreateRolesAsync(IServiceProvider services)
    {
        using var scope = services.CreateScope();
        var roles = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole<Guid>>>();
        foreach (var role in new[] { "Admin", "User" })
        {
            EnsureSucceeded(await roles.CreateAsync(new IdentityRole<Guid>(role)));
        }
    }

    public static async Task<SeededOrganization> CreateAsync(IServiceProvider services, string name)
    {
        using var scope = services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LeadTrackerDbContext>();
        var now = DateTime.UtcNow;
        // Digits only: with letters, the seeded emails sometimes contain a word that a test searches for, such as "ada".
        var suffix = Random.Shared.NextInt64().ToString("D19");

        var organization = new Organization { Name = $"{name} {suffix}", Domain = $"{name.ToLowerInvariant()}-{suffix}" };
        context.Organizations.Add(organization);
        await context.SaveChangesAsync();

        // Work inside the organization, as a signed-in request does.
        var tenant = (TenantContext)scope.ServiceProvider.GetRequiredService<ITenantContext>();
        tenant.OrganizationId = organization.Id;
        tenant.OrganizationName = organization.Name;

        var admin = await CreateUserAsync(scope.ServiceProvider, organization, "Admin");
        var member = await CreateUserAsync(scope.ServiceProvider, organization, "User");

        var stage = new Stage { OrganizationId = organization.Id, Name = $"{name} stage", Order = 1 };
        var lead = new Lead
        {
            OrganizationId = organization.Id,
            Title = $"{name} lead",
            FirstName = name,
            LastName = "Lead",
            Email = $"lead@{organization.Domain}.test",
            Company = $"{name} company",
            Source = $"{name} source",
            EstimatedValue = 1000,
            StageId = stage.Id,
            AssignedUserId = member.BusinessUser.Id
        };
        var task = new Core.Entities.Task
        {
            OrganizationId = organization.Id,
            Title = $"{name} task",
            DueDate = now.AddDays(1),
            HasReminder = false,
            LeadId = lead.Id,
            AssignedUserId = member.BusinessUser.Id
        };
        var activity = new Activity
        {
            OrganizationId = organization.Id,
            Title = $"{name} activity",
            LeadId = lead.Id,
            UserId = member.BusinessUser.Id
        };
        var comment = new Comment
        {
            OrganizationId = organization.Id,
            Content = $"{name} comment",
            LeadId = lead.Id,
            TaskId = task.Id,
            ActivityId = activity.Id,
            UserId = member.BusinessUser.Id
        };
        var attachment = new Attachment
        {
            OrganizationId = organization.Id,
            FileName = $"{suffix}.txt",
            OriginalFileName = $"{name} attachment.txt",
            ContentType = "text/plain",
            FileSize = 1,
            FilePath = $"{organization.Id}/{suffix}.txt",
            LeadId = lead.Id,
            TaskId = task.Id,
            ActivityId = activity.Id,
            CommentId = comment.Id,
            UploadedByUserId = member.BusinessUser.Id
        };
        var notification = new Notification
        {
            OrganizationId = organization.Id,
            Type = "TaskAssigned",
            Title = $"{name} notification",
            Message = $"{name} notification message",
            RelatedTaskId = task.Id,
            RelatedLeadId = lead.Id,
            UserId = member.BusinessUser.Id
        };
        var importHistory = new ImportHistory
        {
            OrganizationId = organization.Id,
            FileName = $"{name} import.csv",
            Source = ImportSource.CSV,
            Status = ImportStatus.Completed,
            TotalRows = 1,
            SuccessCount = 1,
            ImportedAt = now,
            CompletedAt = now,
            ImportedByUserId = admin.BusinessUser.Id
        };
        var savedSearchFilter = new SavedSearchFilter
        {
            OrganizationId = organization.Id,
            Name = $"{name} filter",
            SearchCriteriaJson = "{}",
            IsShared = true,
            LastUsedAt = now,
            CreatedByUserId = member.Account.Id
        };
        var invitation = new UserInvitation
        {
            OrganizationId = organization.Id,
            Email = $"invited@{organization.Domain}.test",
            FirstName = "Invited",
            LastName = name,
            InvitationToken = $"invitation-{suffix}",
            ExpiresAt = now.AddDays(7),
            InvitedByUserId = admin.Account.Id
        };
        var refreshToken = new RefreshToken
        {
            UserId = member.Account.Id,
            TokenHash = $"refresh-{suffix}",
            ExpiresAt = now.AddDays(7)
        };

        var accessKey = new AccessKey
        {
            OrganizationId = organization.Id,
            UserId = member.BusinessUser.Id,
            Name = $"{name} assistant",
            KeyHash = $"key-{suffix}",
            Hint = "1234"
        };

        context.AddRange(stage, lead, task, activity, comment, attachment, notification,
            importHistory, savedSearchFilter, invitation, refreshToken, accessKey);
        await context.SaveChangesAsync();

        return new SeededOrganization
        {
            Organization = organization,
            Admin = admin,
            Member = member,
            Stage = stage,
            Lead = lead,
            Task = task,
            Activity = activity,
            Comment = comment,
            Attachment = attachment,
            Notification = notification,
            ImportHistory = importHistory,
            SavedSearchFilter = savedSearchFilter,
            Invitation = invitation,
            RefreshToken = refreshToken,
            AccessKey = accessKey
        };
    }

    private static async Task<SeededUser> CreateUserAsync(IServiceProvider services, Organization organization, string role)
    {
        var context = services.GetRequiredService<LeadTrackerDbContext>();
        var users = services.GetRequiredService<UserManager<ApplicationUser>>();
        var email = $"{role.ToLowerInvariant()}@{organization.Domain}.test";

        // The two rows point at each other, so they are linked in the same order as at registration.
        var account = new ApplicationUser
        {
            UserName = email,
            Email = email,
            FirstName = role,
            LastName = organization.Name,
            OrganizationId = organization.Id
        };
        EnsureSucceeded(await users.CreateAsync(account));
        EnsureSucceeded(await users.AddToRoleAsync(account, role));

        var businessUser = new User
        {
            OrganizationId = organization.Id,
            FirstName = account.FirstName,
            LastName = account.LastName,
            Email = email,
            IdentityUserId = account.Id
        };
        context.BusinessUsers.Add(businessUser);
        await context.SaveChangesAsync();

        account.DomainUserId = businessUser.Id;
        EnsureSucceeded(await users.UpdateAsync(account));

        var accessToken = services.GetRequiredService<IJwtService>().GenerateAccessToken(account, new[] { role });
        return new SeededUser(account, businessUser, accessToken);
    }

    private static void EnsureSucceeded(IdentityResult result)
    {
        if (!result.Succeeded)
        {
            throw new InvalidOperationException(string.Join("; ", result.Errors.Select(error => error.Description)));
        }
    }
}
