using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Service implementation for task management
/// </summary>
public class TaskService : ITaskService
{
    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly ILogger<TaskService> _logger;
    private readonly RecordRemover _remover;
    private readonly ITaskReminderService _taskReminderService;
    private readonly INotificationService _notificationService;
    private readonly TimeProvider _clock;

    public TaskService(
        LeadTrackerDbContext context,
        ITenantContext tenantContext,
        ILogger<TaskService> logger,
        ITaskReminderService taskReminderService,
        INotificationService notificationService,
        RecordRemover remover,
        TimeProvider clock)
    {
        _clock = clock;
        _remover = remover;
        _context = context;
        _tenantContext = tenantContext;
        _logger = logger;
        _taskReminderService = taskReminderService;
        _notificationService = notificationService;
    }

    public async Task<TaskListResponseDto> GetTasksAsync(TaskQueryDto query)
    {
        _logger.LogInformation("GetTasksAsync called with query parameters");

        var tasksQuery = _context.GetTasksForCurrentTenant()
            .Include(t => t.Lead)
            .Include(t => t.AssignedUser)
            .AsQueryable();

        // Apply search filter
        if (!string.IsNullOrEmpty(query.SearchTerm))
        {
            var searchTerm = query.SearchTerm.ToLower();
            tasksQuery = tasksQuery.Where(t =>
                t.Title.ToLower().Contains(searchTerm) ||
                (t.Description != null && t.Description.ToLower().Contains(searchTerm)) ||
                (t.Notes != null && t.Notes.ToLower().Contains(searchTerm)));
        }

        // Apply filters
        if (query.LeadId.HasValue)
        {
            tasksQuery = tasksQuery.Where(t => t.LeadId == query.LeadId.Value);
        }

        if (query.AssignedUserId.HasValue)
        {
            tasksQuery = tasksQuery.Where(t => t.AssignedUserId == query.AssignedUserId.Value);
        }

        if (!string.IsNullOrEmpty(query.Type))
        {
            tasksQuery = tasksQuery.Where(t => t.Type == query.Type);
        }

        if (!string.IsNullOrEmpty(query.Status))
        {
            tasksQuery = tasksQuery.Where(t => t.Status == query.Status);
        }

        if (!string.IsNullOrEmpty(query.Priority))
        {
            tasksQuery = tasksQuery.Where(t => t.Priority == query.Priority);
        }

        if (query.DueFrom.HasValue)
        {
            var dueFrom = query.DueFrom.Value.AsUtc();
            tasksQuery = tasksQuery.Where(t => t.DueDate >= dueFrom);
        }

        if (query.DueTo.HasValue)
        {
            var dueTo = query.DueTo.Value.AsUtc();
            tasksQuery = tasksQuery.Where(t => t.DueDate <= dueTo);
        }

        // Apply sorting
        tasksQuery = query.SortBy?.ToLower() switch
        {
            "title" => query.SortDirection == "asc" ? tasksQuery.OrderBy(t => t.Title) : tasksQuery.OrderByDescending(t => t.Title),
            "type" => query.SortDirection == "asc" ? tasksQuery.OrderBy(t => t.Type) : tasksQuery.OrderByDescending(t => t.Type),
            "status" => query.SortDirection == "asc" ? tasksQuery.OrderBy(t => t.Status) : tasksQuery.OrderByDescending(t => t.Status),
            "priority" => query.SortDirection == "asc" ? tasksQuery.OrderBy(t => t.Priority) : tasksQuery.OrderByDescending(t => t.Priority),
            "completedat" => query.SortDirection == "asc" ? tasksQuery.OrderBy(t => t.CompletedAt) : tasksQuery.OrderByDescending(t => t.CompletedAt),
            _ => query.SortDirection == "asc" ? tasksQuery.OrderBy(t => t.DueDate) : tasksQuery.OrderByDescending(t => t.DueDate)
        };

        // Get total count
        var totalCount = await tasksQuery.CountAsync();

        // Apply pagination
        var tasks = await tasksQuery
            .Skip((query.PageNumber - 1) * query.PageSize)
            .Take(query.PageSize)
            .ToListAsync();

        // Map to DTOs
        var taskDtos = tasks.Select(MapToResponseDto).ToList();

        var totalPages = (int)Math.Ceiling((double)totalCount / query.PageSize);

        return new TaskListResponseDto
        {
            Data = taskDtos,
            TotalCount = totalCount,
            Page = query.PageNumber,
            PageSize = query.PageSize,
            TotalPages = totalPages,
            HasPreviousPage = query.PageNumber > 1,
            HasNextPage = query.PageNumber < totalPages
        };
    }

