using System.Security.Cryptography;

namespace LeadTracker.IntegrationTests.Infrastructure;

/// <summary>
/// Ensures integration hosts boot in the Testing environment with a runtime JWT key.
/// </summary>
public static class TestHostEnvironment
{
    public static void EnsureInitialized()
    {
        Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Testing");
        Environment.SetEnvironmentVariable("DOTNET_ENVIRONMENT", "Testing");
        Environment.SetEnvironmentVariable("DISABLE_HANGFIRE", "true");

        var existing = Environment.GetEnvironmentVariable("JWT__SecretKey");
        if (string.IsNullOrWhiteSpace(existing) || existing.Length < 32)
        {
            Environment.SetEnvironmentVariable(
                "JWT__SecretKey",
                Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)));
        }
    }

    public static string GetJwtSecret()
    {
        EnsureInitialized();
        return Environment.GetEnvironmentVariable("JWT__SecretKey")!;
    }
}
