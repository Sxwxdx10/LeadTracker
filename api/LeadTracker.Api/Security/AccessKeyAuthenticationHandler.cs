using System.Security.Claims;
using System.Text.Encodings.Web;
using LeadTracker.Infrastructure.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace LeadTracker.Api.Security;

/// <summary>
/// Signs in an AI assistant as the owner of its access key, without the owner's roles: it can do nothing that takes an administrator.
/// </summary>
public class AccessKeyAuthenticationHandler : AuthenticationHandler<AuthenticationSchemeOptions>
{
    public const string SchemeName = "AccessKey";

    private const string BearerPrefix = "Bearer ";

    private readonly AccessKeyService _keys;

    public AccessKeyAuthenticationHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder, AccessKeyService keys)
        : base(options, logger, encoder)
    {
        _keys = keys;
    }

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString();
        if (!header.StartsWith(BearerPrefix, StringComparison.OrdinalIgnoreCase))
        {
            return AuthenticateResult.NoResult();
        }

        var secret = header[BearerPrefix.Length..].Trim();
        if (!secret.StartsWith(AccessKeyService.Prefix, StringComparison.Ordinal) || await _keys.FindOwnerAsync(secret) is not { } owner)
        {
            return AuthenticateResult.Fail("Unknown access key");
        }

        var identity = new ClaimsIdentity(new[]
        {
            // The same claims as a session, which TenantResolutionMiddleware reads
            new Claim(ClaimTypes.NameIdentifier, owner.IdentityUserId?.ToString() ?? string.Empty),
            new Claim(ClaimTypes.Email, owner.Email),
            new Claim(ClaimTypes.Name, owner.FullName),
            new Claim("user_id", owner.Id.ToString()),
            new Claim("org_id", owner.OrganizationId.ToString())
        }, SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.Headers.WWWAuthenticate = "Bearer";
        return base.HandleChallengeAsync(properties);
    }
}
