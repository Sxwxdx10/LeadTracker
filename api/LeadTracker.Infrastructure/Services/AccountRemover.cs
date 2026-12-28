using LeadTracker.Core.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.Infrastructure.Services;

public enum AccountRemoval
{
    Done,
    WrongPassword,

    /// <summary>Too many wrong passwords, here or at sign-in.</summary>
    LockedOut,

    /// <summary>Colleagues remain, and none of them could manage the organization.</summary>
    NeedsAnotherAdmin,

    /// <summary>The person can't name an administrator themselves, and nobody could take over their work.</summary>
    HasNoAdmin,

    /// <summary>Nobody remains: the organization would go too, which the person has to accept first.</summary>
    NeedsOrganizationConsent
}

/// <summary>
/// Deletes a person's account, or a whole organization, for good.
/// </summary>
public class AccountRemover
{
    private readonly LeadTrackerDbContext _context;
    private readonly UserManager<ApplicationUser> _users;
    private readonly SignInManager<ApplicationUser> _signIn;
    private readonly UploadStorage _storage;
    private readonly ILogger<AccountRemover> _logger;

    public AccountRemover(
        LeadTrackerDbContext context, UserManager<ApplicationUser> users, SignInManager<ApplicationUser> signIn, UploadStorage storage,
        ILogger<AccountRemover> logger)
    {
        _context = context;
        _users = users;
        _signIn = signIn;
        _storage = storage;
        _logger = logger;
    }

    /// <summary>
    /// What the person wrote stays with the organization, under the name of a deleted account. Their leads in
    /// progress, their planned activities, their unfinished tasks, their shared filters and their invitations go to an administrator.
    /// </summary>
    public async Task<AccountRemoval> RemoveUserAsync(Guid organizationId, Guid userId, string password, bool deleteOrganization)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync();
        await _context.LockOrganizationAsync(organizationId);

        var user = await FindAsync(organizationId, userId);
        var account = await FindAccountAsync(user);
        if (await CheckPasswordAsync(account, password) is { } refusal)
        {
            await transaction.CommitAsync(); // Keeps the count of wrong passwords
            return refusal;
        }

        var admin = await _context.ActiveAdmins(organizationId).FirstOrDefaultAsync(u => u.Id != userId);
        if (admin == null)
        {
            if (!await _users.IsInRoleAsync(account!, "Admin"))
            {
                return AccountRemoval.HasNoAdmin;
            }
            if (await _context.BusinessUsers.AnyAsync(u =>
                u.OrganizationId == organizationId && u.Id != userId && u.IsActive && u.IdentityUserId != null))
            {
                return AccountRemoval.NeedsAnotherAdmin;
            }
            if (!deleteOrganization)
            {
                return AccountRemoval.NeedsOrganizationConsent;
            }

            var files = await RemoveOrganizationRecordsAsync(organizationId);
            await transaction.CommitAsync();
            DeleteFiles(organizationId, files);
            return AccountRemoval.Done;
        }

        await _context.Leads.Where(lead => lead.AssignedUserId == userId && lead.Status != "Won" && lead.Status != "Lost" && lead.Status != "Cancelled")
            .ExecuteUpdateAsync(set => set.SetProperty(lead => lead.AssignedUserId, admin.Id));
        await _context.Activities.Where(activity => activity.UserId == userId && activity.Status == "Planned")
            .ExecuteUpdateAsync(set => set.SetProperty(activity => activity.UserId, admin.Id));
        await _context.Tasks
            .Where(task => task.AssignedUserId == userId && ((task.IsRecurring && task.ParentTaskId == null) || (task.Status != "Completed" && task.Status != "Cancelled")))
            .ExecuteUpdateAsync(set => set.SetProperty(task => task.AssignedUserId, admin.Id));
        await _context.Notifications.Where(notification => notification.UserId == userId).ExecuteDeleteAsync();
        await _context.AccessKeys.Where(key => key.UserId == userId).ExecuteDeleteAsync();

        var filters = _context.SavedSearchFilters.Where(filter => filter.CreatedByUserId == account.Id);
        await filters.Where(filter => !filter.IsShared).ExecuteDeleteAsync();
        await filters.ExecuteUpdateAsync(set => set.SetProperty(filter => filter.CreatedByUserId, admin.IdentityUserId!.Value));

