using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Diagnostics;
using System.Text.Json;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Service implementation for lead management
/// </summary>
public class LeadService : ILeadService
{
    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly ILogger<LeadService> _logger;
    private readonly RecordRemover _remover;
    private readonly ITaskService _taskService;

    public LeadService(
        LeadTrackerDbContext context, 
        ITenantContext tenantContext, 
        ILogger<LeadService> logger,
        RecordRemover remover,
        ITaskService taskService)
    {
        _taskService = taskService;
        _remover = remover;
        _context = context;
        _tenantContext = tenantContext;
        _logger = logger;
    }

    public async Task<LeadListResponseDto> GetLeadsAsync(LeadQueryDto query)
    {
        _logger.LogInformation("GetLeadsAsync called with query: {Query}", System.Text.Json.JsonSerializer.Serialize(query));
        
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new InvalidOperationException("Organization context is not available");
        }
        
        _logger.LogInformation("LeadsQuery created, checking tenant context...");
        _logger.LogInformation("Current organization ID: {OrgId}", organizationId);
        
        var leadsQuery = _context.GetLeadsForCurrentTenant()
            .Include(l => l.Stage)
            .Include(l => l.AssignedUser)
            .AsQueryable();

        // Apply search filter
        if (!string.IsNullOrEmpty(query.SearchTerm))
        {
            // Whatever the capitals, in any field or across the first and last name
            var searched = query.SearchTerm.Trim().ToLower();
            leadsQuery = leadsQuery.Where(l =>
                l.Title.ToLower().Contains(searched) ||
                (l.FirstName + " " + l.LastName).ToLower().Contains(searched) ||
                (l.Email != null && l.Email.ToLower().Contains(searched)) ||
                (l.Company != null && l.Company.ToLower().Contains(searched)) ||
                (l.Notes != null && l.Notes.ToLower().Contains(searched))
            );
        }

        // Apply stage filter
        if (query.StageId.HasValue)
        {
            leadsQuery = leadsQuery.Where(l => l.StageId == query.StageId.Value);
        }

        // Apply assigned user filter
        if (query.AssignedUserId.HasValue)
        {
            leadsQuery = leadsQuery.Where(l => l.AssignedUserId == query.AssignedUserId.Value);
        }

        // Apply status filter
        if (!string.IsNullOrEmpty(query.Status))
        {
            leadsQuery = leadsQuery.Where(l => l.Status == query.Status);
        }

        leadsQuery = await ApplyFiltersAsync(leadsQuery, new LeadSearchRequest
        {
            StageIds = query.StageIds,
            OwnerIds = query.AssignedUserIds,
            Statuses = query.Statuses,
            Companies = query.Companies,
            CreatedFrom = query.CreatedFrom,
            CreatedTo = query.CreatedTo,
            MinValue = query.MinValue,
            MaxValue = query.MaxValue,
            MinProbability = query.MinProbability,
            MaxProbability = query.MaxProbability,
            IncludeInactive = true
        });

