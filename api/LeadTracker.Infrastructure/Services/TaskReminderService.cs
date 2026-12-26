using System.Runtime.CompilerServices;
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
        await LockTaskAsync(taskId);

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
        var now = _clock.GetUtcNow().UtcDateTime;
        var yesterday = now.AddHours(-24);
        var toNotify = FollowedTasks().Where(t => t.DueDate < now && t.Status != "Completed" && t.Status != "Cancelled"
            && (t.OverdueNotifiedAt == null || t.OverdueNotifiedAt <= yesterday || t.OverdueNotifiedAt < t.DueDate));

        await RunForEachAsync(await toNotify.Select(t => t.Id).ToListAsync(), async taskId =>
        {
            await LockTaskAsync(taskId);
            var task = await toNotify.Include(t => t.Organization).Include(t => t.Lead).FirstOrDefaultAsync(t => t.Id == taskId);
            if (task == null)
            {
                return; // Completed, moved or notified since the list was read
            }

            task.OverdueNotifiedAt = now;
            await _notificationService.CreateNotificationAsync(new CreateNotificationDto
            {
                UserId = task.AssignedUserId,
                OrganizationId = task.OrganizationId,
                Type = "TaskOverdue",
                Title = $"Tâche en retard: {task.Title}",
                Message = $"Votre tâche '{task.Title}' était due le {task.DueDate.ToText(TimeZoneOf(task))}. Veuillez la compléter dès que possible.",
                RelatedTaskId = task.Id,
                RelatedLeadId = LeadOf(task)?.Id
            });
        });
    }

    public async Task ProcessRecurringTasksAsync()
    {
        var now = _clock.GetUtcNow().UtcDateTime;
        var recurring = FollowedTasks().Where(t => t.IsRecurring && t.ParentTaskId == null // The task itself, not its instances
            && (t.RecurrenceEndDate == null || t.RecurrenceEndDate >= now));

        await RunForEachAsync(await recurring.Select(t => t.Id).ToListAsync(), async taskId =>
        {
            await LockTaskAsync(taskId);
            var task = await recurring.Include(t => t.Organization).Include(t => t.Lead).FirstOrDefaultAsync(t => t.Id == taskId);
            var instances = task == null ? [] : FindNextDueDates(task, now).Select(dueDate => CreateInstance(task, dueDate)).ToList();
            if (instances.Count == 0)
            {
                return;
            }

            _context.Tasks.AddRange(instances);
            task!.RecurrenceCreatedUntil = instances[^1].DueDate;
            await _context.SaveChangesAsync();

            // One notification for all of them: a task repeated every day starts with a whole week.
            var next = instances[0];
            await _notificationService.CreateNotificationAsync(new CreateNotificationDto
            {
                UserId = next.AssignedUserId,
                OrganizationId = next.OrganizationId,
                Type = "TaskAssigned",
                Title = $"Nouvelle tâche récurrente: {next.Title}",
                Message = $"Votre tâche récurrente '{next.Title}' a été ajoutée pour les prochains jours. Prochaine échéance le {next.DueDate.ToText(TimeZoneOf(task))}.",
                RelatedTaskId = next.Id,
                RelatedLeadId = next.LeadId
            });

            // Planned before the commit, so that no reminder can be lost, and started after it.
            foreach (var instance in instances.Where(t => t.HasReminder && t.ReminderAt.HasValue))
            {
                var soon = now.AddSeconds(10);
                _backgroundJobs?.Schedule(() => SendTaskReminderAsync(instance.Id), instance.ReminderAt > soon ? instance.ReminderAt.Value : soon);
            }
        });
    }

    public async Task SendDailyDigestAsync()
    {
        var now = _clock.GetUtcNow().UtcDateTime;
        var today = now.Date;
        var tomorrow = today.AddDays(1);
        var dueToday = FollowedTasks().Where(t => t.DueDate >= today && t.DueDate < tomorrow && t.Status != "Completed" && t.Status != "Cancelled");

        await RunForEachAsync(await dueToday.Select(t => t.AssignedUserId).Distinct().ToListAsync(), async userId =>
        {
            // Two jobs can run at the same time: only the one that marks the digest of the day creates it.
            var marked = await _context.BusinessUsers
                .IgnoreQueryFilters()
                .Where(u => u.Id == userId && (u.DigestSentAt == null || u.DigestSentAt < today))
                .ExecuteUpdateAsync(u => u.SetProperty(x => x.DigestSentAt, now));
            var tasks = await dueToday.Where(t => t.AssignedUserId == userId).OrderBy(t => t.DueDate).Select(t => new { t.Title, t.OrganizationId }).ToListAsync();
            if (marked == 0 || tasks.Count == 0)
            {
                return;
            }

            await _notificationService.CreateNotificationAsync(new CreateNotificationDto
            {
                UserId = userId,
                OrganizationId = tasks[0].OrganizationId,
                Type = "DailyDigest",
                Title = "Résumé du jour",
                Message = $"{tasks.Count} tâche(s) à faire aujourd'hui: {string.Join(", ", tasks.Select(t => t.Title))}"
            });
        });
    }

    /// <summary>
    /// The tasks of every organization that someone still follows. Nobody is signed in during a job, so nothing else keeps
    /// a task and its assignee in the same organization.
    /// </summary>
    private IQueryable<Core.Entities.Task> FollowedTasks() =>
        _context.Tasks
            .IgnoreQueryFilters()
            .Where(t => t.Organization.IsActive && t.AssignedUser.IsActive && t.AssignedUser.OrganizationId == t.OrganizationId);

    /// <summary>Makes any other job or request that changes the task wait for the end of the transaction.</summary>
    private Task LockTaskAsync(Guid taskId) =>
        _context.Database.ExecuteSqlAsync($"SELECT 1 FROM \"Tasks\" WHERE \"Id\" = {taskId} FOR UPDATE");

    /// <summary>
    /// Each item has its own transaction, and one that fails does not stop the others. The job then fails, so that Hangfire
    /// runs it again for what is missing.
    /// </summary>
    private async Task RunForEachAsync(List<Guid> ids, Func<Guid, Task> action, [CallerMemberName] string job = "")
    {
        var failures = new List<Exception>();
        foreach (var id in ids)
        {
            try
            {
                await using var transaction = await _context.Database.BeginTransactionAsync();
                await action(id);
                await transaction.CommitAsync();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "{Job} failed for {Id}", job, id);
                failures.Add(ex);
            }
            finally
            {
                _context.ChangeTracker.Clear(); // What failed must not be saved with the next one
            }
        }

        _logger.LogInformation("{Job} went through {Count} items, {Failures} failed", job, ids.Count, failures.Count);
        if (failures.Count > 0)
        {
            throw new AggregateException($"{job} failed for {failures.Count} of {ids.Count} items", failures);
        }
    }

    /// <summary>The days of the coming week that have no instance yet. Days that already passed are left out.</summary>
    private static IEnumerable<DateTime> FindNextDueDates(Core.Entities.Task task, DateTime now)
    {
        var interval = Math.Max(1, task.RecurrenceInterval ?? 1);
        var start = task.RecurrenceStart ?? task.DueDate;
        var createdUntil = task.RecurrenceCreatedUntil ?? start;
        for (var count = interval; ; count += interval)
        {
            // Always counted from the first one: the 31st stays the 31st after a shorter month.
            var dueDate = task.RecurrencePattern switch
            {
                "Weekly" => start.AddDays(7 * count),
                "Monthly" => start.AddMonths(count),
                _ => start.AddDays(count)
            };
            if (dueDate > now.AddDays(7) || dueDate > task.RecurrenceEndDate)
            {
                yield break;
            }

            if (dueDate >= now && dueDate.Date > createdUntil.Date)
            {
                yield return dueDate;
            }
        }
    }

    private static Core.Entities.Task CreateInstance(Core.Entities.Task task, DateTime dueDate) => new()
    {
        Id = Guid.NewGuid(),
        Title = task.Title,
        Description = task.Description,
        Type = task.Type,
        Status = "Pending",
        DueDate = dueDate,
        Priority = task.Priority,
        Notes = task.Notes,
        LeadId = LeadOf(task)?.Id,
        AssignedUserId = task.AssignedUserId,
        OrganizationId = task.OrganizationId,
        HasReminder = task.HasReminder,
        ReminderMinutesBefore = task.ReminderMinutesBefore,
        ReminderAt = dueDate + (task.ReminderAt - task.DueDate),
        ParentTaskId = task.Id
    };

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
}
