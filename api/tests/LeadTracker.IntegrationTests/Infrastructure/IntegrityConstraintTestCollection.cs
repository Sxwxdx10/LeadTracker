using Xunit;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using LeadTracker.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.Infrastructure;

/// <summary>
/// Collection definition for integrity constraint tests to ensure they run in isolation
/// These tests should not share data with other test collections
/// </summary>
[CollectionDefinition("IntegrityConstraintTests")]
public class IntegrityConstraintTestCollection : ICollectionFixture<IntegrityConstraintTestFixture>
{
}

/// <summary>
/// Test fixture for integrity constraint tests with transaction-based isolation
/// </summary>
public class IntegrityConstraintTestFixture : IAsyncLifetime
{
    public string ConnectionString { get; private set; } = null!;
    public LeadTrackerDbContext Context { get; set; } = null!;
    public IServiceProvider ServiceProvider { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        TestHostEnvironment.EnsureInitialized();
        ConnectionString = await TestPostgres.CreateDatabaseAsync("leadtracker_integrity");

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

    /// <summary>
    /// Start a transaction for test isolation
    /// </summary>
    public async Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction> StartTransactionAsync()
    {
        return await Context.Database.BeginTransactionAsync();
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
