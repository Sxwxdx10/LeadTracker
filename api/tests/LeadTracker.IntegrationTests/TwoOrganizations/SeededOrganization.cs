using LeadTracker.Core.Entities;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// A signed-in person: their account, their business user and an access token issued by the
/// API's own token service. The account has no password, so it cannot use the login endpoint.
/// </summary>
public sealed record SeededUser(ApplicationUser Account, User BusinessUser, string AccessToken);

/// <summary>
/// An organization with an administrator, an ordinary user and one of every other record.
/// </summary>
public sealed record SeededOrganization
{
    public required Organization Organization { get; init; }
    public required SeededUser Admin { get; init; }
    public required SeededUser Member { get; init; }
    public required Stage Stage { get; init; }
    public required Lead Lead { get; init; }
    public required Core.Entities.Task Task { get; init; }
    public required Activity Activity { get; init; }
    public required Comment Comment { get; init; }

    /// <summary>The database record only: no file is written to the upload folder.</summary>
    public required Attachment Attachment { get; init; }

    public required Notification Notification { get; init; }
    public required ImportHistory ImportHistory { get; init; }
    public required SavedSearchFilter SavedSearchFilter { get; init; }
    public required UserInvitation Invitation { get; init; }
    public required RefreshToken RefreshToken { get; init; }
    public required AccessKey AccessKey { get; init; }

    public Guid Id => Organization.Id;

    public IEnumerable<Guid> AllIds() => new[]
    {
        Id, Admin.Account.Id, Admin.BusinessUser.Id, Member.Account.Id, Member.BusinessUser.Id,
        Stage.Id, Lead.Id, Task.Id, Activity.Id, Comment.Id, Attachment.Id, Notification.Id,
        ImportHistory.Id, SavedSearchFilter.Id, Invitation.Id, RefreshToken.Id, AccessKey.Id
    };
}
