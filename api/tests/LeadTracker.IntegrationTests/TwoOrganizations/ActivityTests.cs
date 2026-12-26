using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Calls, emails, meetings and notes on a lead. The seeded activity is the member's, a planned note with no date.
/// What another organization may see of them is checked in <see cref="IsolationCases"/>.
/// </summary>
public class ActivityTests : TwoOrganizationsTest
{
    public ActivityTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task Activity_IsStoredAsSent_ForTheSignedInUser()
    {
        using var client = Fixture.CreateClient(First.Admin);

        var created = await SendAsync(client, HttpMethod.Post, "", new
        {
            title = "Demo", description = "Show the board", type = "Meeting", scheduledAt = "2027-03-01T09:30:00-05:00", location = "Office", leadId = First.Lead.Id
        }, HttpStatusCode.Created);

        var stored = await GetAsync(client, Text(created, "id"));
        foreach (var activity in new[] { created, stored })
        {
            Text(activity, "title").Should().Be("Demo");
            Text(activity, "description").Should().Be("Show the board");
            Text(activity, "type").Should().Be("Meeting");
            Text(activity, "status").Should().Be("Planned");
            Text(activity, "location").Should().Be("Office");
            Date(activity, "scheduledAt").Should().Be(new DateTime(2027, 3, 1, 14, 30, 0, DateTimeKind.Utc));
            Text(activity, "userId").Should().Be(First.Admin.BusinessUser.Id.ToString());
            Text(activity, "userName").Should().Be(First.Admin.BusinessUser.FullName);
            Text(activity, "leadTitle").Should().Be(First.Lead.Title);
        }
    }

    [Fact]
    public async Task CompletingAnActivity_KeepsItsOutcomeAndDuration()
    {
        using var client = Fixture.CreateClient(First.Member);

        var completed = await CompleteAsync(client, new { outcome = "Wants a quote", durationMinutes = 25 });
        var completedAt = Date(completed, "completedAt");
        completedAt.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
        Check(await GetAsync(client, First.Activity.Id), "Wants a quote", 25);

        // A second click, with nothing to add, changes nothing.
        Check(await CompleteAsync(client, new { }), "Wants a quote", 25);
        Check(await CompleteAsync(client, null), "Wants a quote", 25);

        // Something new to say replaces only that.
        Check(await CompleteAsync(client, new { durationMinutes = 40 }), "Wants a quote", 40);

        void Check(JsonNode activity, string outcome, int minutes)
        {
            Text(activity, "status").Should().Be("Completed");
            activity["isCompleted"]!.GetValue<bool>().Should().BeTrue();
            Text(activity, "outcome").Should().Be(outcome);
            activity["durationMinutes"]!.GetValue<int>().Should().Be(minutes);
            Date(activity, "completedAt").Should().BeCloseTo(completedAt, TimeSpan.FromMilliseconds(1));
        }
    }

