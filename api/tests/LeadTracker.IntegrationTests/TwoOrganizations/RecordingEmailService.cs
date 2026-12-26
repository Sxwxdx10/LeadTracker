using LeadTracker.Core.Services;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Stands in for the mail server: keeps every email the API sends and delivers none of them.
/// </summary>
public sealed class RecordingEmailService : IEmailService
{
    private readonly object _sync = new();
    private readonly List<object> _emails = new();

    /// <summary>
    /// Emails in sending order. Use <c>OfType&lt;UserInvitationEmail&gt;()</c> and the like to pick one kind.
    /// </summary>
    public IReadOnlyList<object> Emails
    {
        get
        {
            lock (_sync)
            {
                return _emails.ToList();
            }
        }
    }

    /// <summary>Set to true to act like a mail server that is down: nothing is sent.</summary>
    public bool IsDown { get; set; }

    public Task<bool> SendUserInvitationAsync(UserInvitationEmail invitation) => Record(invitation);

    public Task<bool> SendPasswordResetEmailAsync(PasswordResetEmail resetRequest) => Record(resetRequest);

    public Task<bool> SendEmailVerificationAsync(EmailVerificationEmail verification) => Record(verification);

    public Task<bool> SendTaskReminderEmailAsync(TaskReminderEmail reminder) => Record(reminder);

    public Task<bool> SendDailyDigestEmailAsync(DailyDigestEmail digest) => Record(digest);

    public void Clear()
    {
        IsDown = false;
        lock (_sync)
        {
            _emails.Clear();
        }
    }

    private Task<bool> Record(object email)
    {
        if (IsDown)
        {
            return Task.FromResult(false);
        }

        lock (_sync)
        {
            _emails.Add(email);
        }

        return Task.FromResult(true);
    }
}
