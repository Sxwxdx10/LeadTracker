using System.Runtime.CompilerServices;

namespace LeadTracker.IntegrationTests.Infrastructure;

internal static class IntegrationTestModuleInitializer
{
    [ModuleInitializer]
    internal static void Initialize()
    {
        TestHostEnvironment.EnsureInitialized();
    }
}
