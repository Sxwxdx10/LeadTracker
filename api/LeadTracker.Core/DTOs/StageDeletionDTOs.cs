namespace LeadTracker.Core.DTOs;

/// <summary>
/// What the user confirmed before deleting a stage that has leads
/// </summary>
public class DeleteStageDto
{
    /// <summary>The leads the user was shown</summary>
    public List<Guid> ConfirmedLeadIds { get; set; } = new();

    /// <summary>True once the user has confirmed a second time</summary>
    public bool ConfirmedTwice { get; set; }
}

/// <summary>
/// Answer when a stage still has leads to confirm: nothing was changed
/// </summary>
public class StageDeletionToConfirmDto
{
    public string Message { get; set; } = string.Empty;
    public List<StageLeadToMoveDto> Leads { get; set; } = new();
}

/// <summary>
/// A lead that would move to "Non assigné" when its stage is deleted
/// </summary>
public class StageLeadToMoveDto
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string? Company { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? AssignedUserName { get; set; }
}
