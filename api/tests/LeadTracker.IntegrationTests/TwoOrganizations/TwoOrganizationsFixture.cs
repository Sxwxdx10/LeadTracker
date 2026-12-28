using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Hangfire;
using Hangfire.States;
using Hangfire.Storage;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The API on its own PostgreSQL database, built by the real migrations. Token
/// validation, roles, tenant resolution and database access are the real ones; only Hangfire,
/// the mail server, Google Sheets and the transcription service are replaced, by recorders.
/// </summary>
public sealed class TwoOrganizationsFixture : IAsyncLifetime
{
    private readonly Factory _factory = new();

    public IServiceProvider Services => _factory.Services;
    public RecordingBackgroundJobClient Jobs => _factory.Jobs;
    public RecordingEmailService Emails => _factory.Emails;
    public SettableClock Clock => _factory.Clock;
    public FakeGoogleSheets Google => _factory.Google;
    public FakeTranscription Transcription => _factory.Transcription;

    /// <summary>The upload folder given to the API in its settings, removed after the tests.</summary>
    public string UploadFolder => _factory.UploadFolder;

    /// <summary>The organization's attachments really on disk.</summary>
    public string[] AttachmentFiles(SeededOrganization organization)
    {
        var folder = Path.Combine(UploadFolder, organization.Id.ToString());
        return Directory.Exists(folder) ? Directory.GetFiles(folder) : Array.Empty<string>();
    }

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
        if (Directory.Exists(UploadFolder))
        {
            Directory.Delete(UploadFolder, recursive: true);
        }
    }

    public HttpClient CreateAnonymousClient() => _factory.CreateClient();

    public HttpClient CreateClient(SeededUser user)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", user.AccessToken);
        return client;
    }

    /// <summary>Gives a password to a seeded account, which has none.</summary>
    public async Task<string> SetPasswordAsync(SeededUser user)
    {
        await using var scope = Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var password = $"Aa1!{Guid.NewGuid():N}";
        (await users.AddPasswordAsync((await users.FindByIdAsync(user.Account.Id.ToString()))!, password)).Succeeded.Should().BeTrue();
        return password;
    }

    /// <summary>The in-memory way into the API, for clients other than <see cref="HttpClient"/>.</summary>
    public HttpMessageHandler CreateHandler() => _factory.Server.CreateHandler();

    /// <summary>Runs a scheduled job at this time, the way the Hangfire server does.</summary>
    public async Task RunJobAsync<TService>(DateTime time, Func<TService, Task> job) where TService : notnull
    {
        Clock.Now = time;
        await using var scope = Services.CreateAsyncScope();
        await job(scope.ServiceProvider.GetRequiredService<TService>());
    }

    /// <summary>
    /// Runs the jobs that are due, and the ones they add, the way the Hangfire server does: each one in a new scope,
    /// with no signed-in user. A job that fails stops the run and stays in the list, as a job waiting for its retry.
    /// </summary>
    public async Task RunDueJobsAsync()
    {
        while (Jobs.Jobs.FirstOrDefault(IsDue) is { } due)
        {
            await using var scope = Services.CreateAsyncScope();
            var job = InvocationData.SerializeJob(due.Job).DeserializeJob(); // As read back from Hangfire's database
            var service = ActivatorUtilities.GetServiceOrCreateInstance(scope.ServiceProvider, job.Type);
            await (Task)job.Method.Invoke(service, job.Args.ToArray())!;
            Jobs.ChangeState(due.Id, new DeletedState(), null);
        }
    }

    private bool IsDue(RecordedJob job) =>
        job.State is EnqueuedState || (job.State is ScheduledState scheduled && scheduled.EnqueueAt <= Clock.GetUtcNow().UtcDateTime);

    /// <summary>
    /// A context that sees every organization, to check what is really stored.
    /// </summary>
    public LeadTrackerDbContext CreateUnfilteredContext() =>
        new(Services.GetRequiredService<DbContextOptions<LeadTrackerDbContext>>(), disableTenantFiltering: true);

    private sealed class Factory : TestWebApplicationFactory
    {
        public RecordingBackgroundJobClient Jobs { get; } = new();
        public RecordingEmailService Emails { get; } = new();
        public SettableClock Clock { get; } = new();
        public FakeGoogleSheets Google { get; } = new();
        public FakeTranscription Transcription { get; } = new();
        public string UploadFolder { get; } = Path.Combine(Path.GetTempPath(), $"leadtracker-uploads-{Guid.NewGuid():N}");

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            builder.ConfigureAppConfiguration((_, configuration) =>
                configuration.AddInMemoryCollection(new Dictionary<string, string?> { ["FileStorage:LocalPath"] = UploadFolder, ["Transcription:ApiKey"] = "test-key" }));
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IBackgroundJobClient>();
                services.AddSingleton<IBackgroundJobClient>(Jobs);
                services.RemoveAll<IEmailService>();
                services.AddSingleton<IEmailService>(Emails);
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(Clock);
                services.AddHttpClient(nameof(ILeadImportService))
                    .ConfigurePrimaryHttpMessageHandler(() => Google)
                    .SetHandlerLifetime(Timeout.InfiniteTimeSpan);
                services.AddHttpClient(nameof(ITranscriptionService))
                    .ConfigurePrimaryHttpMessageHandler(() => Transcription)
                    .SetHandlerLifetime(Timeout.InfiniteTimeSpan);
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
/// empty job and email records and the real time, so a test may change or delete anything it was given.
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

    public virtual async Task InitializeAsync()
    {
        First = await OrganizationSeeder.CreateAsync(Fixture.Services, "First");
        Second = await OrganizationSeeder.CreateAsync(Fixture.Services, "Second");
        Fixture.Jobs.Clear();
        Fixture.Emails.Clear();
        Fixture.Clock.Now = null;
        Fixture.Google.Clear();
        Fixture.Transcription.Clear();
    }

    public Task DisposeAsync() => Task.CompletedTask;

    /// <summary>Saves a task the way the web app does: the whole task, with a change.</summary>
    protected async Task EditAsync(Guid id, Action<JsonObject> change, SeededUser? by = null)
    {
        using var client = Fixture.CreateClient(by ?? First.Admin);
        var body = (await client.GetFromJsonAsync<JsonObject>($"/api/tasks/{id}"))!;
        change(body);
        var answer = await client.PutAsJsonAsync($"/api/tasks/{id}", body);
        answer.StatusCode.Should().Be(HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
    }

    protected async Task ChangeAsync(Func<LeadTrackerDbContext, Task> change)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        await change(context);
    }

    /// <summary>
    /// Starts the actions while another transaction changes the task: they wait for it, and go on once the change is stored.
    /// </summary>
    protected async Task RunDuringAChangeAsync(Func<LeadTrackerDbContext, Task> change, params Func<Task>[] actions)
    {
        Task[] running;
        await using (var context = Fixture.CreateUnfilteredContext())
        await using (var activity = Fixture.CreateUnfilteredContext()) // A transaction sees the same activity until its end
        {
            await using var transaction = await context.Database.BeginTransactionAsync();
            await change(context);
            running = actions.Select(action => action()).ToArray();
            for (var waiting = 0; waiting < running.Length; await Task.Delay(20))
            {
                running.Should().NotContain(action => action.IsCompleted, "every action waits for the change");
                waiting = await activity.Database.SqlQuery<int>(
                    $"SELECT count(*)::int AS \"Value\" FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'").SingleAsync();
            }
            await transaction.CommitAsync();
        }
        await Task.WhenAll(running);
    }
}
