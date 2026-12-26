using LeadTracker.Core.DTOs;

namespace LeadTracker.Core.Services;

/// <summary>
/// Service interface for Kanban board operations
/// </summary>
public interface IKanbanService
{
    /// <summary>
    /// Get complete Kanban board for current tenant
    /// </summary>
    Task<KanbanBoardDto> GetKanbanBoardAsync();

    /// <summary>
    /// Move lead between stages
    /// </summary>
    Task<KanbanLeadDto> MoveLeadAsync(MoveLeadRequest request);

    /// <summary>
    /// Get stages for current tenant
    /// </summary>
    Task<List<KanbanColumnDto>> GetStagesAsync();

    /// <summary>
    /// Create new custom stage
    /// </summary>
    Task<KanbanColumnDto> CreateStageAsync(CreateStageRequest request);

    /// <summary>
    /// Update existing stage
    /// </summary>
    Task<KanbanColumnDto> UpdateStageAsync(UpdateStageRequest request);

    /// <summary>
    /// Delete a stage. Its leads move to "Non assigné", once the user has seen them all and confirmed twice.
    /// </summary>
    /// <param name="stageId">Stage ID</param>
    /// <param name="confirmation">What the user confirmed, for a stage that has leads</param>
    /// <returns>The leads still to confirm, in which case nothing was changed. Empty once the stage is deleted.</returns>
    Task<List<StageLeadToMoveDto>> DeleteStageAsync(Guid stageId, DeleteStageDto? confirmation);

    /// <summary>
    /// Get Kanban metrics for current tenant
    /// </summary>
    Task<KanbanMetricsDto> GetMetricsAsync();

    /// <summary>
    /// Reorder stages
    /// </summary>
    Task ReorderStagesAsync(ReorderStagesRequest request);
}