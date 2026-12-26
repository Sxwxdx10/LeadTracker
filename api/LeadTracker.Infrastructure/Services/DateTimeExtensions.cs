using System.Globalization;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// PostgreSQL only accepts UTC dates, while a date in a request may come with another time zone or none.
/// </summary>
internal static class DateTimeExtensions
{
    /// <summary>The same moment in UTC. A date without a time zone is taken as UTC.</summary>
    public static DateTime AsUtc(this DateTime date) => date.Kind == DateTimeKind.Unspecified
        ? DateTime.SpecifyKind(date, DateTimeKind.Utc)
        : date.ToUniversalTime();

    public static DateTime? AsUtc(this DateTime? date) => date?.AsUtc();

    /// <summary>The time zone with this name, or null.</summary>
    public static TimeZoneInfo? FindTimeZone(string? name) =>
        name != null && TimeZoneInfo.TryFindSystemTimeZoneById(name, out var zone) ? zone : null;

    /// <summary>A moment as a user of this time zone reads it, such as "10/03/2027 à 09:00".</summary>
    public static string ToText(this DateTime date, TimeZoneInfo timeZone) =>
        TimeZoneInfo.ConvertTimeFromUtc(date.AsUtc(), timeZone).ToString("dd/MM/yyyy 'à' HH:mm", CultureInfo.InvariantCulture);

    /// <summary>The moment, in UTC, when the clocks of this time zone show this time, such as the start of a day.</summary>
    public static DateTime ToUtc(this TimeZoneInfo timeZone, DateTime localTime)
    {
        // Where the clock moves forward, some times do not exist: the next one that does is used.
        while (timeZone.IsInvalidTime(localTime))
        {
            localTime = localTime.AddMinutes(30);
        }

        return TimeZoneInfo.ConvertTimeToUtc(localTime, timeZone);
    }
}
