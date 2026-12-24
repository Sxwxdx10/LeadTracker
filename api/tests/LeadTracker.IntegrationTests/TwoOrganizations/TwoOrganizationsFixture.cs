using System.Net.Http.Headers;
using Hangfire;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The API on its own PostgreSQL database, built by the real migrations. Token
/// validation, roles, tenant resolution and database access are the real ones; only Hangfire and
/// the mail server are replaced, by recorders.
/// </summary>
public sealed class TwoOrganizationsFixture : IAsyncLifetime
{
    private readonly Factory _factory = new();

    public IServiceProvider Services => _factory.Services;
    public RecordingBackgroundJobClient Jobs => _factory.Jobs;
    public RecordingEmailService Emails => _factory.Emails;

    public async Task InitializeAsync()
    {
        await using (var context = CreateUnfilteredContext())
        {
            await context.Database.MigrateAsync();
        }

        await OrganizationSeeder.CreateRolesAsync(Services);
    }

    public async Task DisposeAsync()
    {
        await using (var context = CreateUnfilteredContext())
        {
            await context.Database.EnsureDeletedAsync();
        }

        await _factory.DisposeAsync();
    }

    public HttpClient CreateClient(SeededUser user)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", user.AccessToken);
        return client;
    }

    /// <summary>The in-memory way into the API, for clients other than <see cref="HttpClient"/>.</summary>
    public HttpMessageHandler CreateHandler() => _factory.Server.CreateHandler();

    /// <summary>
    /// A context that sees every organization, to check what is really stored.
    /// </summary>
    public LeadTrackerDbContext CreateUnfilteredContext() =>
        new(Services.GetRequiredService<DbContextOptions<LeadTrackerDbContext>>(), disableTenantFiltering: true);

    private sealed class Factory : TestWebApplicationFactory
    {
        public RecordingBackgroundJobClient Jobs { get; } = new();
        public RecordingEmailService Emails { get; } = new();

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IBackgroundJobClient>();
                services.AddSingleton<IBackgroundJobClient>(Jobs);
                services.RemoveAll<IEmailService>();
                services.AddSingleton<IEmailService>(Emails);
            });
        }
    }
}

[CollectionDefinition(Name)]
public sealed class TwoOrganizationsCollection : ICollectionFixture<TwoOrganizationsFixture>
{
    public const string Name = "TwoOrganizations";
}

/// <summary>
/// Base class for API tests. The database is shared, but every test gets two new organizations
/// and empty job and email records, so a test may change or delete anything it was given.
/// </summary>
[Collection(TwoOrganizationsCollection.Name)]
public abstract class TwoOrganizationsTest : IAsyncLifetime
{
    protected TwoOrganizationsTest(TwoOrganizationsFixture fixture)
    {
        Fixture = fixture;
    }

    protected TwoOrganizationsFixture Fixture { get; }
    protected SeededOrganization First { get; private set; } = null!;
    protected SeededOrganization Second { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        First = await OrganizationSeeder.CreateAsync(Fixture.Services, "First");
        Second = await OrganizationSeeder.CreateAsync(Fixture.Services, "Second");
        Fixture.Jobs.Clear();
        Fixture.Emails.Clear();
    }

    public Task DisposeAsync() => Task.CompletedTask;
}
