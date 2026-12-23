using Xunit;

namespace LeadTracker.IntegrationTests.Controllers;

/// <summary>
/// Memory measurements use process-wide GC totals, so this collection cannot run
/// in parallel with other integration tests.
/// </summary>
[CollectionDefinition("HangfirePerformance", DisableParallelization = true)]
public class HangfirePerformanceCollection
{
}
