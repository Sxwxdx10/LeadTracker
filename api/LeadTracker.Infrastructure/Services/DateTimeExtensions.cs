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

    /// <summary>The moment, in UTC, when a day starts in this time zone.</summary>
    public static DateTime StartOfDay(this TimeZoneInfo timeZone, DateTime day)
    {
        // Where the clock moves forward at midnight, the day starts later.
        while (timeZone.IsInvalidTime(day))
        {
            day = day.AddMinutes(30);
        }

        return TimeZoneInfo.ConvertTimeToUtc(day, timeZone);
    }
}
