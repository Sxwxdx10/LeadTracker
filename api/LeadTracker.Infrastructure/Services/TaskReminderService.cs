using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Services;
using Hangfire;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Service implementation for task reminders and recurring tasks using Hangfire
/// </summary>
public class TaskReminderService : ITaskReminderService
{
    private readonly LeadTrackerDbContext _context;
    private readonly IEmailService _emailService;
    private readonly INotificationService _notificationService;
    private readonly ILogger<TaskReminderService> _logger;
    private readonly IConfiguration _configuration;
    private readonly TimeProvider _clock;
    private readonly IBackgroundJobClient? _backgroundJobs;

    public TaskReminderService(
        LeadTrackerDbContext context,
        IEmailService emailService,
        INotificationService notificationService,
        ILogger<TaskReminderService> logger,
        IConfiguration configuration,
        TimeProvider clock,
        IBackgroundJobClient? backgroundJobs = null) // Not registered when Hangfire is disabled
    {
        _context = context;
        _emailService = emailService;
        _notificationService = notificationService;
        _logger = logger;
        _configuration = configuration;
        _clock = clock;
        _backgroundJobs = backgroundJobs;
    }

    public async Task ScheduleTaskReminderAsync(Guid taskId)
    {
        var task = await _context.Tasks
            .Include(t => t.AssignedUser)
            .FirstOrDefaultAsync(t => t.Id == taskId);

        if (task == null)
        {
            _logger.LogWarning("Task {TaskId} not found for reminder scheduling", taskId);
            return;
        }

        if (!task.HasReminder)
        {
            _logger.LogInformation("Task {TaskId} does not have reminder enabled", taskId);
            return;
        }

        // Calculate reminder time if not explicitly set
        if (!task.ReminderAt.HasValue && task.ReminderMinutesBefore.HasValue)
        {
            task.ReminderAt = task.DueDate.AddMinutes(-task.ReminderMinutesBefore.Value);
            await _context.SaveChangesAsync();
        }

        if (_backgroundJobs == null)
        {
            _logger.LogWarning("Hangfire is disabled, no reminder will be sent for task {TaskId}", taskId);
            return;
        }

        var now = _clock.GetUtcNow().UtcDateTime;
        if (task.ReminderAt.HasValue && task.ReminderAt.Value > now && !task.ReminderSent)
        {
            // Schedule the reminder using Hangfire
            var jobId = _backgroundJobs.Schedule(
                () => SendTaskReminderAsync(taskId),
                task.ReminderAt.Value
            );

            _logger.LogInformation("Scheduled reminder for task {TaskId} at {ReminderAt} (Job: {JobId})", 
                taskId, task.ReminderAt.Value, jobId);
        }
        else if (task.ReminderAt.HasValue && task.ReminderAt.Value <= now && !task.ReminderSent)
        {
            // Reminder time has passed, send immediately
            _backgroundJobs.Enqueue(() => SendTaskReminderAsync(taskId));
            _logger.LogInformation("Enqueued immediate reminder for task {TaskId}", taskId);
        }
    }

    public async Task SendTaskReminderAsync(Guid taskId)
    {
        // The task can change, or another job can send its reminder, at the same time: each one waits for the other.
        await using var transaction = await _context.Database.BeginTransactionAsync();
        await _context.Database.ExecuteSqlAsync($"SELECT 1 FROM \"Tasks\" WHERE \"Id\" = {taskId} FOR UPDATE");

        var task = await FindTaskToRemindAsync(taskId);
        if (task == null || task.ReminderSent)
        {
            return;
        }

        // The task was moved after this job was planned: the job planned for the new time will send the reminder.
        // Hangfire counts in seconds, so it can start a job a little early.
        if (task.ReminderAt > _clock.GetUtcNow().UtcDateTime.AddMinutes(1))
        {
            _logger.LogInformation("The reminder of task {TaskId} was moved to {ReminderAt}", taskId, task.ReminderAt);
            return;
        }

        await _context.Tasks
            .IgnoreQueryFilters()
            .Where(t => t.Id == taskId)
            .ExecuteUpdateAsync(t => t.SetProperty(x => x.ReminderSent, true).SetProperty(x => x.UpdatedAt, DateTime.UtcNow));
        await _notificationService.CreateNotificationAsync(new CreateNotificationDto
        {
            UserId = task.AssignedUserId,
            OrganizationId = task.OrganizationId,
            Type = "TaskReminder",
            Title = $"Rappel: {task.Title}",
            Message = $"Votre tâche '{task.Title}' est due le {task.DueDate.ToText(TimeZoneOf(task))}",
            RelatedTaskId = task.Id,
            RelatedLeadId = LeadOf(task)?.Id
        });

        // In its own job, so that a failed email is sent again without a second notification. It is planned before the
        // commit, so that it can't be lost, and starts after it.
        _backgroundJobs?.Schedule(() => SendTaskReminderEmailAsync(taskId, task.ReminderAt), _clock.GetUtcNow().AddSeconds(10));
        await transaction.CommitAsync();
    }