        // The invitation this person accepted holds their name and email
        await _context.UserInvitations
            .Where(invitation => invitation.AcceptedUserId == account.Id || invitation.Email.ToUpper() == account.NormalizedEmail)
            .ExecuteDeleteAsync();
        await _context.UserInvitations.Where(invitation => invitation.InvitedByUserId == account.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(invitation => invitation.InvitedByUserId, admin.IdentityUserId!.Value));

        user!.FirstName = "Compte";
        user.LastName = "supprimé";
        user.Email = $"{user.Id:N}@deleted.invalid";
        user.PhoneNumber = null;
        user.JobTitle = null;
        user.LastLoginAt = null;
        user.LastDigestDay = null;
        user.IsActive = false;
        user.IdentityUserId = null;
        await _context.SaveChangesAsync();
        await _context.Users.Where(u => u.Id == account.Id).ExecuteDeleteAsync(); // With its roles and sessions

        await transaction.CommitAsync();
        _logger.LogInformation("User {UserId} deleted their account", userId);
        return AccountRemoval.Done;
    }

    public async Task<AccountRemoval> RemoveOrganizationAsync(Guid organizationId, Guid userId, string password)
    {
        await using var transaction = await _context.Database.BeginTransactionAsync();
        await _context.LockOrganizationAsync(organizationId);
        var user = await FindAsync(organizationId, userId);
        if (await CheckPasswordAsync(await FindAccountAsync(user), password) is { } refusal)
        {
            await transaction.CommitAsync(); // Keeps the count of wrong passwords
            return refusal;
        }

        var files = await RemoveOrganizationRecordsAsync(organizationId);
        await transaction.CommitAsync();
        DeleteFiles(organizationId, files);
        return AccountRemoval.Done;
    }

    private Task<User?> FindAsync(Guid organizationId, Guid userId) =>
        _context.BusinessUsers.FirstOrDefaultAsync(u => u.Id == userId && u.OrganizationId == organizationId && u.IsActive);

    /// <summary>None once a first request has deleted it.</summary>
    private async Task<ApplicationUser?> FindAccountAsync(User? user) =>
        user?.IdentityUserId is { } accountId ? await _users.FindByIdAsync(accountId.ToString()) : null;

    /// <summary>
    /// Counts the wrong passwords like the sign-in does, so that this is no way around its limit.
    /// </summary>
    private async Task<AccountRemoval?> CheckPasswordAsync(ApplicationUser? account, string password)
    {
        if (account == null)
        {
            return AccountRemoval.WrongPassword;
        }
        var check = await _signIn.CheckPasswordSignInAsync(account, password, lockoutOnFailure: true);
        return check.Succeeded ? null : check.IsLockedOut ? AccountRemoval.LockedOut : AccountRemoval.WrongPassword;
    }

    /// <summary>
    /// Deletes every record, in an order the database accepts, and returns the files that went with them.
    /// </summary>
    private async Task<List<string>> RemoveOrganizationRecordsAsync(Guid organizationId)
    {
        var files = await _context.Attachments.Where(a => a.OrganizationId == organizationId).Select(a => a.FilePath).ToListAsync();
        var logo = await _context.Organizations.Where(o => o.Id == organizationId).Select(o => o.LogoPath).FirstOrDefaultAsync();
        if (!string.IsNullOrEmpty(logo))
        {
            files.Add(logo);
        }

        await _context.Attachments.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.Comments.Where(e => e.OrganizationId == organizationId)
            .ExecuteUpdateAsync(set => set.SetProperty(comment => comment.ParentCommentId, (Guid?)null));
        await _context.Comments.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.Activities.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.Notifications.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.Tasks.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.Leads.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.Stages.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.ImportHistories.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.SavedSearchFilters.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.UserInvitations.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.AccessKeys.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.Users.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync(); // With their sessions
        await _context.BusinessUsers.Where(e => e.OrganizationId == organizationId).ExecuteDeleteAsync();
        await _context.Organizations.Where(e => e.Id == organizationId).ExecuteDeleteAsync();
        return files;
    }

    /// <summary>
    /// After the database, so that no file is lost when it refuses.
    /// </summary>
    private void DeleteFiles(Guid organizationId, List<string> files)
    {
        files.ForEach(_storage.Delete);
        _logger.LogInformation("Organization {OrganizationId} deleted", organizationId);
    }
}