    public async Task<TaskResponseDto?> GetTaskByIdAsync(Guid id)
    {
        var task = await _context.GetTasksForCurrentTenant()
            .Include(t => t.Lead)
            .Include(t => t.AssignedUser)
            .FirstOrDefaultAsync(t => t.Id == id);

        return task != null ? MapToResponseDto(task) : null;
    }

    public async Task<TaskResponseDto> CreateTaskAsync(CreateTaskDto createDto)
    {
        if (!_tenantContext.OrganizationId.HasValue)
        {
            throw new InvalidOperationException("Organization context is not available");
        }

        // Validate that the assigned user exists
        if (!await ValidateTaskAssignmentAsync(createDto.AssignedUserId))
        {
            throw new InvalidOperationException($"User {createDto.AssignedUserId} not found or cannot be assigned tasks");
        }

        await _context.EnsureInCurrentTenantAsync<Lead>(createDto.LeadId);

        return await SaveNewTaskAsync(createDto);
    }

    public async Task<TaskResponseDto> CreateTaskWithLeadAsync(CreateTaskDto createDto, Lead newLead, bool announce = true)
    {
        createDto.LeadId = newLead.Id;
        _context.Leads.Add(newLead);
        return await SaveNewTaskAsync(createDto, announce);
    }

    public async System.Threading.Tasks.Task AnnounceTasksAsync(IReadOnlyCollection<Guid> taskIds, Guid assignedUserId)
    {
        try
        {
            // A reminder for a date that is already past would leave at once: an old file would send hundreds of them.
            var now = _clock.GetUtcNow().UtcDateTime;
            var toRemind = await _context.Tasks
                .Where(task => taskIds.Contains(task.Id) && task.HasReminder && task.DueDate > now)
                .Select(task => task.Id)
                .ToListAsync();
            foreach (var taskId in toRemind)
            {
                await ScheduleReminderAsync(taskId);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to find which of {Count} new tasks need a reminder", taskIds.Count);
        }

        if (taskIds.Count == 0 || assignedUserId == _tenantContext.UserId)
        {
            return;
        }

        try
        {
            await _notificationService.CreateNotificationAsync(new CreateNotificationDto
            {
                UserId = assignedUserId,
                Type = "TaskAssigned",
                Title = taskIds.Count > 1 ? $"{taskIds.Count} nouvelles tâches" : "Nouvelle tâche",
                Message = taskIds.Count > 1
                    ? $"{taskIds.Count} nouvelles tâches vous ont été assignées par un import de leads."
                    : "Une nouvelle tâche vous a été assignée par un import de leads.",
                RelatedTaskId = taskIds.Count > 1 ? null : taskIds.First()
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to tell user {UserId} about {Count} new tasks", assignedUserId, taskIds.Count);
        }
    }

    /// <summary>The task is already saved: a failure here must not tell the caller that it was not, or they save it twice.</summary>
    private async System.Threading.Tasks.Task ScheduleReminderAsync(Guid taskId)
    {
        try
        {
            await _taskReminderService.ScheduleTaskReminderAsync(taskId);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to schedule the reminder of task {TaskId}", taskId);
        }
    }

    private async Task<TaskResponseDto> SaveNewTaskAsync(CreateTaskDto createDto, bool announce = true)
    {
        var organizationId = _tenantContext.OrganizationId ?? throw new InvalidOperationException("Organization context is not available");
        var task = new Core.Entities.Task
        {
            Id = Guid.NewGuid(),
            Title = createDto.Title,
            Description = createDto.Description,
            Type = createDto.Type,
            Status = "Pending",
            DueDate = createDto.DueDate.AsUtc(),
            Priority = createDto.Priority,
            Notes = createDto.Notes,
            LeadId = createDto.LeadId,
            AssignedUserId = createDto.AssignedUserId,
            HasReminder = createDto.HasReminder,
            ReminderAt = createDto.ReminderAt.AsUtc(),
            ReminderMinutesBefore = createDto.ReminderMinutesBefore,
            ReminderSent = false,
            IsRecurring = createDto.IsRecurring,
            RecurrencePattern = createDto.RecurrencePattern,
            RecurrenceInterval = createDto.RecurrenceInterval,
            RecurrenceEndDate = createDto.RecurrenceEndDate.AsUtc(),
            RecurrenceStart = createDto.IsRecurring ? createDto.DueDate.AsUtc() : null,
            OrganizationId = organizationId,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        // Calculate reminder time if not explicitly set
        if (task.HasReminder && !task.ReminderAt.HasValue && task.ReminderMinutesBefore.HasValue)
        {
            task.ReminderAt = task.DueDate.AddMinutes(-task.ReminderMinutesBefore.Value);
        }

        _context.Tasks.Add(task);
        await _context.SaveChangesAsync();

        _logger.LogInformation("Task {TaskId} created successfully", task.Id);

        if (!announce)
        {
            return MapToResponseDto(task);
        }

        if (task.HasReminder)
        {
            await ScheduleReminderAsync(task.Id);
        }

        // Nobody needs to be told about a task they gave themselves
        if (task.AssignedUserId == _tenantContext.UserId)
        {
            return await GetTaskByIdAsync(task.Id) ?? throw new InvalidOperationException("Failed to retrieve created task");
        }

        // Create notification for assigned user
        try
        {
            var notificationDto = new CreateNotificationDto
            {
                UserId = task.AssignedUserId,
                Type = "TaskAssigned",
                Title = $"Nouvelle tâche: {task.Title}",
                Message = $"Une nouvelle tâche '{task.Title}' vous a été assignée. Due le {task.DueDate.ToText(await FindTimeZoneAsync())}.",
                RelatedTaskId = task.Id,
                RelatedLeadId = task.LeadId
            };

            await _notificationService.CreateNotificationAsync(notificationDto);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to create task assignment notification for task {TaskId}", task.Id);
        }

        return await GetTaskByIdAsync(task.Id) ?? throw new InvalidOperationException("Failed to retrieve created task");
    }

    public async Task<TaskResponseDto?> UpdateTaskAsync(Guid id, UpdateTaskDto updateDto)
    {
        var task = await _context.GetTasksForCurrentTenant()
            .FirstOrDefaultAsync(t => t.Id == id);

        if (task == null)
        {
            return null;
        }

        await _context.EnsureInCurrentTenantAsync<Lead>(updateDto.LeadId);
        await _context.EnsureInCurrentTenantAsync<Core.Entities.Task>(updateDto.ParentTaskId);

        // Validate new assigned user if changed
        if (task.AssignedUserId != updateDto.AssignedUserId)
        {
            if (!await ValidateTaskAssignmentAsync(updateDto.AssignedUserId))
            {
                throw new InvalidOperationException($"User {updateDto.AssignedUserId} not found or cannot be assigned tasks");
            }

            // Tell the newly assigned user, unless they took the task themselves
            if (updateDto.AssignedUserId != _tenantContext.UserId)
            {
                try
                {
                    var notificationDto = new CreateNotificationDto
                    {
                        UserId = updateDto.AssignedUserId,
                        Type = "TaskAssigned",
                        Title = $"Tâche réassignée: {updateDto.Title}",
                        Message = $"La tâche '{updateDto.Title}' vous a été réassignée. Due le {updateDto.DueDate.ToText(await FindTimeZoneAsync())}.",
                        RelatedTaskId = task.Id,
                        RelatedLeadId = updateDto.LeadId
                    };

                    await _notificationService.CreateNotificationAsync(notificationDto);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Failed to create task reassignment notification for task {TaskId}", task.Id);
                }
            }
        }

        // A reminder that was moved or turned back on is a new one, to be sent once.
        var reminderAt = updateDto.ReminderAt.AsUtc();
        if (updateDto.HasReminder && !reminderAt.HasValue && updateDto.ReminderMinutesBefore.HasValue)
        {
            reminderAt = updateDto.DueDate.AsUtc().AddMinutes(-updateDto.ReminderMinutesBefore.Value);
        }
        var isNewReminder = updateDto.HasReminder && (!task.HasReminder || task.ReminderAt != reminderAt);

        task.Title = updateDto.Title;
        task.Description = updateDto.Description;
        task.Type = updateDto.Type;
        task.Status = updateDto.Status;
        task.DueDate = updateDto.DueDate.AsUtc();
        task.CompletedAt = updateDto.Status == "Completed"
            ? updateDto.CompletedAt.AsUtc() ?? task.CompletedAt ?? DateTime.UtcNow
            : null;
        task.Priority = updateDto.Priority;
        task.Notes = updateDto.Notes;
        task.DurationMinutes = updateDto.DurationMinutes;
        task.LeadId = updateDto.LeadId;
        task.AssignedUserId = updateDto.AssignedUserId;
        task.HasReminder = updateDto.HasReminder;
        task.ReminderAt = reminderAt;
        task.ReminderMinutesBefore = updateDto.ReminderMinutesBefore;
        if (isNewReminder)
        {
            task.ReminderSent = false;
            _context.Entry(task).Property(t => t.ReminderSent).IsModified = true; // The old reminder may be sent meanwhile
        }
        if (updateDto.IsRecurring && (!task.IsRecurring || task.RecurrencePattern != updateDto.RecurrencePattern
            || task.RecurrenceInterval != updateDto.RecurrenceInterval))
        {
            task.RecurrenceStart = task.DueDate; // A new rhythm starts from the task as it is now
        }
        task.IsRecurring = updateDto.IsRecurring;
        task.RecurrencePattern = updateDto.RecurrencePattern;
        task.RecurrenceInterval = updateDto.RecurrenceInterval;
        task.RecurrenceEndDate = updateDto.RecurrenceEndDate.AsUtc();
        task.ParentTaskId = updateDto.ParentTaskId;
        task.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        _logger.LogInformation("Task {TaskId} updated successfully", task.Id);

        if (isNewReminder)
        {
            await _taskReminderService.ScheduleTaskReminderAsync(task.Id);
        }
        else if (!task.HasReminder)
        {
            await _taskReminderService.CancelTaskReminderAsync(task.Id);
        }

        return await GetTaskByIdAsync(task.Id);
    }

    public async Task<bool> DeleteTaskAsync(Guid id)
    {
        var task = await _context.GetTasksForCurrentTenant()
            .FirstOrDefaultAsync(t => t.Id == id);

        if (task == null)
        {
            return false;
        }

        await _remover.RemoveAsync(task);

        _logger.LogInformation("Task {TaskId} deleted successfully", id);

        return true;
    }

    public async Task<List<TaskResponseDto>> GetTasksByLeadIdAsync(Guid leadId)
    {
        var tasks = await _context.GetTasksForCurrentTenant()
            .Where(t => t.LeadId == leadId)
            .Include(t => t.Lead)
            .Include(t => t.AssignedUser)
            .OrderByDescending(t => t.DueDate)
            .ToListAsync();

        return tasks.Select(MapToResponseDto).ToList();
    }

    public async Task<List<TaskResponseDto>> GetMyTasksAsync()
    {
        if (!_tenantContext.UserId.HasValue)
        {
            return new List<TaskResponseDto>();
        }

        var tasks = await _context.GetTasksForCurrentTenant()
            .Where(t => t.AssignedUserId == _tenantContext.UserId.Value)
            .Include(t => t.Lead)
            .Include(t => t.AssignedUser)
            .OrderByDescending(t => t.DueDate)
            .ToListAsync();

        return tasks.Select(MapToResponseDto).ToList();
    }

    public async Task<TaskResponseDto?> CompleteTaskAsync(Guid id, string? notes, int? durationMinutes)
    {
        var task = await _context.GetTasksForCurrentTenant()
            .FirstOrDefaultAsync(t => t.Id == id);

        if (task == null)
        {
            return null;
        }

        task.Status = "Completed";
        task.CompletedAt = DateTime.UtcNow;
        if (!string.IsNullOrEmpty(notes))
        {
            task.Notes = notes;
        }
        task.DurationMinutes = durationMinutes;
        task.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        _logger.LogInformation("Task {TaskId} completed successfully", id);

        return await GetTaskByIdAsync(id);
    }

    public async Task<MyDayTasksResponseDto> GetMyDayTasksAsync(string? timeZone)
    {
        if (!_tenantContext.UserId.HasValue)
        {
            return new MyDayTasksResponseDto();
        }

        var userId = _tenantContext.UserId.Value;
        var zone = await FindTimeZoneAsync(timeZone);
        var today = TimeZoneInfo.ConvertTime(_clock.GetUtcNow(), zone).Date;
        var todayStart = zone.ToUtc(today);
        var todayEnd = zone.ToUtc(today.AddDays(1));
        var weekEnd = zone.ToUtc(today.AddDays(7));

        var tasksQuery = _context.GetTasksForCurrentTenant()
            .Where(t => t.AssignedUserId == userId && t.Status != "Completed" && t.Status != "Cancelled")
            .Include(t => t.Lead)
            .Include(t => t.AssignedUser);

        // Get today's tasks
        var todayTasks = await tasksQuery
            .Where(t => t.DueDate >= todayStart && t.DueDate < todayEnd)
            .OrderBy(t => t.DueDate)
            .ToListAsync();

        // Get this week's tasks (excluding today)
        var thisWeekTasks = await tasksQuery
            .Where(t => t.DueDate >= todayEnd && t.DueDate < weekEnd)
            .OrderBy(t => t.DueDate)
            .ToListAsync();

        // Get overdue tasks
        var overdueTasks = await tasksQuery
            .Where(t => t.DueDate < todayStart)
            .OrderByDescending(t => t.DueDate)
            .ToListAsync();

        return new MyDayTasksResponseDto
        {
            TodayTasks = todayTasks.Select(MapToResponseDto).ToList(),
            ThisWeekTasks = thisWeekTasks.Select(MapToResponseDto).ToList(),
            OverdueTasks = overdueTasks.Select(MapToResponseDto).ToList(),
            TotalTodayCount = todayTasks.Count,
            TotalThisWeekCount = thisWeekTasks.Count,
            TotalOverdueCount = overdueTasks.Count
        };
    }

    /// <summary>The time zone asked for, else the organization's, else UTC.</summary>
    private async Task<TimeZoneInfo> FindTimeZoneAsync(string? requested = null)
    {
        if (DateTimeExtensions.FindTimeZone(requested) is { } zone)
        {
            return zone;
        }

        var ofOrganization = await _context.Organizations
            .Where(organization => organization.Id == _tenantContext.OrganizationId)
            .Select(organization => organization.TimeZone)
            .FirstOrDefaultAsync();
        return DateTimeExtensions.FindTimeZone(ofOrganization) ?? TimeZoneInfo.Utc;
    }

    public async Task<List<TaskResponseDto>> GetUpcomingTasksAsync(int days)
    {
        if (!_tenantContext.UserId.HasValue)
        {
            return new List<TaskResponseDto>();
        }

        var userId = _tenantContext.UserId.Value;
        var now = DateTime.UtcNow;
        var futureDate = now.AddDays(days);

        var tasks = await _context.GetTasksForCurrentTenant()
            .Where(t => t.AssignedUserId == userId 
                && t.Status != "Completed" 
                && t.Status != "Cancelled"
                && t.DueDate >= now
                && t.DueDate <= futureDate)
            .Include(t => t.Lead)
            .Include(t => t.AssignedUser)
            .OrderBy(t => t.DueDate)
            .ToListAsync();

        return tasks.Select(MapToResponseDto).ToList();
    }

    public async Task<bool> ValidateTaskAssignmentAsync(Guid userId)
    {
        if (!_tenantContext.OrganizationId.HasValue)
        {
            return false;
        }

        var user = await _context.GetUsersForCurrentTenant()
            .FirstOrDefaultAsync(u => u.Id == userId && u.IsActive);

        return user != null;
    }

    private static TaskResponseDto MapToResponseDto(Core.Entities.Task task)
    {
        return new TaskResponseDto
        {
            Id = task.Id,
            Title = task.Title,
            Description = task.Description,
            Type = task.Type,
            Status = task.Status,
            DueDate = task.DueDate,
            CompletedAt = task.CompletedAt,
            Priority = task.Priority,
            Notes = task.Notes,
            DurationMinutes = task.DurationMinutes,
            LeadId = task.LeadId,
            AssignedUserId = task.AssignedUserId,
            CreatedAt = task.CreatedAt,
            UpdatedAt = task.UpdatedAt,
            HasReminder = task.HasReminder,
            ReminderAt = task.ReminderAt,
            ReminderMinutesBefore = task.ReminderMinutesBefore,
            ReminderSent = task.ReminderSent,
            IsRecurring = task.IsRecurring,
            RecurrencePattern = task.RecurrencePattern,
            RecurrenceInterval = task.RecurrenceInterval,
            RecurrenceEndDate = task.RecurrenceEndDate,
            ParentTaskId = task.ParentTaskId,
            LeadTitle = task.Lead?.Title,
            AssignedUserName = task.AssignedUser?.FullName,
            IsOverdue = task.IsOverdue,
            IsCompleted = task.IsCompleted,
            IsToday = task.IsToday
        };
    }
}
