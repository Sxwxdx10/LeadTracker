using LeadTracker.Api.Security;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace LeadTracker.UnitTests.Security;

public class JwtSecretValidatorTests
{
    [Fact]
    public void Validate_RejectsMissingSecret()
    {
        var env = new StubHostEnvironment("Production");
        Assert.Throws<InvalidOperationException>(() => JwtSecretValidator.Validate("", env));
    }

    [Fact]
    public void Validate_RejectsShortSecret()
    {
        var env = new StubHostEnvironment("Production");
        Assert.Throws<InvalidOperationException>(() => JwtSecretValidator.Validate("too-short", env));
    }

    [Fact]
    public void Validate_RejectsPlaceholderOutsideDevelopment()
    {
        var env = new StubHostEnvironment("Production");
        Assert.Throws<InvalidOperationException>(() =>
            JwtSecretValidator.Validate("change-this-in-production-placeholder-key-32", env));
    }

    [Fact]
    public void Validate_AllowsStrongSecretInProduction()
    {
        var env = new StubHostEnvironment("Production");
        var secret = JwtSecretValidator.Validate("prod-unique-signing-key-32chars!!", env);
        Assert.Equal("prod-unique-signing-key-32chars!!", secret);
    }

    [Fact]
    public void Validate_AllowsDevelopmentPlaceholder()
    {
        var env = new StubHostEnvironment("Development");
        var secret = JwtSecretValidator.Validate("development-secret-key-change-this-in-production-minimum-32-chars", env);
        Assert.False(string.IsNullOrWhiteSpace(secret));
    }

    private sealed class StubHostEnvironment : IHostEnvironment
    {
        public StubHostEnvironment(string environmentName)
        {
            EnvironmentName = environmentName;
        }

        public string EnvironmentName { get; set; }
        public string ApplicationName { get; set; } = "LeadTracker.Tests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
