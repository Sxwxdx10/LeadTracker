using System.ComponentModel.DataAnnotations;

namespace LeadTracker.Core.Validators;

/// <summary>
/// The name of a time zone that exists, such as "America/Toronto". Empty is allowed.
/// </summary>
public sealed class TimeZoneNameAttribute : ValidationAttribute
{
    public TimeZoneNameAttribute() : base("This time zone does not exist")
    {
    }

    public override bool IsValid(object? value) =>
        value is not string name || string.IsNullOrWhiteSpace(name) || TimeZoneInfo.TryFindSystemTimeZoneById(name, out _);
}
