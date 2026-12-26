using LeadTracker.Core.Models;

namespace LeadTracker.Core.Services;

/// <summary>
/// Service for sending emails
/// </summary>
public interface IEmailService
{
    /// <summary>
    /// Send user invitation email
    /// </summary>
    /// <param name="invitation">Invitation details</param>
    /// <returns>True if email was sent successfully</returns>
    Task<bool> SendUserInvitationAsync(UserInvitationEmail invitation);

    /// <summary>
    /// Send password reset email
    /// </summary>
    /// <param name="resetRequest">Password reset details</param>
    /// <returns>True if email was sent successfully</returns>
    Task<bool> SendPasswordResetEmailAsync(PasswordResetEmail resetRequest);

    /// <summary>
    /// Send email verification email
    /// </summary>
    /// <param name="verification">Email verification details</param>
    /// <returns>True if email was sent successfully</returns>
    Task<bool> SendEmailVerificationAsync(EmailVerificationEmail verification);
    
    /// <summary>
    /// Send task reminder email
    /// </summary>
    /// <param name="reminder">Task reminder details</param>
    /// <returns>True if email was sent successfully</returns>
    Task<bool> SendTaskReminderEmailAsync(TaskReminderEmail reminder);

    /// <summary>
    /// Send the digest of the day
    /// </summary>
    /// <param name="digest">The tasks of the day</param>
    /// <returns>True if email was sent successfully</returns>
    Task<bool> SendDailyDigestEmailAsync(DailyDigestEmail digest);
}

/// <summary>
/// User invitation email model
/// </summary>
public class UserInvitationEmail
{
    public string ToEmail { get; set; } = string.Empty;
    public string ToName { get; set; } = string.Empty;
    public string InviterName { get; set; } = string.Empty;
    public string OrganizationName { get; set; } = string.Empty;
    public string InvitationToken { get; set; } = string.Empty;
    public string InvitationUrl { get; set; } = string.Empty;
    public string Role { get; set; } = string.Empty;
}

/// <summary>
/// Password reset email model
/// </summary>
public class PasswordResetEmail
{
    public string ToEmail { get; set; } = string.Empty;
    public string ToName { get; set; } = string.Empty;
    public string ResetToken { get; set; } = string.Empty;
    public string ResetUrl { get; set; } = string.Empty;
}

/// <summary>
/// Email verification email model
/// </summary>
public class EmailVerificationEmail
{
    public string ToEmail { get; set; } = string.Empty;
    public string ToName { get; set; } = string.Empty;
    public string VerificationToken { get; set; } = string.Empty;
    public string VerificationUrl { get; set; } = string.Empty;
}

/// <summary>
/// Task reminder email model
/// </summary>
public class TaskReminderEmail
{
    public string ToEmail { get; set; } = string.Empty;
    public string ToName { get; set; } = string.Empty;
    public string TaskTitle { get; set; } = string.Empty;
    public string TaskDescription { get; set; } = string.Empty;
    public DateTime TaskDueDate { get; set; }
    public string TaskPriority { get; set; } = string.Empty;
    public string TaskType { get; set; } = string.Empty;
    public string? LeadTitle { get; set; }
    public string OrganizationName { get; set; } = string.Empty;
    public string TaskUrl { get; set; } = string.Empty;
}

/// <summary>
/// Daily digest email model. Its dates are in the organization's time zone.
/// </summary>
public class DailyDigestEmail
{
    public string ToEmail { get; set; } = string.Empty;
    public string ToName { get; set; } = string.Empty;
    public string OrganizationName { get; set; } = string.Empty;
    public DateTime Day { get; set; }
    public List<DailyDigestTask> Tasks { get; set; } = new();
    public string TasksUrl { get; set; } = string.Empty;
}

/// <summary>
/// A task of the daily digest
/// </summary>
public class DailyDigestTask
{
    public string Title { get; set; } = string.Empty;
    public DateTime DueDate { get; set; }
    public string Priority { get; set; } = string.Empty;
    public string? LeadTitle { get; set; }
}
