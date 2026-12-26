using System.ComponentModel.DataAnnotations;

namespace LeadTracker.Core.DTOs;

/// <summary>
/// A captured lead and its next step, after a user reviewed them. They are saved together or not at all.
/// </summary>
public class CaptureLeadRequest : IValidatableObject
{
    [Required]
    public CreateLeadDto Lead { get; set; } = null!;

    [Required]
    public NextStepDto NextStep { get; set; } = null!;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Lead != null && new[] { Lead.FirstName, Lead.LastName, Lead.Company }.All(string.IsNullOrWhiteSpace))
        {
            yield return new ValidationResult("A name or a company is required", new[] { nameof(Lead) });
        }
    }
}

/// <summary>
/// What to do next for a captured lead. It becomes a task of the lead.
/// </summary>
public class NextStepDto
{
    [Required]
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [Required]
    [MaxLength(20)]
    public string Type { get; set; } = string.Empty;

    [Required]
    public DateTime? DueDate { get; set; }

    /// <summary>The user who captures the lead, unless someone else is chosen.</summary>
    public Guid? AssignedUserId { get; set; }
}

public class CaptureLeadResponse
{
    public LeadResponseDto Lead { get; set; } = null!;
    public TaskResponseDto NextStep { get; set; } = null!;
}