    [Fact]
    public async Task ChangingTheStatus_KeepsTheCompletionDateInStep()
    {
        using var client = Fixture.CreateClient(First.Member);

        var completed = await UpdateAsync(client, "Completed");
        Date(completed, "completedAt").Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));

        var reopened = await UpdateAsync(client, "Planned");
        reopened["completedAt"].Should().BeNull();
        reopened["isCompleted"]!.GetValue<bool>().Should().BeFalse();
    }

    public static TheoryData<string, object> WrongValues => new()
    {
        { "POST", new { title = "Call", type = "Unknown" } },
        { "POST", new { title = "", type = "Call" } },
        { "PUT", new { title = "Call", type = "Unknown", status = "Planned" } },
        { "PUT", new { title = "Call", type = "Call", status = "Unknown" } },
        { "PUT", new { title = "Call", type = "Call", status = "Completed", durationMinutes = -1 } },
        { "complete", new { durationMinutes = -1 } },
        { "complete", new { outcome = new string('a', 2001) } }
    };

    [Theory]
    [MemberData(nameof(WrongValues))]
    public async Task WrongValue_IsRefusedAndChangesNothing(string call, object body)
    {
        using var client = Fixture.CreateClient(First.Member);
        var before = (await client.GetFromJsonAsync<JsonNode>("/api/activities"))!.ToJsonString();

        var (method, path) = call switch
        {
            "POST" => (HttpMethod.Post, ""),
            "PUT" => (HttpMethod.Put, $"/{First.Activity.Id}"),
            _ => (HttpMethod.Post, $"/{First.Activity.Id}/complete")
        };
        await SendAsync(client, method, path, body, HttpStatusCode.BadRequest);

        (await client.GetFromJsonAsync<JsonNode>("/api/activities"))!.ToJsonString().Should().Be(before);
    }

    [Fact]
    public async Task LeadActivities_AreInTheOrderTheyHappen_NewestFirst()
    {
        using var client = Fixture.CreateClient(First.Member);
        var planned = await AddAsync(client, "Planned next week", DateTime.UtcNow.AddDays(7));
        var past = await AddAsync(client, "Last week", DateTime.UtcNow.AddDays(-7));
        var done = await AddAsync(client, "Planned for next month, done today", DateTime.UtcNow.AddDays(30));
        await SendAsync(client, HttpMethod.Post, $"/{done}/complete", new { });

        var activities = (await client.GetFromJsonAsync<JsonArray>($"/api/activities/lead/{First.Lead.Id}"))!;

        activities.Select(activity => Text(activity!, "id"))
            .Should().Equal(planned, done, First.Activity.Id.ToString(), past);
    }

    [Fact]
    public async Task Activities_AreFilteredByTypeStatusAndDate()
    {
        using var client = Fixture.CreateClient(First.Member);
        var call = await AddAsync(client, "Call Ada", new DateTime(2027, 3, 1, 14, 0, 0, DateTimeKind.Utc), "Call");
        var meeting = await AddAsync(client, "Meet Ada", new DateTime(2027, 4, 1, 14, 0, 0, DateTimeKind.Utc), "Meeting");
        await SendAsync(client, HttpMethod.Post, $"/{meeting}/complete", new { outcome = "Signed" });

        (await FindAsync("type=Call")).Should().Equal(call);
        (await FindAsync("status=Completed")).Should().Equal(meeting);
        (await FindAsync("searchTerm=SIGNED")).Should().Equal(meeting);
        (await FindAsync("scheduledFrom=2027-02-01&scheduledTo=2027-03-15")).Should().Equal(call);
        (await FindAsync("scheduledFrom=2027-02-01&sortDirection=asc")).Should().Equal(call, meeting);
        (await FindAsync($"userId={First.Admin.BusinessUser.Id}")).Should().BeEmpty();

        async Task<IEnumerable<string>> FindAsync(string query) =>
            (await client.GetFromJsonAsync<JsonNode>($"/api/activities?{query}"))!["data"]!.AsArray().Select(activity => Text(activity!, "id"));
    }

    [Fact]
    public async Task DeletedActivity_IsGone()
    {
        using var client = Fixture.CreateClient(First.Member);
        await SendAsync(client, HttpMethod.Delete, $"/{First.Activity.Id}", null, HttpStatusCode.NoContent);
        await SendAsync(client, HttpMethod.Get, $"/{First.Activity.Id}", null, HttpStatusCode.NotFound);
        (await client.GetFromJsonAsync<JsonArray>("/api/activities/my-activities"))!.Should().BeEmpty();
    }

    private static string Text(JsonNode activity, string field) => activity[field]!.GetValue<string>();

    private static DateTime Date(JsonNode activity, string field) => activity[field]!.GetValue<DateTime>().ToUniversalTime();

    private static Task<JsonNode> GetAsync(HttpClient client, object id) => SendAsync(client, HttpMethod.Get, $"/{id}", null);

    private Task<JsonNode> CompleteAsync(HttpClient client, object? body) =>
        SendAsync(client, HttpMethod.Post, $"/{First.Activity.Id}/complete", body);

    private Task<JsonNode> UpdateAsync(HttpClient client, string status) =>
        SendAsync(client, HttpMethod.Put, $"/{First.Activity.Id}", new { title = "Call", type = "Call", status, leadId = First.Lead.Id });

    private async Task<string> AddAsync(HttpClient client, string title, DateTime scheduledAt, string type = "Note") =>
        Text(await SendAsync(client, HttpMethod.Post, "", new { title, type, scheduledAt, leadId = First.Lead.Id }, HttpStatusCode.Created), "id");

    private static async Task<JsonNode> SendAsync(HttpClient client, HttpMethod method, string path, object? body, HttpStatusCode expected = HttpStatusCode.OK)
    {
        using var request = new HttpRequestMessage(method, $"/api/activities{path}");
        if (body != null)
        {
            request.Content = JsonContent.Create(body);
        }
        using var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(expected, text);
        return text.Length == 0 ? new JsonObject() : JsonNode.Parse(text)!;
    }
}
