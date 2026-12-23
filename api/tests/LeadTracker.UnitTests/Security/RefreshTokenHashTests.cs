using LeadTracker.Infrastructure.Services;
using Xunit;

namespace LeadTracker.UnitTests.Security;

public class RefreshTokenHashTests
{
    [Fact]
    public void HashRefreshToken_IsDeterministicAndDoesNotReturnRawToken()
    {
        const string token = "raw-refresh-token-value";
        var hash1 = AuthService.HashRefreshToken(token);
        var hash2 = AuthService.HashRefreshToken(token);

        Assert.Equal(hash1, hash2);
        Assert.NotEqual(token, hash1);
        Assert.Equal(64, hash1.Length);
    }
}
