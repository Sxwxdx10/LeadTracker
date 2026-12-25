namespace LeadTracker.Core.DTOs;

/// <summary>
/// What the user confirmed before deleting a lead that has tasks
/// </summary>
public class DeleteLeadDto
{
    /// <summary>The tasks the user was shown</summary>
    public List<Guid> ConfirmedTaskIds { get; set; } = new();

    /// <summary>True once the user has confirmed a second time</summary>
    public bool ConfirmedTwice { get; set; }
}

/// <summary>
/// Answer when a lead still has tasks to confirm: nothing was deleted
/// </summary>
public class LeadDeletionToConfirmDto
{
    public string Message { get; set; } = string.Empty;
    public List<LeadTaskToDeleteDto> Tasks { get; set; } = new();
}

/// <summary>
/// A task that would be deleted with its lead
/// </summary>
public class LeadTaskToDeleteDto
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime DueDate { get; set; }
    public string AssignedUserName { get; set; } = string.Empty;
}
