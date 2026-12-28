using FluentAssertions;
using LeadTracker.Api.Hubs;
using LeadTracker.Infrastructure;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>A change made by one person reaches the open boards of their organization, and no other.</summary>
public class LiveBoardTests : PipelineTest
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);

    public LiveBoardTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    public static TheoryData<string> Changes => new() { "move a lead", "add a lead", "edit a lead", "delete a lead", "add a task", "rename a stage", "reorder the stages", "delete a stage" };

    [Theory]
    [MemberData(nameof(Changes))]
    public async Task AChange_ReachesATeammate_AndNotTheOtherOrganization(string change)
    {
        await using var teammate = await OpenBoardAsync(First.Member);
        await using var stranger = await OpenBoardAsync(Second.Member);

        await MakeAsync(change);

        await teammate.Changed.WaitAsync(Wait);
        // Messages arrive in order, so once the stranger has a later one, a stray one would be there too
        await Fixture.Services.GetRequiredService<IHubContext<KanbanHub, IKanbanClient>>().Clients.Group(Second.Id.ToString()).StageDeleted("last");
        await stranger.Marked.WaitAsync(Wait);
        stranger.Count.Should().Be(0);
    }

    [Fact]
    public async Task ATeammateWhoReloadsAtOnce_SeesTheChange()
    {
        await using var teammate = await OpenBoardAsync(First.Member);

        await MakeAsync("reorder the stages");
        await teammate.Changed.WaitAsync(Wait);

        (await GetAsync("/api/kanban/stages")).AsArray().First()!["name"]!.GetValue<string>().Should().Be("Fermé - Perdu");
    }

    [Fact]
    public async Task AChangeInATransaction_IsAnnouncedOnlyOnceCommitted()
    {
        await using var teammate = await OpenBoardAsync(First.Member);
        using var scope = Fixture.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LeadTrackerDbContext>();

        await using (var refused = await context.Database.BeginTransactionAsync())
        {
            await RenameAsync("Refused");
            await refused.RollbackAsync();
        }
        await using var transaction = await context.Database.BeginTransactionAsync();
        await RenameAsync("Kept");
        await Task.Delay(500);
        teammate.Count.Should().Be(0);

        await transaction.CommitAsync();
        await teammate.Changed.WaitAsync(Wait);

        async Task RenameAsync(string title)
        {
            var lead = await context.Leads.IgnoreQueryFilters().SingleAsync(l => l.Id == Leads["Ada"]);
            lead.Title = title;
            await context.SaveChangesAsync();
        }
    }

    private Task MakeAsync(string change) => change switch
    {
        "move a lead" => SendAsync(First.Admin, HttpMethod.Post, "/api/kanban/leads/move", new { leadId = Leads["Ada"], toStageId = Stages["Qualifié"] }),
        "add a lead" => SendAsync(First.Admin, HttpMethod.Post, "/api/leads", new { title = "New", firstName = "Grace", lastName = "Hopper", stageId = Stages["Nouveau"] }),
        "edit a lead" => SendAsync(First.Admin, HttpMethod.Put, $"/api/leads/{Leads["Ada"]}", new { title = "Renamed" }),
        "delete a lead" => SendAsync(First.Admin, HttpMethod.Delete, $"/api/leads/{Leads["Ada"]}"),
        "add a task" => SendAsync(First.Admin, HttpMethod.Post, "/api/tasks", new
        {
            title = "Call", type = "Call", priority = "Medium", dueDate = DateTime.UtcNow.AddDays(1), leadId = Leads["Ada"], assignedUserId = First.Admin.BusinessUser.Id
        }),
        "rename a stage" => SendAsync(First.Admin, HttpMethod.Put, $"/api/kanban/stages/{Stages["Nouveau"]}", new { id = Stages["Nouveau"], name = "Renamed", isActive = true }),
        "reorder the stages" => SendAsync(First.Admin, HttpMethod.Post, "/api/kanban/stages/reorder", new { stageIds = Stages.Values.Reverse() }),
        "delete a stage" => SendAsync(First.Admin, HttpMethod.Delete, $"/api/kanban/stages/{Stages["Négociation"]}"),
        _ => throw new ArgumentOutOfRangeException(nameof(change), change, null)
    };

    private async Task<OpenBoard> OpenBoardAsync(SeededUser user)
    {
        var connection = new HubConnectionBuilder().WithUrl("http://localhost/kanbanhub", options =>
        {
            options.Transports = HttpTransportType.LongPolling;
            options.HttpMessageHandlerFactory = _ => Fixture.CreateHandler();
            options.AccessTokenProvider = () => Task.FromResult<string?>(user.AccessToken);
        }).Build();
        var board = new OpenBoard(connection);
        await connection.StartAsync();
        await connection.InvokeAsync("JoinKanbanRoom", (string?)null);
        return board;
    }

    private sealed class OpenBoard : IAsyncDisposable
    {
        private readonly HubConnection _connection;
        private readonly TaskCompletionSource _changed = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _marked = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _count;

        public OpenBoard(HubConnection connection)
        {
            _connection = connection;
            connection.On("BoardChanged", () =>
            {
                Interlocked.Increment(ref _count);
                _changed.TrySetResult();
            });
            connection.On<string>("StageDeleted", _ => _marked.TrySetResult());
        }

        public Task Changed => _changed.Task;
        public Task Marked => _marked.Task;
        public int Count => Volatile.Read(ref _count);
        public ValueTask DisposeAsync() => _connection.DisposeAsync();
    }
}
