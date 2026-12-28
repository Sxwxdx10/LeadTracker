using System.ComponentModel.DataAnnotations;

namespace LeadTracker.Core.Entities;

/// <summary>
/// A key a user gives to their AI assistant, which then acts for them. Deleting it takes the access back.
/// </summary>
public class AccessKey : TenantEntity
{
    [Required]
    public Guid UserId { get; set; }

    [Required]
    [MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    /// <summary>The key itself is shown once and never stored.</summary>
    [Required]
    [MaxLength(64)]
    public string KeyHash { get; set; } = string.Empty;

    /// <summary>The last characters of the key, to tell which one it is.</summary>
    [Required]
    [MaxLength(4)]
    public string Hint { get; set; } = string.Empty;

    public DateTime? LastUsedAt { get; set; }

    public virtual User User { get; set; } = null!;
}
