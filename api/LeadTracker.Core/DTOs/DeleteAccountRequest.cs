using System.ComponentModel.DataAnnotations;

namespace LeadTracker.Core.DTOs;

/// <summary>
/// The password of the person who asks, because the deletion can't be undone.
/// </summary>
public class DeleteAccountRequest
{
    [Required]
    public string Password { get; set; } = string.Empty;

    /// <summary>
    /// Set once the person has read that their organization goes too, since nobody else is left in it.
    /// </summary>
    public bool DeleteOrganization { get; set; }
}
