using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using System;
using System.Linq;
using System.Threading.Tasks;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Implementation of Kanban service for lead management
/// </summary>
public class KanbanService : IKanbanService
{
    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly IKanbanNotificationService _notificationService;
    private readonly ILogger<KanbanService> _logger;

    public KanbanService(
        LeadTrackerDbContext context,
        ITenantContext tenantContext,
        IKanbanNotificationService notificationService,
        ILogger<KanbanService> logger)
    {
        _context = context;
        _tenantContext = tenantContext;
        _notificationService = notificationService;
        _logger = logger;
    }

    public async Task<KanbanBoardDto> GetKanbanBoardAsync()
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        var stages = await GetStagesAsync();
        var leads = await GetLeadsForBoardAsync();
        var metrics = await GetMetricsAsync();

        return new KanbanBoardDto
        {
            Columns = stages,
            Leads = leads,
            Metrics = metrics
        };
    }

    public async Task<List<KanbanColumnDto>> GetStagesAsync()
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        return await ToColumnsAsync(_context.Stages.Where(s => s.OrganizationId == organizationId.Value && s.IsActive));
    }

    /// <summary>These stages in their order, with the totals of their leads</summary>
    private Task<List<KanbanColumnDto>> ToColumnsAsync(IQueryable<Stage> stages) => stages
        .OrderBy(s => s.Order)
        .Select(s => new KanbanColumnDto
        {
            Id = s.Id.ToString(),
            Name = s.Name,
            Description = s.Description,
            Color = s.Color,
            Order = s.Order,
            IsActive = s.IsActive,
            IsWonStage = s.IsWonStage,
            IsLostStage = s.IsLostStage,
            LeadCount = s.Leads.Count(l => l.IsActive),
            TotalValue = s.Leads.Where(l => l.IsActive).Sum(l => l.EstimatedValue ?? 0),
            PotentialValue = s.Leads.Where(l => l.IsActive).Sum(l => (l.EstimatedValue ?? 0) * (l.Probability / 100.0m)),
            AverageTimeInStageDays = 0 // TODO: Calculate based on stage history
        })
        .ToListAsync();

    public async Task<List<KanbanLeadDto>> GetLeadsForBoardAsync()
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        var leads = await _context.Leads
            .Include(l => l.Stage)
            .Include(l => l.AssignedUser)
            .Include(l => l.Tasks)
            .Where(l => l.OrganizationId == organizationId.Value && l.IsActive)
            .ToListAsync();

        var leadDtos = new List<KanbanLeadDto>();

        foreach (var lead in leads)
        {
            var taskCount = lead.Tasks?.Count ?? 0;
            var completedTaskCount = lead.Tasks?.Count(t => t.Status == "Completed") ?? 0;

            var isOverdue = lead.ExpectedCloseDate.HasValue && 
                           lead.ExpectedCloseDate.Value < DateTime.UtcNow && 
                           lead.Stage != null && !lead.Stage.IsWonStage && !lead.Stage.IsLostStage;

            leadDtos.Add(new KanbanLeadDto
            {
                Id = lead.Id.ToString(),
                Title = lead.Title ?? $"{lead.FirstName} {lead.LastName}".Trim(),
                Company = lead.Company,
                ContactName = $"{lead.FirstName} {lead.LastName}".Trim(),
                Email = lead.Email,
                PhoneNumber = lead.PhoneNumber,
                EstimatedValue = lead.EstimatedValue,
                Probability = lead.Probability,
                ExpectedCloseDate = lead.ExpectedCloseDate,
                LastContactedAt = lead.LastContactedAt,
                Status = lead.Status,
                StageId = lead.StageId.ToString(),
                AssignedUserId = lead.AssignedUserId?.ToString(),
                AssignedUserName = lead.AssignedUser?.FullName,
                TaskCount = taskCount,
                CompletedTaskCount = completedTaskCount,
                CreatedAt = lead.CreatedAt,
                StageEnteredAt = lead.CreatedAt, // TODO: Track actual stage entry time
                IsOverdue = isOverdue
            });
        }

        return leadDtos;
    }

    public async Task<KanbanLeadDto> MoveLeadAsync(MoveLeadRequest request)
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        var leadId = Guid.Parse(request.LeadId);
        var toStageId = Guid.Parse(request.ToStageId);

        var lead = await _context.Leads
            .FirstOrDefaultAsync(l => l.Id == leadId && l.OrganizationId == organizationId.Value);

        if (lead == null)
        {
            throw new RecordNotFoundException(nameof(Lead), leadId);
        }

        var stage = await _context.Stages
            .FirstOrDefaultAsync(s => s.Id == toStageId && s.OrganizationId == organizationId.Value);

        if (stage == null)
        {
            throw new RecordNotFoundException(nameof(Stage), toStageId);
        }

        // Update StageId
        lead.StageId = toStageId;
        
        // CRITICAL FIX: Automatically update Status based on stage type
        // This ensures consistency between StageId and Status
        // Mapping: Nouveau -> Open, Qualifié -> Qualified, Proposition/Négociation -> InProgress, Fermé - Gagné -> Won, Fermé - Perdu -> Lost
        if (stage.IsWonStage || stage.Name == "Fermé - Gagné" || stage.Name == "Won")
        {
            lead.Status = "Won";
        }
        else if (stage.IsLostStage || stage.Name == "Fermé - Perdu" || stage.Name == "Lost")
        {
            lead.Status = "Lost";
        }
        else
        {
            // For normal stages, map stage name to status
            lead.Status = stage.Name switch
            {
                "Nouveau" => "Open",
                "Qualifié" => "Qualified",
                "Proposition" => "InProgress",
                "Négociation" => "InProgress",
                _ => lead.Status == "Won" || lead.Status == "Lost" ? "Open" : lead.Status // Fallback: if coming from Won/Lost, set to Open, otherwise keep current
            };
        }
        
        lead.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        // Get updated lead with includes
        var updatedLead = await _context.Leads
            .Include(l => l.Stage)
            .Include(l => l.AssignedUser)
            .Include(l => l.Tasks)
            .FirstAsync(l => l.Id == leadId);

        var leadDto = new KanbanLeadDto
        {
            Id = updatedLead.Id.ToString(),
            Title = updatedLead.Title ?? $"{updatedLead.FirstName} {updatedLead.LastName}".Trim(),
            Company = updatedLead.Company,
            ContactName = $"{updatedLead.FirstName} {updatedLead.LastName}".Trim(),
            Email = updatedLead.Email,
            PhoneNumber = updatedLead.PhoneNumber,
            EstimatedValue = updatedLead.EstimatedValue,
            Probability = updatedLead.Probability,
            ExpectedCloseDate = updatedLead.ExpectedCloseDate,
            LastContactedAt = updatedLead.LastContactedAt,
            Status = updatedLead.Status,
            StageId = updatedLead.StageId.ToString(),
            AssignedUserId = updatedLead.AssignedUserId?.ToString(),
            AssignedUserName = updatedLead.AssignedUser?.FullName,
            TaskCount = updatedLead.Tasks?.Count ?? 0,
            CompletedTaskCount = updatedLead.Tasks?.Count(t => t.Status == "Completed") ?? 0,
            CreatedAt = updatedLead.CreatedAt,
            StageEnteredAt = updatedLead.CreatedAt,
            IsOverdue = updatedLead.ExpectedCloseDate.HasValue && 
                       updatedLead.ExpectedCloseDate.Value < DateTime.UtcNow && 
                       !updatedLead.Stage.IsWonStage && !updatedLead.Stage.IsLostStage
        };

        // TODO: Notify via SignalR
        // await _notificationService.NotifyLeadMoved(organizationId.Value.ToString(), leadDto);

        return leadDto;
    }

    public async Task<KanbanColumnDto> CreateStageAsync(CreateStageRequest request)
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        var maxOrder = await _context.Stages
            .Where(s => s.OrganizationId == organizationId.Value)
            .MaxAsync(s => (int?)s.Order) ?? 0;

        var stage = new Stage
        {
            Id = Guid.NewGuid(),
            OrganizationId = organizationId.Value,
            Name = request.Name,
            Description = request.Description,
            Color = request.Color,
            Order = maxOrder + 1,
            IsActive = true,
            IsWonStage = request.IsWonStage,
            IsLostStage = request.IsLostStage,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _context.Stages.Add(stage);
        await _context.SaveChangesAsync();

        var stageDto = (await ToColumnsAsync(_context.Stages.Where(s => s.Id == stage.Id))).Single();

        // TODO: Notify via SignalR
        // await _notificationService.NotifyStageCreated(organizationId.Value.ToString(), stageDto);

        return stageDto;
    }

    public async Task<KanbanColumnDto> UpdateStageAsync(UpdateStageRequest request)
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        var stageId = Guid.Parse(request.Id);

        var stage = await _context.Stages
            .FirstOrDefaultAsync(s => s.Id == stageId && s.OrganizationId == organizationId.Value);

        if (stage == null)
        {
            throw new RecordNotFoundException(nameof(Stage), stageId);
        }

        // Update stage properties
        stage.Name = request.Name;
        stage.Description = request.Description;
        stage.Color = request.Color;
        stage.IsActive = request.IsActive;
        stage.IsWonStage = request.IsWonStage;
        stage.IsLostStage = request.IsLostStage;
        stage.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        var stageDto = (await ToColumnsAsync(_context.Stages.Where(s => s.Id == stage.Id))).Single();

        // TODO: Notify via SignalR
        // await _notificationService.NotifyStageUpdated(organizationId.Value.ToString(), stageDto);

        return stageDto;
    }

    public async Task<List<StageLeadToMoveDto>> DeleteStageAsync(Guid stageId, DeleteStageDto? confirmation)
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        // No lead can enter these stages, and no other stage can be deleted, until this is over
        await using var transaction = await _context.Database.BeginTransactionAsync();
        await _context.Database.ExecuteSqlAsync($"SELECT 1 FROM \"Stages\" WHERE \"OrganizationId\" = {organizationId.Value} ORDER BY \"Id\" FOR UPDATE");

        var stages = await _context.Stages.Where(s => s.OrganizationId == organizationId.Value).ToListAsync();
        var stage = stages.FirstOrDefault(s => s.Id == stageId);
        if (stage == null)
        {
            throw new RecordNotFoundException(nameof(Stage), stageId);
        }

        var stageLeads = _context.Leads.Where(l => l.StageId == stageId && l.OrganizationId == organizationId.Value);
        var leads = await stageLeads
            .OrderBy(l => l.Title)
            .Select(l => new StageLeadToMoveDto
            {
                Id = l.Id,
                Title = l.Title,
                FullName = (l.FirstName + " " + l.LastName).Trim(),
                Company = l.Company,
                Status = l.Status,
                AssignedUserName = l.AssignedUser == null ? null : (l.AssignedUser.FirstName + " " + l.AssignedUser.LastName).Trim()
            })
            .ToListAsync();

        if (leads.Count > 0)
        {
            if (stage.Name == Stage.UnassignedName)
            {
                throw new StageInUseException($"The leads of \"{Stage.UnassignedName}\" must be moved to another stage first");
            }

            // A lead added since the list was shown was never confirmed, so the whole list is shown again.
            var confirmed = confirmation is { ConfirmedTwice: true } ? confirmation.ConfirmedLeadIds : new List<Guid>();
            if (leads.Any(lead => !confirmed.Contains(lead.Id)))
            {
                return leads;
            }

            var unassigned = stages.FirstOrDefault(s => s.Name == Stage.UnassignedName);
            if (unassigned == null)
            {
                unassigned = new Stage
                {
                    OrganizationId = organizationId.Value,
                    Name = Stage.UnassignedName,
                    Description = "Leads dont l'étape a été supprimée",
                    Color = "#6B7280",
                    Order = stages.Max(s => s.Order) + 1
                };
                _context.Stages.Add(unassigned);
            }
            unassigned.IsActive = true; // The leads must stay visible
            await _context.SaveChangesAsync();

            // Only the stage changes: a sale stays a sale in the reports, on the day it was made
            await stageLeads.ExecuteUpdateAsync(l => l.SetProperty(x => x.StageId, unassigned.Id));
        }

        _context.Stages.Remove(stage);
        await _context.SaveChangesAsync();
        await transaction.CommitAsync();

        // TODO: Notify via SignalR
        // await _notificationService.NotifyStageDeleted(organizationId.Value.ToString(), stageId);

        return new List<StageLeadToMoveDto>();
    }

    public async System.Threading.Tasks.Task ReorderStagesAsync(ReorderStagesRequest request)
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        var stageIds = request.StageIds.Select(Guid.Parse).ToList();

        var stages = await _context.Stages
            .Where(s => s.OrganizationId == organizationId.Value)
            .OrderBy(s => s.Order)
            .ToListAsync();

        var unknownIds = stageIds.Except(stages.Select(s => s.Id)).ToList();
        if (unknownIds.Count > 0)
        {
            throw new RecordNotFoundException(nameof(Stage), unknownIds[0]);
        }

        // Stages the request leaves out, such as inactive ones, keep their order after the others
        var ordered = stageIds.Distinct().Select(id => stages.First(s => s.Id == id))
            .Concat(stages.Where(s => !stageIds.Contains(s.Id)))
            .ToList();

        // An order is unique in its organization, so free every position before giving the new ones
        await using var transaction = await _context.Database.BeginTransactionAsync();
        for (int i = 0; i < ordered.Count; i++)
        {
            ordered[i].Order = -(i + 1);
        }
        await _context.SaveChangesAsync();

        for (int i = 0; i < ordered.Count; i++)
        {
            ordered[i].Order = i + 1;
            ordered[i].UpdatedAt = DateTime.UtcNow;
        }
        await _context.SaveChangesAsync();
        await transaction.CommitAsync();

        var reorderedStages = await GetStagesAsync();

        // TODO: Notify via SignalR
        // await _notificationService.NotifyStagesReordered(organizationId.Value.ToString(), reorderedStages);
    }

    public async Task<KanbanMetricsDto> GetMetricsAsync()
    {
        var organizationId = _tenantContext.OrganizationId;
        if (!organizationId.HasValue)
        {
            throw new UnauthorizedAccessException("No organization context available");
        }

        var leads = await _context.Leads
            .Where(l => l.OrganizationId == organizationId.Value && l.IsActive)
            .ToListAsync();

        var totalLeads = leads.Count;
        var openLeads = leads.Count(l => l.Status == "Open");
        var qualifiedLeads = leads.Count(l => l.Status == "Qualified");
        var wonLeads = leads.Count(l => l.Status == "Won");
        var lostLeads = leads.Count(l => l.Status == "Lost");

        var totalEstimatedValue = leads.Sum(l => l.EstimatedValue ?? 0);
        var totalPotentialValue = leads.Sum(l => (l.EstimatedValue ?? 0) * (l.Probability / 100.0m));

        var overallConversionRate = totalLeads > 0 ? (double)wonLeads / totalLeads * 100 : 0;

        return new KanbanMetricsDto
        {
            TotalLeads = totalLeads,
            OpenLeads = openLeads,
            QualifiedLeads = qualifiedLeads,
            WonLeads = wonLeads,
            LostLeads = lostLeads,
            TotalValue = totalEstimatedValue,
            WonValue = leads.Where(l => l.Status == "Won").Sum(l => l.EstimatedValue ?? 0),
            PotentialValue = totalPotentialValue,
            OverallConversionRate = overallConversionRate,
            AverageDealSize = totalLeads > 0 ? (double)(totalEstimatedValue / totalLeads) : 0
        };
    }
}