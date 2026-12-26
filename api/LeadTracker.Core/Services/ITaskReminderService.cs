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
    /// Send the daily digest of due tasks for each organization
    /// </summary>
    Task SendDailyDigestAsync();
    
    /// <summary>
    /// Cancel a scheduled reminder for a task
    /// </summary>
    Task CancelTaskReminderAsync(Guid taskId);
}

