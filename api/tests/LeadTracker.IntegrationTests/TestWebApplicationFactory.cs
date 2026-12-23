using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using LeadTracker.Infrastructure;
using Microsoft.Extensions.Configuration;
using FluentValidation;
using Microsoft.Extensions.Logging;
using LeadTracker.IntegrationTests.Infrastructure;

namespace LeadTracker.IntegrationTests;

/// <summary>
/// Custom WebApplicationFactory for integration tests that disables Hangfire
/// </summary>
public class TestWebApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _connectionString;

    public TestWebApplicationFactory()
    {
        TestHostEnvironment.EnsureInitialized();
        _connectionString = TestPostgres.CreateDatabase("leadtracker_api");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        TestHostEnvironment.EnsureInitialized();

        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((context, config) =>
        {
            config.AddJsonFile("appsettings.Testing.json", optional: true, reloadOnChange: true);

            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Hangfire:EnableDashboard"] = "false",
                ["Hangfire:Enabled"] = "false",
                ["Hangfire:DisableForTesting"] = "true",
                ["Hangfire:UseInMemoryStorage"] = "false",
                ["Hangfire:SkipDatabaseConnection"] = "true",
                ["Environment"] = "Testing",
                ["ConnectionStrings:DefaultConnection"] = _connectionString,
                ["JWT:SecretKey"] = TestHostEnvironment.GetJwtSecret(),
                ["JWT:Issuer"] = "https://leadtracker.local",
                ["JWT:Audience"] = "https://leadtracker.local"
            });
        });

        builder.ConfigureServices(services =>
        {
            var descriptor = services.SingleOrDefault(d => d.ServiceType == typeof(DbContextOptions<LeadTrackerDbContext>));
            if (descriptor != null)
                services.Remove(descriptor);

            services.AddDbContext<LeadTrackerDbContext>(options =>
            {
                options.UseNpgsql(_connectionString);
                options.EnableSensitiveDataLogging();
            });

            services.AddValidatorsFromAssembly(typeof(LeadTracker.Core.Models.RegisterRequest).Assembly);
            services.AddLogging(builder => builder.AddConsole());
        });
    }
}
