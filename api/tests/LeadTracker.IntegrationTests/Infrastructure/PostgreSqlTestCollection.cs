using Xunit;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using LeadTracker.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.Infrastructure;

/// <summary>
/// Collection definition for PostgreSQL tests to ensure they run sequentially
/// </summary>
[CollectionDefinition("PostgreSqlTests")]
public class PostgreSqlTestCollection : ICollectionFixture<PostgreSqlTestFixture>
{
}

/// <summary>
/// Test fixture for PostgreSQL tests with proper container management
/// </summary>
public class PostgreSqlTestFixture : IAsyncLifetime
{
    public string ConnectionString { get; private set; } = null!;
    public LeadTrackerDbContext Context { get; private set; } = null!;
    public IServiceProvider ServiceProvider { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        TestHostEnvironment.EnsureInitialized();
        ConnectionString = await TestPostgres.CreateDatabaseAsync("leadtracker_pg");

        var services = new ServiceCollection();
        services.AddLogging(builder => builder.AddConsole());
        services.AddDbContext<LeadTrackerDbContext>(options =>
        {
            options.UseNpgsql(ConnectionString);
            options.EnableSensitiveDataLogging();
        });
        services.AddScoped<LeadTrackerDbContext>(provider =>
        {
            var options = provider.GetRequiredService<DbContextOptions<LeadTrackerDbContext>>();
            return new LeadTrackerDbContext(options, disableTenantFiltering: true);
        });

        ServiceProvider = services.BuildServiceProvider();
        Context = ServiceProvider.GetRequiredService<LeadTrackerDbContext>();
        await Context.Database.EnsureCreatedAsync();
    }

    public async Task DisposeAsync()
    {
        if (Context != null)
        {
            await Context.DisposeAsync();
        }

        if (ServiceProvider is IDisposable disposable)
        {
            disposable.Dispose();
        }
    }
}
