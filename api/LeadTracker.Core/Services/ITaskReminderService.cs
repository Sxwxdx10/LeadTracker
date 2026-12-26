namespace LeadTracker.Core.Services;

/// <summary>
/// Service for managing task reminders and recurring tasks
/// </summary>
public interface ITaskReminderService
{
    /// <summary>
    /// Schedule a reminder for a task using Hangfire
    /// </summary>
    Task ScheduleTaskReminderAsync(Guid taskId);
    
    /// <summary>
    /// Send a task reminder (in-app notification, then its email in another job)
    /// </summary>
    Task SendTaskReminderAsync(Guid taskId);

    /// <summary>
    /// Send the email of the reminder due at this time. Fails if it can't be sent, so that the job is tried again.
    /// </summary>
    Task SendTaskReminderEmailAsync(Guid taskId, DateTime? reminderAt);
    
    /// <summary>
    /// Check for overdue tasks and send notifications
    /// This is called by a recurring Hangfire job
    /// </summary>
    Task CheckOverdueTasksAsync();
    
    /// <summary>
    /// Process recurring tasks and create new instances
    /// This is called by a recurring Hangfire job (daily)
    /// </summary>
    Task ProcessRecurringTasksAsync();

    /// <summary>
    /// Send the digest of the day to everyone whose organization has reached 7:00 (in-app notification, then its email in
    /// another job)
    /// This is called by a recurring Hangfire job
    /// </summary>
    Task SendDailyDigestAsync();

    /// <summary>
    /// Send the email of the digest of this day. Fails if it can't be sent, so that the job is tried again.
    /// </summary>
    Task SendDailyDigestEmailAsync(Guid userId, DateTime day);
    
    /// <summary>
    /// Cancel a scheduled reminder for a task
    /// </summary>
    Task CancelTaskReminderAsync(Guid taskId);
}

