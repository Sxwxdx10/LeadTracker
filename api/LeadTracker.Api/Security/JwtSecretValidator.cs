namespace LeadTracker.Api.Security;

/// <summary>
/// Validates JWT signing secrets at startup so production never boots with a missing,
/// short, or committed placeholder key.
/// </summary>
public static class JwtSecretValidator
{
    public const int MinimumLength = 32;

    private static readonly string[] PlaceholderMarkers =
    {
        "your-super-secret-jwt-key",
        "change-this-in-production",
        "changeme",
        "placeholder",
        "minimum-32-characters-long"
    };

    public static string Validate(string? secretKey, IHostEnvironment environment)
    {
        if (string.IsNullOrWhiteSpace(secretKey))
        {
            throw new InvalidOperationException(
                "JWT SecretKey is required. Set JWT__SecretKey (or JWT:SecretKey) to a unique value of at least 32 characters.");
        }

        if (secretKey.Length < MinimumLength)
        {
            throw new InvalidOperationException(
                $"JWT SecretKey must be at least {MinimumLength} characters.");
        }

        var isDevelopmentLike = environment.IsDevelopment()
            || environment.IsEnvironment("Testing")
            || environment.IsEnvironment("Test");

        if (!isDevelopmentLike && IsPlaceholder(secretKey))
        {
            throw new InvalidOperationException(
                "JWT SecretKey is a placeholder/default value and cannot be used outside Development. Set a unique JWT__SecretKey.");
        }

        return secretKey;
    }

    public static bool IsPlaceholder(string secretKey)
    {
        return PlaceholderMarkers.Any(marker =>
            secretKey.Contains(marker, StringComparison.OrdinalIgnoreCase));
    }
}
