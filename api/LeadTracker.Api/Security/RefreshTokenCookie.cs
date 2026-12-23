namespace LeadTracker.Api.Security;

public static class RefreshTokenCookie
{
    public const string CookieName = "refreshToken";

    public static void Set(HttpResponse response, IHostEnvironment environment, string token, int expiryDays)
    {
        response.Cookies.Append(CookieName, token, CreateOptions(environment, DateTimeOffset.UtcNow.AddDays(expiryDays)));
    }

    public static void Clear(HttpResponse response, IHostEnvironment environment)
    {
        response.Cookies.Delete(CookieName, CreateOptions(environment, DateTimeOffset.UnixEpoch));
    }

    public static string? Read(HttpRequest request)
    {
        return request.Cookies.TryGetValue(CookieName, out var value) ? value : null;
    }

    private static CookieOptions CreateOptions(IHostEnvironment environment, DateTimeOffset expires)
    {
        var isDevelopmentLike = environment.IsDevelopment()
            || environment.IsEnvironment("Testing")
            || environment.IsEnvironment("Test");

        return new CookieOptions
        {
            HttpOnly = true,
            Secure = !isDevelopmentLike,
            SameSite = SameSiteMode.Lax,
            Path = "/api/auth",
            Expires = expires,
            IsEssential = true
        };
    }
}