    public async Task SendTaskReminderEmailAsync(Guid taskId, DateTime? reminderAt)
    {
        var task = await FindTaskToRemindAsync(taskId);
        if (task == null || !task.ReminderSent || task.ReminderAt != reminderAt)
        {
            _logger.LogInformation("The reminder of task {TaskId} changed, its email is not sent", taskId);
            return;
        }

        var baseUrl = (_configuration["Frontend:BaseUrl"] ?? "http://localhost:3000").TrimEnd('/');
        var lead = LeadOf(task);
        var sent = await _emailService.SendTaskReminderEmailAsync(new TaskReminderEmail
        {
            ToEmail = task.AssignedUser.Email,
            ToName = task.AssignedUser.FullName,
            TaskTitle = task.Title,
            TaskDescription = task.Description ?? "",
            TaskDueDate = TimeZoneInfo.ConvertTimeFromUtc(task.DueDate, TimeZoneOf(task)),
            TaskPriority = task.Priority,
            TaskType = task.Type,
            LeadTitle = lead?.Title,
            OrganizationName = task.Organization.Name,
            TaskUrl = lead != null ? $"{baseUrl}/leads/{lead.Id}" : $"{baseUrl}/tasks"
        });
        if (!sent)
        {
            throw new InvalidOperationException($"The reminder email of task {taskId} was not sent"); // Hangfire tries again
        }
    }

    /// <summary>
    /// The task, unless its assignee should no longer hear about it. Nobody is signed in during a job, so nothing else
    /// keeps the task's links inside its organization.
    /// </summary>
    private async Task<Core.Entities.Task?> FindTaskToRemindAsync(Guid taskId)
    {
        var task = await _context.Tasks
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Include(t => t.AssignedUser)
            .Include(t => t.Lead)
            .Include(t => t.Organization)
            .FirstOrDefaultAsync(t => t.Id == taskId);

        var reason = task switch
        {
            null => "it was deleted",
            { HasReminder: false } => "it was turned off",
            { Status: "Completed" or "Cancelled" } => "it is completed or cancelled",
            { AssignedUser.IsActive: false } or { Organization.IsActive: false } => "its assignee or organization is deactivated",
            _ when task.AssignedUser.OrganizationId != task.OrganizationId => "its assignee is in another organization",
            _ => null
        };
        if (reason != null)
        {
            _logger.LogInformation("No reminder for task {TaskId}: {Reason}", taskId, reason);
            return null;
        }

        return task;
    }

    private static Core.Entities.Lead? LeadOf(Core.Entities.Task task) =>
        task.Lead?.OrganizationId == task.OrganizationId ? task.Lead : null;

    private static TimeZoneInfo TimeZoneOf(Core.Entities.Task task) =>
        DateTimeExtensions.FindTimeZone(task.Organization.TimeZone) ?? TimeZoneInfo.Utc;