        // Apply sorting
        leadsQuery = query.SortBy?.ToLower() switch
        {
            "title" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.Title) : leadsQuery.OrderByDescending(l => l.Title),
            "email" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.Email) : leadsQuery.OrderByDescending(l => l.Email),
            "company" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.Company) : leadsQuery.OrderByDescending(l => l.Company),
            "estimatedvalue" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.EstimatedValue) : leadsQuery.OrderByDescending(l => l.EstimatedValue),
            "probability" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.Probability) : leadsQuery.OrderByDescending(l => l.Probability),
            "firstname" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.FirstName).ThenBy(l => l.LastName) : leadsQuery.OrderByDescending(l => l.FirstName).ThenByDescending(l => l.LastName),
            "expectedclosedate" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.ExpectedCloseDate) : leadsQuery.OrderByDescending(l => l.ExpectedCloseDate),
            "stageid" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.Stage != null ? l.Stage.Order : 0) : leadsQuery.OrderByDescending(l => l.Stage != null ? l.Stage.Order : 0),
            "stage" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.Stage != null ? l.Stage.Name : string.Empty) : leadsQuery.OrderByDescending(l => l.Stage != null ? l.Stage.Name : string.Empty),
            "assigneduser" => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.AssignedUser != null ? l.AssignedUser.FirstName : string.Empty) : leadsQuery.OrderByDescending(l => l.AssignedUser != null ? l.AssignedUser.FirstName : string.Empty),
            _ => query.SortDirection == "asc" ? leadsQuery.OrderBy(l => l.CreatedAt) : leadsQuery.OrderByDescending(l => l.CreatedAt)
        };

        // Get total count before pagination
        var totalCount = await leadsQuery.CountAsync();
        _logger.LogInformation("Total count of leads found: {TotalCount}", totalCount);

        // Apply pagination
        var leads = await leadsQuery
            .Skip((query.PageNumber - 1) * query.PageSize)
            .Take(query.PageSize)
            .ToListAsync();
            
        _logger.LogInformation("Leads after pagination: {Count}", leads.Count);

        // Map to DTOs
        var leadDtos = leads.Select(MapToResponseDto).ToList();

        var leadIds = leads.Select(l => l.Id).ToList();
        var nextTasks = await _context.GetTasksForCurrentTenant()
            .Where(t => t.LeadId.HasValue && leadIds.Contains(t.LeadId.Value) && t.Status != "Completed" && t.Status != "Cancelled")
            .GroupBy(t => t.LeadId!.Value)
            .Select(tasks => new { LeadId = tasks.Key, DueDate = tasks.Min(t => t.DueDate) })
            .ToDictionaryAsync(next => next.LeadId, next => next.DueDate);
        foreach (var lead in leadDtos)
        {
            lead.NextTaskDueDate = nextTasks.TryGetValue(lead.Id, out var dueDate) ? dueDate : null;
        }

        var totalPages = (int)Math.Ceiling((double)totalCount / query.PageSize);

        return new LeadListResponseDto
        {
            Data = leadDtos,
            TotalCount = totalCount,
            Page = query.PageNumber,
            PageSize = query.PageSize,
            TotalPages = totalPages,
            HasPreviousPage = query.PageNumber > 1,
            HasNextPage = query.PageNumber < totalPages
        };
    }

    public async Task<LeadResponseDto?> GetLeadByIdAsync(Guid id)
    {
        var lead = await _context.GetLeadsForCurrentTenant()
            .Include(l => l.Stage)
            .Include(l => l.AssignedUser)
            .FirstOrDefaultAsync(l => l.Id == id);

        return lead != null ? MapToResponseDto(lead) : null;
    }

    public async Task<LeadResponseDto> CreateLeadAsync(CreateLeadDto createDto)
    {
        var lead = await BuildLeadAsync(createDto);
        _context.Leads.Add(lead);
        await _context.SaveChangesAsync();
        return await LoadLeadAsync(lead.Id);
    }

    public async Task<CaptureLeadResponse> CaptureLeadAsync(CaptureLeadRequest request, bool announce = true)
    {
        var assignedUserId = request.NextStep.AssignedUserId ?? _tenantContext.UserId
            ?? throw new InvalidOperationException("User context is not available");
        await _context.EnsureCanBeAssignedAsync(assignedUserId);
        var lead = await BuildLeadAsync(request.Lead);

        var nextStep = await _taskService.CreateTaskWithLeadAsync(new CreateTaskDto
        {
            Title = request.NextStep.Title,
            Type = request.NextStep.Type,
            DueDate = request.NextStep.DueDate!.Value,
            AssignedUserId = assignedUserId
        }, lead, announce);
        return new CaptureLeadResponse { Lead = await LoadLeadAsync(lead.Id), NextStep = nextStep };
    }

    /// <summary>A new lead, once its stage and its user are known to belong to the organization. It is not saved yet.</summary>
    private async Task<Lead> BuildLeadAsync(CreateLeadDto createDto)
    {
        if (!_tenantContext.OrganizationId.HasValue)
        {
            throw new InvalidOperationException("Organization context is not available");
        }

        var stage = await _context.GetStagesForCurrentTenant().FirstOrDefaultAsync(s => s.Id == createDto.StageId)
            ?? throw new RecordNotFoundException(nameof(Stage), createDto.StageId);
        await _context.EnsureCanBeAssignedAsync(createDto.AssignedUserId);

        return new Lead
        {
            Id = Guid.NewGuid(),
            Title = createDto.Title,
            FirstName = createDto.FirstName,
            LastName = createDto.LastName,
            Email = createDto.Email,
            PhoneNumber = createDto.PhoneNumber,
            Website = createDto.Website,
            Company = createDto.Company,
            JobTitle = createDto.JobTitle,
            EstimatedValue = createDto.EstimatedValue,
            Probability = createDto.Probability,
            ExpectedCloseDate = createDto.ExpectedCloseDate.AsUtc(),
            Notes = createDto.Notes,
            Source = createDto.Source,
            Status = FindStatusByStage(stage) ?? "Open",
            StageId = createDto.StageId,
            AssignedUserId = createDto.AssignedUserId,
            OrganizationId = _tenantContext.OrganizationId.Value,
            CreatedAt = DateTime.UtcNow
        };

    }

    private async Task<LeadResponseDto> LoadLeadAsync(Guid id) =>
        MapToResponseDto(await _context.GetLeadsForCurrentTenant()
            .Include(l => l.Stage)
            .Include(l => l.AssignedUser)
            .FirstAsync(l => l.Id == id));

    public async Task<LeadResponseDto?> UpdateLeadAsync(Guid id, UpdateLeadDto updateDto)
    {
        var lead = await _context.GetLeadsForCurrentTenant()
            .Include(l => l.Stage)
            .FirstOrDefaultAsync(l => l.Id == id);

        if (lead == null)
            return null;

        if (updateDto.StageId != Guid.Empty)
        {
            await _context.EnsureInCurrentTenantAsync<Stage>(updateDto.StageId);
        }
        if (updateDto.AssignedUserId != lead.AssignedUserId)
        {
            await _context.EnsureCanBeAssignedAsync(updateDto.AssignedUserId);
        }

        // Get all stages for the organization to enable status-stage synchronization
        var organizationId = _tenantContext.OrganizationId;
        var stages = await _context.GetStagesForCurrentTenant().ToListAsync();

        // Determine if status or stage was explicitly changed
        bool statusChanged = !string.IsNullOrEmpty(updateDto.Status) && updateDto.Status != lead.Status;
        bool stageChanged = updateDto.StageId != Guid.Empty && updateDto.StageId != lead.StageId;

        _logger.LogInformation("🔄 [SYNC] Lead {LeadId} update - Status changed: {StatusChanged}, Stage changed: {StageChanged}", 
            id, statusChanged, stageChanged);
        _logger.LogInformation("🔄 [SYNC] Current - Status: {CurrentStatus}, StageId: {CurrentStageId}", 
            lead.Status, lead.StageId);
        _logger.LogInformation("🔄 [SYNC] Update DTO - Status: {UpdateStatus}, StageId: {UpdateStageId}", 
            updateDto.Status, updateDto.StageId);

        // SYNC LOGIC: Priority to explicit changes
        // If stage is explicitly changed, always sync status from stage (this handles Kanban moves)
        if (stageChanged)
        {
            var newStage = stages.FirstOrDefault(s => s.Id == updateDto.StageId);
            if (newStage != null)
            {
                var matchingStatus = FindStatusByStage(newStage);
                if (!string.IsNullOrEmpty(matchingStatus))
                {
                    _logger.LogInformation("🔄 [SYNC] Stage changed to {StageName}, syncing status to {NewStatus}", 
                        newStage.Name, matchingStatus);
                    updateDto.Status = matchingStatus;
                    statusChanged = true; // Mark as changed so we don't override it below
                }
                else if (string.IsNullOrEmpty(updateDto.Status) && lead.Status is ("Won" or "Lost"))
                {
                    updateDto.Status = "Open"; // It has left the won or lost stage
                }
            }
        }
        
        // If status is explicitly changed (and stage wasn't explicitly changed), update the stage to match
        // Also check if the current stageId doesn't match the new status
        if (statusChanged && !stageChanged)
        {
            var matchingStage = FindStageByStatus(updateDto.Status, stages);
            if (matchingStage != null)
            {
                // Check if the current stageId matches the expected stage for this status
                var currentStage = stages.FirstOrDefault(s => s.Id == lead.StageId);
                var shouldUpdateStage = currentStage == null || FindStatusByStage(currentStage) != updateDto.Status;
                
                if (shouldUpdateStage)
                {
                    _logger.LogInformation("🔄 [SYNC] Status changed to {NewStatus}, syncing stage to {StageName}", 
                        updateDto.Status, matchingStage.Name);
                    updateDto.StageId = matchingStage.Id;
                    stageChanged = true; // Mark as changed so it gets updated
                }
            }
        }
        
        _logger.LogInformation("🔄 [SYNC] Final values - Status: {FinalStatus}, StageId: {FinalStageId}", 
            updateDto.Status, updateDto.StageId);

        // Update properties - always update Status and StageId if they were set in sync logic
        if (!string.IsNullOrEmpty(updateDto.Title))
            lead.Title = updateDto.Title;
        if (updateDto.FirstName != null)
            lead.FirstName = updateDto.FirstName;
        if (updateDto.LastName != null)
            lead.LastName = updateDto.LastName;
        if (updateDto.Email != null)
            lead.Email = updateDto.Email.Length == 0 ? null : updateDto.Email;
        if (updateDto.PhoneNumber != null)
            lead.PhoneNumber = updateDto.PhoneNumber;
        if (updateDto.Website != null)
            lead.Website = updateDto.Website;
        if (updateDto.Company != null)
            lead.Company = updateDto.Company;
        if (updateDto.JobTitle != null)
            lead.JobTitle = updateDto.JobTitle;
        if (updateDto.EstimatedValue.HasValue)
            lead.EstimatedValue = updateDto.EstimatedValue;
        if (updateDto.Probability.HasValue)
            lead.Probability = updateDto.Probability.Value;
        // Convert DateTime to UTC if it has a value
        if (updateDto.ExpectedCloseDate.HasValue)
            lead.ExpectedCloseDate = DateTime.SpecifyKind(updateDto.ExpectedCloseDate.Value, DateTimeKind.Utc);
        if (updateDto.Notes != null)
            lead.Notes = updateDto.Notes;
        if (updateDto.Source != null)
            lead.Source = updateDto.Source;
        // Always update Status and StageId (they may have been synchronized above)
        if (!string.IsNullOrEmpty(updateDto.Status))
            lead.Status = updateDto.Status;
        // Convert DateTime to UTC if it has a value
        if (updateDto.LastContactedAt.HasValue)
            lead.LastContactedAt = DateTime.SpecifyKind(updateDto.LastContactedAt.Value, DateTimeKind.Utc);
        if (updateDto.StageId != Guid.Empty)
            lead.StageId = updateDto.StageId;
        if (updateDto.AssignedUserId.HasValue)
            lead.AssignedUserId = updateDto.AssignedUserId;
        lead.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        // Reload with related data
        var updatedLead = await _context.GetLeadsForCurrentTenant()
            .Include(l => l.Stage)
            .Include(l => l.AssignedUser)
            .FirstAsync(l => l.Id == lead.Id);

        return MapToResponseDto(updatedLead);
    }

    public async Task<List<LeadTaskToDeleteDto>?> DeleteLeadAsync(Guid id, DeleteLeadDto? confirmation)
    {
        var lead = await _context.GetLeadsForCurrentTenant()
            .FirstOrDefaultAsync(l => l.Id == id);

        if (lead == null)
            return null;

        var tasks = await _context.GetTasksForCurrentTenant()
            .Where(task => task.LeadId == id)
            .OrderBy(task => task.DueDate)
            .Select(task => new LeadTaskToDeleteDto
            {
                Id = task.Id,
                Title = task.Title,
                Status = task.Status,
                DueDate = task.DueDate,
                AssignedUserName = task.AssignedUser.FirstName + " " + task.AssignedUser.LastName
            })
            .ToListAsync();

        // A task added since the list was shown was never confirmed, so the whole list is shown again.
        var confirmed = confirmation is { ConfirmedTwice: true } ? confirmation.ConfirmedTaskIds : new List<Guid>();
        if (tasks.Any(task => !confirmed.Contains(task.Id)))
            return tasks;

        await _remover.RemoveAsync(lead);

        return new List<LeadTaskToDeleteDto>();
    }

    public async Task<LeadStatsDto> GetLeadStatsAsync()
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new InvalidOperationException("Organization context is not available");
        }

        var leads = await _context.GetLeadsForCurrentTenant().ToListAsync();

        var totalLeads = leads.Count;
        var openLeads = leads.Count(l => l.Status == "Open");
        var qualifiedLeads = leads.Count(l => l.Status == "Qualified");
        var inProgressLeads = leads.Count(l => l.Status == "InProgress");
        var wonLeads = leads.Count(l => l.Status == "Won");
        var lostLeads = leads.Count(l => l.Status == "Lost");
        
        var totalValue = leads.Where(l => l.EstimatedValue.HasValue).Sum(l => l.EstimatedValue!.Value);
        var wonValue = leads.Where(l => l.Status == "Won" && l.EstimatedValue.HasValue).Sum(l => l.EstimatedValue!.Value);
        
        var averageDealSize = totalLeads > 0 ? totalValue / totalLeads : 0;
        var winRate = totalLeads > 0 ? (double)wonLeads / totalLeads * 100 : 0;

        return new LeadStatsDto
        {
            TotalLeads = totalLeads,
            OpenLeads = openLeads,
            QualifiedLeads = qualifiedLeads,
            InProgressLeads = inProgressLeads,
            WonLeads = wonLeads,
            LostLeads = lostLeads,
            TotalValue = totalValue,
            WonValue = wonValue,
            PotentialValue = leads.Sum(l => (l.EstimatedValue ?? 0) * (l.Probability / 100.0m)),
            AverageDealSize = averageDealSize,
            WinRate = winRate,
            ConversionRate = winRate // Same as WinRate for frontend compatibility
        };
    }

    public async Task<LeadSearchResponse> SearchLeadsAsync(LeadSearchRequest request)
    {
        var stopwatch = Stopwatch.StartNew();
        
        try
        {
            var organizationId = _tenantContext.OrganizationId;
            if (organizationId == null)
            {
                throw new InvalidOperationException("Organization context is not available");
            }

            var query = _context.GetLeadsForCurrentTenant()
                .Include(l => l.Stage)
                .Include(l => l.AssignedUser)
                .AsQueryable();

            // Apply full-text search
            if (!string.IsNullOrEmpty(request.SearchQuery))
            {
                // Whatever the capitals, in any field or across the first and last name
                var searchTerm = request.SearchQuery.Trim().ToLower();
                query = query.Where(l =>
                    l.Title.ToLower().Contains(searchTerm) ||
                    (l.FirstName + " " + l.LastName).ToLower().Contains(searchTerm) ||
                    (l.Email != null && l.Email.ToLower().Contains(searchTerm)) ||
                    (l.Company != null && l.Company.ToLower().Contains(searchTerm)) ||
                    (l.JobTitle != null && l.JobTitle.ToLower().Contains(searchTerm)) ||
                    (l.Notes != null && l.Notes.ToLower().Contains(searchTerm)) ||
                    (l.Source != null && l.Source.ToLower().Contains(searchTerm))
                );
            }

            // Apply filters
            query = await ApplyFiltersAsync(query, request);

            // Apply sorting
            query = ApplySorting(query, request);

            // Get total count
            var totalCount = await query.CountAsync();

            // Apply pagination
            var leads = await query
                .Skip((request.Page - 1) * request.PageSize)
                .Take(request.PageSize)
                .ToListAsync();

            // Map to search results
            var searchResults = leads.Select(MapToSearchResult).ToList();

            stopwatch.Stop();

            return new LeadSearchResponse
            {
                Leads = searchResults,
                TotalCount = totalCount,
                Page = request.Page,
                PageSize = request.PageSize,
                ExecutionTimeMs = stopwatch.ElapsedMilliseconds
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error searching leads");
            throw;
        }
    }

    public async Task<List<SearchSuggestionDto>> GetSearchSuggestionsAsync(string query, int limit = 10)
    {
        try
        {
            var organizationId = _tenantContext.OrganizationId;
            if (organizationId == null)
            {
                throw new InvalidOperationException("Organization context is not available");
            }

            var searchTerm = query.Trim().ToLower();
            if (searchTerm.Length < 2)
            {
                return new List<SearchSuggestionDto>();
            }

            var leads = _context.GetLeadsForCurrentTenant();
            var suggestions = new List<SearchSuggestionDto>();
            await AddAsync("name", leads.Select(l => (l.FirstName + " " + l.LastName).Trim()));
            await AddAsync("email", leads.Where(l => l.Email != null).Select(l => l.Email!));
            await AddAsync("company", leads.Where(l => l.Company != null).Select(l => l.Company!));

            // The values with the most leads first
            return suggestions
                .OrderByDescending(s => s.Count)
                .ThenBy(s => s.Text)
                .Take(limit)
                .ToList();

            async System.Threading.Tasks.Task AddAsync(string type, IQueryable<string> values) =>
                suggestions.AddRange(await values
                    .Where(value => value.ToLower().Contains(searchTerm))
                    .GroupBy(value => value)
                    .Select(group => new SearchSuggestionDto { Text = group.Key, Type = type, Count = group.Count() })
                    .OrderByDescending(s => s.Count)
                    .ThenBy(s => s.Text)
                    .Take(limit)
                    .ToListAsync());
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting search suggestions for query: {Query}", query);
            throw;
        }
    }

    public async Task<AutocompleteResponse> GetAutocompleteSuggestionsAsync(AutocompleteRequest request)
    {
        try
        {
            var organizationId = _tenantContext.OrganizationId;
            if (organizationId == null)
            {
                throw new InvalidOperationException("Organization context is not available");
            }

            var query = request.Query.ToLower();
            var suggestions = new List<AutocompleteSuggestion>();

            switch (request.Type.ToLower())
            {
                case "tags":
                    suggestions = await GetTagSuggestions(query, request.Limit);
                    break;
                case "owners":
                    suggestions = await GetOwnerSuggestions(query, request.Limit);
                    break;
                case "companies":
                    suggestions = await GetCompanySuggestions(query, request.Limit);
                    break;
                case "sources":
                    suggestions = await GetSourceSuggestions(query, request.Limit);
                    break;
                case "priorities":
                    suggestions = await GetPrioritySuggestions(query, request.Limit);
                    break;
                default:
                    break;
            }

            return new AutocompleteResponse
            {
                Suggestions = suggestions,
                Type = request.Type,
                TotalCount = suggestions.Count
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting autocomplete suggestions for type {Type}", request.Type);
            throw;
        }
    }

    public async Task<SearchFilterOptions> GetFilterOptionsAsync(LeadSearchRequest? baseRequest = null)
    {
        try
        {
            var organizationId = _tenantContext.OrganizationId;
            if (organizationId == null)
            {
                throw new InvalidOperationException("Organization context is not available");
            }

            var baseQuery = _context.GetLeadsForCurrentTenant();
            if (baseRequest != null)
            {
                baseQuery = await ApplyFiltersAsync(baseQuery, baseRequest);
            }

            var stages = await baseQuery
                .Include(l => l.Stage)
                .Where(l => l.Stage != null)
                .GroupBy(l => new { l.StageId, l.Stage!.Name, l.Stage.Color })
                .Select(g => new FilterOption
                {
                    Value = g.Key.StageId.ToString(),
                    Label = g.Key.Name,
                    Count = g.Count(),
                    Color = g.Key.Color
                })
                .ToListAsync();

            var owners = await baseQuery
                .Include(l => l.AssignedUser)
                .Where(l => l.AssignedUser != null)
                .GroupBy(l => new { l.AssignedUserId, l.AssignedUser!.FirstName, l.AssignedUser.LastName })
                .Select(g => new FilterOption
                {
                    Value = g.Key.AssignedUserId.ToString(),
                    Label = $"{g.Key.FirstName} {g.Key.LastName}".Trim(),
                    Count = g.Count()
                })
                .ToListAsync();

            var statuses = await baseQuery
                .GroupBy(l => l.Status)
                .Select(g => new FilterOption
                {
                    Value = g.Key,
                    Label = g.Key,
                    Count = g.Count()
                })
                .ToListAsync();

            var sources = await baseQuery
                .Where(l => !string.IsNullOrEmpty(l.Source))
                .GroupBy(l => l.Source!)
                .Select(g => new FilterOption
                {
                    Value = g.Key,
                    Label = g.Key,
                    Count = g.Count()
                })
                .ToListAsync();

            return new SearchFilterOptions
            {
                Stages = stages,
                Owners = owners,
                Statuses = statuses,
                Sources = sources
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting filter options");
            throw;
        }
    }

    public async Task<LeadTracker.Core.DTOs.SavedSearchFilter> SaveSearchFilterAsync(SaveSearchFilterRequest request)
    {
        try
        {
            var organizationId = _tenantContext.OrganizationId;
            var currentUserId = await GetCurrentAccountIdAsync();
            
            if (organizationId == null || currentUserId == null)
            {
                throw new InvalidOperationException("Organization or user context is not available");
            }

            var savedFilter = new LeadTracker.Core.Entities.SavedSearchFilter
            {
                Id = Guid.NewGuid(),
                Name = request.Name,
                Description = request.Description,
                SearchCriteriaJson = JsonSerializer.Serialize(request.SearchCriteria),
                IsShared = request.IsShared,
                CreatedByUserId = currentUserId.Value,
                OrganizationId = organizationId.Value,
                UsageCount = 0,
                LastUsedAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            _context.SavedSearchFilters.Add(savedFilter);
            await _context.SaveChangesAsync();

            return new LeadTracker.Core.DTOs.SavedSearchFilter
            {
                Id = savedFilter.Id,
                Name = savedFilter.Name,
                Description = savedFilter.Description,
                SearchCriteria = request.SearchCriteria,
                IsShared = savedFilter.IsShared,
                CreatedByUserId = savedFilter.CreatedByUserId,
                CreatedByUserName = "Current User", // TODO: Get actual user name
                CreatedAt = savedFilter.CreatedAt,
                UpdatedAt = savedFilter.UpdatedAt,
                UsageCount = savedFilter.UsageCount
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error saving search filter");
            throw;
        }
    }

    public async Task<List<LeadTracker.Core.DTOs.SavedSearchFilter>> GetSavedSearchFiltersAsync()
    {
        try
        {
            var organizationId = _tenantContext.OrganizationId;
            var currentUserId = await GetCurrentAccountIdAsync();
            
            if (organizationId == null || currentUserId == null)
            {
                throw new InvalidOperationException("Organization or user context is not available");
            }

            var filters = await _context.SavedSearchFilters
                .Where(f => f.OrganizationId == organizationId && 
                           (f.CreatedByUserId == currentUserId || f.IsShared))
                .OrderByDescending(f => f.LastUsedAt)
                .ToListAsync();

            return filters.Select(f => new LeadTracker.Core.DTOs.SavedSearchFilter
            {
                Id = f.Id,
                Name = f.Name,
                Description = f.Description,
                SearchCriteria = JsonSerializer.Deserialize<LeadSearchRequest>(f.SearchCriteriaJson) ?? new(),
                IsShared = f.IsShared,
                CreatedByUserId = f.CreatedByUserId,
                CreatedByUserName = "User", // TODO: Get actual user name
                CreatedAt = f.CreatedAt,
                UpdatedAt = f.UpdatedAt,
                UsageCount = f.UsageCount
            }).ToList();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting saved search filters");
            throw;
        }
    }

    public async Task<bool> UpdateFilterUsageAsync(Guid filterId)
    {
        try
        {
            var organizationId = _tenantContext.OrganizationId;
            if (organizationId == null)
            {
                throw new InvalidOperationException("Organization context is not available");
            }

            var filter = await _context.SavedSearchFilters
                .FirstOrDefaultAsync(f => f.Id == filterId && f.OrganizationId == organizationId);
            if (filter == null)
            {
                return false;
            }

            filter.UsageCount++;
            filter.LastUsedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error updating filter usage for {FilterId}", filterId);
            throw;
        }
    }

    public async Task<bool> DeleteSavedSearchFilterAsync(Guid filterId)
    {
        try
        {
            var currentUserId = await GetCurrentAccountIdAsync();
            if (currentUserId == null)
            {
                throw new InvalidOperationException("User context is not available");
            }

            var filter = await _context.SavedSearchFilters
                .FirstOrDefaultAsync(f => f.Id == filterId && f.CreatedByUserId == currentUserId);

            if (filter == null)
                return false;

            _context.SavedSearchFilters.Remove(filter);
            await _context.SaveChangesAsync();
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error deleting saved search filter {FilterId}", filterId);
            throw;
        }
    }

    public async Task<LeadTracker.Core.DTOs.SavedSearchFilter?> UpdateSavedSearchFilterAsync(Guid filterId, SaveSearchFilterRequest request)
    {
        var currentUserId = await GetCurrentAccountIdAsync();
        if (currentUserId == null)
        {
            throw new InvalidOperationException("User context is not available");
        }

        var filter = await _context.SavedSearchFilters
            .FirstOrDefaultAsync(f => f.Id == filterId && f.CreatedByUserId == currentUserId);
        if (filter == null)
        {
            return null;
        }

        filter.Name = request.Name;
        filter.Description = request.Description;
        filter.SearchCriteriaJson = JsonSerializer.Serialize(request.SearchCriteria);
        filter.IsShared = request.IsShared;
        filter.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();

        return new LeadTracker.Core.DTOs.SavedSearchFilter
        {
            Id = filter.Id,
            Name = filter.Name,
            Description = filter.Description,
            SearchCriteria = request.SearchCriteria,
            IsShared = filter.IsShared,
            CreatedByUserId = filter.CreatedByUserId,
            CreatedByUserName = "Current User",
            CreatedAt = filter.CreatedAt,
            UpdatedAt = filter.UpdatedAt,
            UsageCount = filter.UsageCount
        };
    }

    /// <summary>
    /// Saved filters belong to the login account, not to the business user in the tenant context.
    /// </summary>
    private async Task<Guid?> GetCurrentAccountIdAsync()
    {
        return await _context.GetUsersForCurrentTenant()
            .Where(u => u.Id == _tenantContext.UserId)
            .Select(u => u.IdentityUserId)
            .FirstOrDefaultAsync();
    }

    private async Task<IQueryable<Lead>> ApplyFiltersAsync(IQueryable<Lead> query, LeadSearchRequest request)
    {
        // Stage filter
        if (request.StageIds != null && request.StageIds.Any())
        {
            // As on the board: a won or lost lead left in an ordinary stage is in the won or lost one, if there is one
            var closedStages = await _context.GetStagesForCurrentTenant().Where(s => s.IsWonStage || s.IsLostStage).OrderBy(s => s.Order).ToListAsync();
            var closedIds = closedStages.Select(s => s.Id).ToList();
            var wonId = closedStages.FirstOrDefault(s => s.IsWonStage)?.Id;
            var lostId = closedStages.FirstOrDefault(s => s.IsLostStage)?.Id;
            query = query.Where(l => request.StageIds.Contains(
                closedIds.Contains(l.StageId) ? l.StageId
                : l.Status == "Won" ? wonId ?? l.StageId
                : l.Status == "Lost" ? lostId ?? l.StageId
                : l.StageId));
        }

        // Owner filter
        if (request.OwnerIds != null && request.OwnerIds.Any())
        {
            query = query.Where(l => l.AssignedUserId.HasValue && request.OwnerIds.Contains(l.AssignedUserId.Value));
        }

        // Status filter
        if (request.Statuses != null && request.Statuses.Any())
        {
            query = query.Where(l => request.Statuses.Contains(l.Status));
        }

        // Source filter
        if (request.Sources != null && request.Sources.Any())
        {
            query = query.Where(l => l.Source != null && request.Sources.Contains(l.Source));
        }

        // Company filter
        if (request.Companies != null && request.Companies.Any())
        {
            query = query.Where(l => l.Company != null && request.Companies.Contains(l.Company));
        }

        // Date range filters
        if (request.CreatedFrom.AsUtc() is { } createdFrom)
        {
            query = query.Where(l => l.CreatedAt >= createdFrom);
        }

        if (request.CreatedTo.AsUtc() is { } createdTo)
        {
            query = query.Where(l => l.CreatedAt <= createdTo);
        }

        if (request.LastActivityFrom.AsUtc() is { } lastActivityFrom)
        {
            query = query.Where(l => l.LastContactedAt >= lastActivityFrom);
        }

        if (request.LastActivityTo.AsUtc() is { } lastActivityTo)
        {
            query = query.Where(l => l.LastContactedAt <= lastActivityTo);
        }

        // Value and probability ranges
        if (request.MinValue.HasValue)
        {
            query = query.Where(l => (l.EstimatedValue ?? 0) >= request.MinValue.Value);
        }

        if (request.MaxValue.HasValue)
        {
            query = query.Where(l => (l.EstimatedValue ?? 0) <= request.MaxValue.Value);
        }

        if (request.MinProbability.HasValue)
        {
            query = query.Where(l => l.Probability >= request.MinProbability.Value);
        }

        if (request.MaxProbability.HasValue)
        {
            query = query.Where(l => l.Probability <= request.MaxProbability.Value);
        }

        // Active filter
        if (!request.IncludeInactive)
        {
            query = query.Where(l => l.IsActive);
        }

        return query;
    }

    private IQueryable<Lead> ApplySorting(IQueryable<Lead> query, LeadSearchRequest request)
    {
        return request.SortBy?.ToLower() switch
        {
            "name" => request.SortDirection == "asc" ? query.OrderBy(l => l.FirstName + " " + l.LastName) : query.OrderByDescending(l => l.FirstName + " " + l.LastName),
            "email" => request.SortDirection == "asc" ? query.OrderBy(l => l.Email) : query.OrderByDescending(l => l.Email),
            "company" => request.SortDirection == "asc" ? query.OrderBy(l => l.Company) : query.OrderByDescending(l => l.Company),
            "stage" => request.SortDirection == "asc" ? query.OrderBy(l => l.Stage != null ? l.Stage.Name : string.Empty) : query.OrderByDescending(l => l.Stage != null ? l.Stage.Name : string.Empty),
            "owner" => request.SortDirection == "asc" ? query.OrderBy(l => l.AssignedUser != null ? l.AssignedUser.FirstName : string.Empty) : query.OrderByDescending(l => l.AssignedUser != null ? l.AssignedUser.FirstName : string.Empty),
            "lastactivity" => request.SortDirection == "asc" ? query.OrderBy(l => l.LastContactedAt) : query.OrderByDescending(l => l.LastContactedAt),
            _ => request.SortDirection == "asc" ? query.OrderBy(l => l.CreatedAt) : query.OrderByDescending(l => l.CreatedAt)
        };
    }

    private async Task<List<AutocompleteSuggestion>> GetTagSuggestions(string query, int limit)
    {
        // For now, return empty list - tags would need to be implemented as a separate entity
        return new List<AutocompleteSuggestion>();
    }

    private async Task<List<AutocompleteSuggestion>> GetOwnerSuggestions(string query, int limit)
    {
        return await _context.BusinessUsers
            .Where(u => u.OrganizationId == _tenantContext.OrganizationId && (u.IsActive || u.IdentityUserId != null))
            .Where(u => u.FirstName.ToLower().Contains(query) || 
                       u.LastName.ToLower().Contains(query) || 
                       u.Email.ToLower().Contains(query))
            .Select(u => new AutocompleteSuggestion
            {
                Value = u.Id.ToString(),
                Label = $"{u.FirstName} {u.LastName}".Trim(),
                Description = u.Email,
                Count = u.AssignedLeads.Count
            })
            .Take(limit)
            .ToListAsync();
    }

    private async Task<List<AutocompleteSuggestion>> GetCompanySuggestions(string query, int limit)
    {
        return await _context.GetLeadsForCurrentTenant()
            .Where(l => l.Company != null && l.Company.ToLower().Contains(query))
            .GroupBy(l => l.Company!)
            .Select(g => new AutocompleteSuggestion
            {
                Value = g.Key,
                Label = g.Key,
                Count = g.Count()
            })
            .Take(limit)
            .ToListAsync();
    }

    private async Task<List<AutocompleteSuggestion>> GetSourceSuggestions(string query, int limit)
    {
        return await _context.GetLeadsForCurrentTenant()
            .Where(l => l.Source != null && l.Source.ToLower().Contains(query))
            .GroupBy(l => l.Source!)
            .Select(g => new AutocompleteSuggestion
            {
                Value = g.Key,
                Label = g.Key,
                Count = g.Count()
            })
            .Take(limit)
            .ToListAsync();
    }

    private async Task<List<AutocompleteSuggestion>> GetPrioritySuggestions(string query, int limit)
    {
        // For now, return common priority levels
        var priorities = new[] { "High", "Medium", "Low" };
        return priorities
            .Where(p => p.ToLower().Contains(query))
            .Select(p => new AutocompleteSuggestion
            {
                Value = p,
                Label = p,
                Count = 0
            })
            .Take(limit)
            .ToList();
    }

    /// <summary>
    /// Find the appropriate stage based on the lead status
    /// Mapping: Open -> Nouveau, Qualified -> Qualifié, InProgress -> Proposition, Won -> Fermé - Gagné, Lost -> Fermé - Perdu
    /// </summary>
    private static Stage? FindStageByStatus(string status, List<Stage> stages)
    {
        return status.ToLower() switch
        {
            "open" => stages.FirstOrDefault(s => s.Name == "Nouveau"),
            "qualified" => stages.FirstOrDefault(s => s.Name == "Qualifié"),
            "inprogress" => stages.FirstOrDefault(s => s.Name == "Proposition" || s.Name == "Négociation") 
                            ?? stages.FirstOrDefault(s => s.Name == "Proposition"), // Default to Proposition if both exist
            "won" => stages.FirstOrDefault(s => s.IsWonStage || s.Name == "Fermé - Gagné" || s.Name == "Won"),
            "lost" => stages.FirstOrDefault(s => s.IsLostStage || s.Name == "Fermé - Perdu" || s.Name == "Lost"),
            _ => null
        };
    }

    /// <summary>
    /// Find the appropriate status based on the stage
    /// Mapping: Nouveau -> Open, Qualifié -> Qualified, Proposition/Négociation -> InProgress, Fermé - Gagné -> Won, Fermé - Perdu -> Lost
    /// </summary>
    private static string? FindStatusByStage(Stage stage)
    {
        if (stage.IsWonStage || stage.Name == "Fermé - Gagné" || stage.Name == "Won")
            return "Won";
        
        if (stage.IsLostStage || stage.Name == "Fermé - Perdu" || stage.Name == "Lost")
            return "Lost";
        
        return stage.Name switch
        {
            "Nouveau" => "Open",
            "Qualifié" => "Qualified",
            "Proposition" => "InProgress",
            "Négociation" => "InProgress",
            _ => null
        };
    }

    private static LeadSearchResult MapToSearchResult(Lead lead)
    {
        return new LeadSearchResult
        {
            Id = lead.Id,
            FirstName = lead.FirstName,
            LastName = lead.LastName,
            FullName = lead.FullName,
            Email = lead.Email,
            Company = lead.Company,
            Phone = lead.PhoneNumber,
            JobTitle = lead.JobTitle,
            Source = lead.Source,
            Priority = "Medium", // TODO: Add priority field to Lead entity
            Status = lead.Status,
            Notes = lead.Notes,
            Tags = new List<string>(), // TODO: Implement tags
            CreatedAt = lead.CreatedAt,
            LastActivityAt = lead.LastContactedAt,
            UpdatedAt = lead.UpdatedAt,
            IsActive = lead.IsActive,
            StageId = lead.StageId,
            StageName = lead.Stage?.Name,
            StageColor = lead.Stage?.Color,
            OwnerId = lead.AssignedUserId,
            OwnerName = lead.AssignedUser != null ? $"{lead.AssignedUser.FirstName} {lead.AssignedUser.LastName}".Trim() : null,
            OwnerEmail = lead.AssignedUser?.Email
        };
    }

    private static LeadResponseDto MapToResponseDto(Lead lead)
    {
        return new LeadResponseDto
        {
            Id = lead.Id,
            Title = lead.Title,
            FirstName = lead.FirstName,
            LastName = lead.LastName,
            Email = lead.Email,
            PhoneNumber = lead.PhoneNumber,
            Website = lead.Website,
            Company = lead.Company,
            JobTitle = lead.JobTitle,
            EstimatedValue = lead.EstimatedValue,
            Probability = lead.Probability,
            ExpectedCloseDate = lead.ExpectedCloseDate,
            Notes = lead.Notes,
            Source = lead.Source,
            Status = lead.Status,
            LastContactedAt = lead.LastContactedAt,
            StageId = lead.StageId,
            AssignedUserId = lead.AssignedUserId,
            CreatedAt = lead.CreatedAt,
            UpdatedAt = lead.UpdatedAt,
            StageName = lead.Stage?.Name,
            AssignedUserName = lead.AssignedUser != null ? $"{lead.AssignedUser.FirstName} {lead.AssignedUser.LastName}".Trim() : null,
            FullName = lead.FullName,
            IsQualified = lead.IsQualified
        };
    }
}
