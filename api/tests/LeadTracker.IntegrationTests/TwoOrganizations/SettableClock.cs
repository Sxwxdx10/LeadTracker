namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>The real time, until a test sets another one.</summary>
public sealed class SettableClock : TimeProvider
{
    public DateTimeOffset? Now { get; set; }

    public override DateTimeOffset GetUtcNow() => Now ?? base.GetUtcNow();
}
