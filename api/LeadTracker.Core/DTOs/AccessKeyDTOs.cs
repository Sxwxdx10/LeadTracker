using System.ComponentModel.DataAnnotations;

namespace LeadTracker.Core.DTOs;

public class CreateAccessKeyDto
{
    /// <summary>What the key is for, such as the name of the assistant</summary>
    [Required]
    [MaxLength(100)]
    public string Name { get; set; } = string.Empty;
}

public class AccessKeyDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Hint { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? LastUsedAt { get; set; }
}

public class CreatedAccessKeyDto : AccessKeyDto
{
    /// <summary>The key, which can't be read again later</summary>
    public string Key { get; set; } = string.Empty;
}