    public async Task CheckOverdueTasksAsync()
    {
        _logger.LogInformation("Starting overdue tasks check");

        var now = DateTime.UtcNow;
        
        // Find tasks that are overdue and not completed/cancelled
        var overdueTasks = await _context.Tasks
            .IgnoreQueryFilters()
            .Include(t => t.AssignedUser)
            .Include(t => t.Lead)
            .Where(t => t.DueDate < now 
                && t.Status != "Completed" 
                && t.Status != "Cancelled")
            .ToListAsync();

        _logger.LogInformation("Found {Count} overdue tasks", overdueTasks.Count);

        foreach (var task in overdueTasks)
        {
            try
            {
                // Check if we've already sent an overdue notification recently (within last 24 hours)
                var recentNotification = await _context.Notifications
                    .IgnoreQueryFilters()
                    .Where(n => n.RelatedTaskId == task.Id && n.OrganizationId == task.OrganizationId 
                        && n.Type == "TaskOverdue"
                        && n.CreatedAt > now.AddHours(-24))
                    .FirstOrDefaultAsync();

                if (recentNotification == null)
                {
                    // Send overdue notification
                    var notificationDto = new CreateNotificationDto
                    {
                        UserId = task.AssignedUserId,
                        Type = "TaskOverdue",
                        Title = $"Tâche en retard: {task.Title}",
                        Message = $"Votre tâche '{task.Title}' était due le {task.DueDate:dd/MM/yyyy à HH:mm}. Veuillez la compléter dès que possible.",
                        RelatedTaskId = task.Id,
                        RelatedLeadId = task.LeadId
                    };

                    _context.Notifications.Add(new LeadTracker.Core.Entities.Notification
                    {
                        Id = Guid.NewGuid(),
                        UserId = task.AssignedUserId,
                        Type = "TaskOverdue",
                        Title = notificationDto.Title,
                        Message = notificationDto.Message,
                        RelatedTaskId = task.Id,
                        RelatedLeadId = task.LeadId,
                        OrganizationId = task.OrganizationId,
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow
                    });
                    await _context.SaveChangesAsync();
                    _logger.LogInformation("Created overdue notification for task {TaskId}", task.Id);
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to process overdue task {TaskId}", task.Id);
            }
        }

        _logger.LogInformation("Completed overdue tasks check");
    }

    public async Task ProcessRecurringTasksAsync()
    {
        _logger.LogInformation("Starting recurring tasks processing");

        var now = DateTime.UtcNow;
        
        // Find recurring tasks that need new instances
        var recurringTasks = await _context.Tasks
            .IgnoreQueryFilters()
            .Where(t => t.IsRecurring 
                && !t.ParentTaskId.HasValue  // Only parent tasks, not instances
                && (t.RecurrenceEndDate == null || t.RecurrenceEndDate > now))
            .ToListAsync();

        _logger.LogInformation("Found {Count} recurring tasks to process", recurringTasks.Count);

        foreach (var task in recurringTasks)
        {
            try
            {
                // Check if we need to create a new instance
                var lastInstance = await _context.Tasks
                    .IgnoreQueryFilters()
                    .Where(t => t.ParentTaskId == task.Id && t.OrganizationId == task.OrganizationId)
                    .OrderByDescending(t => t.DueDate)
                    .FirstOrDefaultAsync();

                DateTime nextDueDate;
                if (lastInstance != null)
                {
                    nextDueDate = CalculateNextDueDate(lastInstance.DueDate, task.RecurrencePattern, task.RecurrenceInterval ?? 1);
                }
                else
                {
                    nextDueDate = CalculateNextDueDate(task.DueDate, task.RecurrencePattern, task.RecurrenceInterval ?? 1);
                }

                // Only create instance if next due date is within the next week and not past end date
                if (nextDueDate <= now.AddDays(7) && (task.RecurrenceEndDate == null || nextDueDate <= task.RecurrenceEndDate))
                {
                    // Check if instance already exists
                    var existingInstance = await _context.Tasks
                        .IgnoreQueryFilters()
                        .FirstOrDefaultAsync(t => t.ParentTaskId == task.Id && t.OrganizationId == task.OrganizationId && t.DueDate.Date == nextDueDate.Date);

                    if (existingInstance == null)
                    {
                        // Create new instance
                        var newInstance = new Core.Entities.Task
                        {
                            Id = Guid.NewGuid(),
                            Title = task.Title,
                            Description = task.Description,
                            Type = task.Type,
                            Status = "Pending",
                            DueDate = nextDueDate,
                            Priority = task.Priority,
                            Notes = task.Notes,
                            LeadId = task.LeadId,
                            AssignedUserId = task.AssignedUserId,
                            OrganizationId = task.OrganizationId,
                            HasReminder = task.HasReminder,
                            ReminderMinutesBefore = task.ReminderMinutesBefore,
                            ParentTaskId = task.Id,
                            CreatedAt = DateTime.UtcNow,
                            UpdatedAt = DateTime.UtcNow
                        };

                        // Calculate reminder time for new instance
                        if (newInstance.HasReminder && newInstance.ReminderMinutesBefore.HasValue)
                        {
                            newInstance.ReminderAt = newInstance.DueDate.AddMinutes(-newInstance.ReminderMinutesBefore.Value);
                        }

                        _context.Tasks.Add(newInstance);
                        await _context.SaveChangesAsync();

                        // Schedule reminder for new instance
                        await ScheduleTaskReminderAsync(newInstance.Id);

                        // Create notification for assigned user
                        var notificationDto = new CreateNotificationDto
                        {
                            UserId = newInstance.AssignedUserId,
                            Type = "TaskAssigned",
                            Title = $"Nouvelle tâche récurrente: {newInstance.Title}",
                            Message = $"Une nouvelle instance de votre tâche récurrente '{newInstance.Title}' a été créée. Due le {newInstance.DueDate:dd/MM/yyyy à HH:mm}.",
                            RelatedTaskId = newInstance.Id,
                            RelatedLeadId = newInstance.LeadId
                        };

                        await _notificationService.CreateNotificationAsync(notificationDto);

                        _logger.LogInformation("Created recurring task instance {InstanceId} from parent {ParentId} with due date {DueDate}", 
                            newInstance.Id, task.Id, nextDueDate);
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to process recurring task {TaskId}", task.Id);
            }
        }

        _logger.LogInformation("Completed recurring tasks processing");
    }

    public async Task SendDailyDigestAsync()
    {
        var today = DateTime.UtcNow.Date;
        var tomorrow = today.AddDays(1);
        var dueTasks = await _context.Tasks
            .IgnoreQueryFilters()
            .Include(t => t.AssignedUser)
            .Where(t => t.DueDate >= today && t.DueDate < tomorrow
                && t.Status != "Completed"
                && t.Status != "Cancelled"
                && t.AssignedUserId != Guid.Empty)
            .ToListAsync();

        foreach (var group in dueTasks.GroupBy(t => new { t.OrganizationId, t.AssignedUserId }))
        {
            var user = group.First().AssignedUser;
            if (user == null || string.IsNullOrWhiteSpace(user.Email))
            {
                continue;
            }

            var titles = string.Join(", ", group.Select(t => t.Title));
            _context.Notifications.Add(new LeadTracker.Core.Entities.Notification
            {
                Id = Guid.NewGuid(),
                UserId = group.Key.AssignedUserId,
                Type = "DailyDigest",
                Title = "Résumé du jour",
                Message = $"{group.Count()} tâche(s) à faire aujourd'hui: {titles}",
                OrganizationId = group.Key.OrganizationId,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            });
        }

        await _context.SaveChangesAsync();
        _logger.LogInformation("Daily digest created for {Count} due tasks", dueTasks.Count);
    }

    public async Task CancelTaskReminderAsync(Guid taskId)
    {
        _logger.LogInformation("Cancelling reminder for task {TaskId}", taskId);
        
        // The planned job stays, and sends nothing once the reminder is marked as sent.
        var task = await _context.Tasks.FirstOrDefaultAsync(t => t.Id == taskId);
        if (task != null)
        {
            task.HasReminder = false;
            task.ReminderSent = true;
            await _context.SaveChangesAsync();
        }
    }

    private DateTime CalculateNextDueDate(DateTime currentDueDate, string? pattern, int interval)
    {
        return pattern switch
        {
            "Daily" => currentDueDate.AddDays(interval),
            "Weekly" => currentDueDate.AddDays(7 * interval),
            "Monthly" => currentDueDate.AddMonths(interval),
            _ => currentDueDate.AddDays(interval) // Default to daily
        };
    }
}

