using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.DTOs;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// An AI assistant connected with a user's access key, through the official MCP client.
/// </summary>
public class AssistantTests : TwoOrganizationsTest
{
    public AssistantTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task AKey_IsShownOnceAndStoredAsAHash()
    {
        var created = await CreateKeyAsync(First.Member, "Claude");

        created.Key.Should().StartWith("rly_").And.HaveLength(68).And.EndWith(created.Hint);
        using var client = Fixture.CreateClient(First.Member);
        var list = await client.GetStringAsync("/api/access-keys");
        list.Should().Contain(created.Id.ToString()).And.Contain("Claude").And.NotContain(created.Key);
        await using var context = Fixture.CreateUnfilteredContext();
        (await context.AccessKeys.SingleAsync(key => key.Id == created.Id)).KeyHash.Should().NotContain(created.Key[4..]).And.HaveLength(64);
    }

    [Fact]
    public async Task AColleague_NeitherSeesNorDeletesTheKey()
    {
        var created = await CreateKeyAsync(First.Member, "Claude");
        using var admin = Fixture.CreateClient(First.Admin);

        (await admin.GetStringAsync("/api/access-keys")).Should().Be("[]");
        (await admin.DeleteAsync($"/api/access-keys/{created.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        (await PostToAssistantAsync(created.Key)).Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task ADeletedKey_IsRefusedAtOnce()
    {
        var created = await CreateKeyAsync(First.Member, "Claude");
        (await PostToAssistantAsync(created.Key)).Should().Be(HttpStatusCode.OK);

        using var client = Fixture.CreateClient(First.Member);
        (await client.DeleteAsync($"/api/access-keys/{created.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await PostToAssistantAsync(created.Key)).Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task AKey_StopsWithTheUserOrTheOrganization()
    {
        var first = await CreateKeyAsync(First.Member, "Claude");
        var second = await CreateKeyAsync(Second.Member, "Claude");
        await ChangeAsync(async context =>
        {
            (await context.BusinessUsers.SingleAsync(u => u.Id == First.Member.BusinessUser.Id)).IsActive = false;
            (await context.Organizations.SingleAsync(o => o.Id == Second.Id)).IsActive = false;
            await context.SaveChangesAsync();
        });

        (await PostToAssistantAsync(first.Key)).Should().Be(HttpStatusCode.Unauthorized);
        (await PostToAssistantAsync(second.Key)).Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task AKey_OpensNothingElse()
    {
        var created = await CreateKeyAsync(First.Member, "Claude");
        using var client = Fixture.CreateAnonymousClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", created.Key);

        (await client.GetAsync("/api/leads")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await client.GetAsync("/api/access-keys")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await client.PostAsJsonAsync("/api/access-keys", new { name = "Another" })).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("rly_0000000000000000000000000000000000000000000000000000000000000000")]
    [InlineData("session")]
    public async Task WithoutAValidKey_TheAssistantIsRefused(string? key) =>
        (await PostToAssistantAsync(key == "session" ? First.Member.AccessToken : key)).Should().Be(HttpStatusCode.Unauthorized);

    [Fact]
    public async Task TheKey_TellsWhenItWasLastUsed()
    {
        var created = await CreateKeyAsync(First.Member, "Claude");
        var now = Fixture.Clock.GetUtcNow();
        await PostToAssistantAsync(created.Key);

        using var client = Fixture.CreateClient(First.Member);
        var keys = (await client.GetFromJsonAsync<List<AccessKeyDto>>("/api/access-keys"))!;
        keys.Single(key => key.Id == created.Id).LastUsedAt.Should().BeCloseTo(now.UtcDateTime, TimeSpan.FromSeconds(30));
    }

    [Fact]
    public async Task TheTools_AreTheExpectedOnes()
    {
        await using var assistant = await ConnectAsync(First.Member);

        var tools = await assistant.ListToolsAsync();

        tools.Select(tool => tool.Name).Should().BeEquivalentTo("search_leads", "get_lead", "add_lead", "list_tasks", "add_task");
        tools.Should().OnlyContain(tool => tool.ProtocolTool.Annotations!.DestructiveHint != true);
        assistant.ServerInstructions.Should().Contain("can't contact a lead");
    }

    [Fact]
    public async Task ALead_IsAddedWithItsNextStep()
    {
        await SetTimeZoneAsync("America/Montreal");
        Fixture.Clock.Now = new DateTime(2027, 1, 8, 15, 0, 0, DateTimeKind.Utc); // A Friday
        await using var assistant = await ConnectAsync(First.Member);

        var added = await CallAsync(assistant, "add_lead", new()
        {
            ["firstName"] = "Luc", ["lastName"] = "Tremblay", ["phone"] = "(514) 555-0123", ["notes"] = "Wants a new roof", ["estimatedValue"] = 12000
        });

        await using var context = Fixture.CreateUnfilteredContext();
        var id = added["lead"]!["id"]!.GetValue<Guid>();
        var lead = await context.Leads.SingleAsync(l => l.Id == id);
        lead.Should().BeEquivalentTo(new
        {
            OrganizationId = First.Id, Title = "Luc Tremblay", FirstName = "Luc", LastName = "Tremblay", PhoneNumber = "+15145550123",
            Notes = "Wants a new roof", EstimatedValue = 12000m, StageId = First.Stage.Id, AssignedUserId = First.Member.BusinessUser.Id
        });
        var task = await context.Tasks.SingleAsync(t => t.LeadId == id);
        task.Should().BeEquivalentTo(new { Title = "Relancer Luc Tremblay", Type = "Follow-up", AssignedUserId = First.Member.BusinessUser.Id });
        task.DueDate.Should().BeCloseTo(new DateTime(2027, 1, 12, 5, 0, 0, DateTimeKind.Utc), TimeSpan.FromSeconds(1), "it is due at the end of Monday, in Montreal");
        added["nextStep"]!["due"]!.GetValue<string>().Should().StartWith("2027-01-11T23:59:59").And.EndWith("-05:00");
        Fixture.Emails.Emails.Should().BeEmpty("nothing is ever sent to a lead");
    }

    [Fact]
    public async Task ALeadAlreadyThere_IsAddedAgainOnlyWhenTheUserConfirms()
    {
        await using var assistant = await ConnectAsync(First.Member);
        var same = new Dictionary<string, object?> { ["firstName"] = "Same", ["email"] = First.Lead.Email!.ToUpperInvariant() };

        (await RefusalAsync(assistant, "add_lead", same)).Should().Contain(First.Lead.Id.ToString());
        (await LeadsAsync()).Should().Be(1);

        await CallAsync(assistant, "add_lead", new(same) { ["allowDuplicate"] = true });
        (await LeadsAsync()).Should().Be(2);
    }

    [Fact]
    public async Task ALeadOfAnotherOrganization_IsNoDuplicate()
    {
        await using var assistant = await ConnectAsync(First.Member);

        await CallAsync(assistant, "add_lead", new() { ["firstName"] = "Same", ["email"] = Second.Lead.Email });

        (await LeadsAsync()).Should().Be(2);
    }

    [Theory]
    [InlineData("email", "not an email", "e-mail")]
    [InlineData("phone", "12", "Phone")]
    [InlineData("stage", "No such stage", "First stage")]
    [InlineData("nextStepType", "Fax", "Meeting")]
    [InlineData("firstName", "", "name or a company")]
    public async Task AWrongDetail_IsExplainedAndAddsNothing(string detail, string value, string explanation)
    {
        await using var assistant = await ConnectAsync(First.Member);

        var refusal = await RefusalAsync(assistant, "add_lead", new() { ["firstName"] = "Luc", [detail] = value });

        refusal.Should().Contain(explanation);
        (await LeadsAsync()).Should().Be(1);
    }

    [Fact]
    public async Task ATask_IsPlannedAndListed()
    {
        await SetTimeZoneAsync("America/Montreal");
        Fixture.Clock.Now = new DateTime(2027, 1, 8, 15, 0, 0, DateTimeKind.Utc);
        await using var assistant = await ConnectAsync(First.Member);

        var task = await CallAsync(assistant, "add_task", new()
        {
            ["leadId"] = First.Lead.Id, ["title"] = "Send the quote", ["due"] = "2027-01-08T14:30", ["type"] = "email"
        });

        task["due"]!.GetValue<string>().Should().Be("2027-01-08T14:30:00-05:00");
        task["type"]!.GetValue<string>().Should().Be("Email");
        var due = await CallAsync(assistant, "list_tasks");
        due["today"]!.AsArray().Select(planned => planned!["title"]!.GetValue<string>()).Should().Contain("Send the quote");
        (await CallAsync(assistant, "get_lead", new() { ["leadId"] = First.Lead.Id }))["tasks"]!.ToJsonString().Should().Contain("Send the quote");
    }

    [Fact]
    public async Task NoTool_ReachesAnotherOrganization()
    {
        await using var assistant = await ConnectAsync(First.Member);

        var found = await CallAsync(assistant, "search_leads");
        found["total"]!.GetValue<int>().Should().Be(1);
        found["leads"]![0]!["id"]!.GetValue<Guid>().Should().Be(First.Lead.Id);
        (await CallAsync(assistant, "search_leads", new() { ["text"] = Second.Lead.Email }))["total"]!.GetValue<int>().Should().Be(0);
        (await RefusalAsync(assistant, "search_leads", new() { ["stage"] = Second.Stage.Name })).Should().NotContain("are: " + Second.Stage.Name);
        (await RefusalAsync(assistant, "get_lead", new() { ["leadId"] = Second.Lead.Id })).Should().Contain("No lead has this id");
        (await RefusalAsync(assistant, "add_lead", new() { ["firstName"] = "Luc", ["stage"] = Second.Stage.Name })).Should().Contain("No stage");
        (await RefusalAsync(assistant, "add_task", new() { ["leadId"] = Second.Lead.Id, ["title"] = "Call", ["due"] = "2027-01-08" })).Should().Contain("No lead has this id");
        (await CallAsync(assistant, "list_tasks")).ToJsonString().Should().NotContain(Second.Task.Id.ToString());

        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Tasks.CountAsync(task => task.OrganizationId == Second.Id)).Should().Be(1);
        (await context.Leads.CountAsync(lead => lead.OrganizationId == Second.Id)).Should().Be(1);
    }

    private async Task<CreatedAccessKeyDto> CreateKeyAsync(SeededUser user, string name)
    {
        using var client = Fixture.CreateClient(user);
        var answer = await client.PostAsJsonAsync("/api/access-keys", new { name });
        answer.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await answer.Content.ReadFromJsonAsync<CreatedAccessKeyDto>())!;
    }

    private async Task<McpClient> ConnectAsync(SeededUser user)
    {
        var key = (await CreateKeyAsync(user, "Assistant")).Key;
        var http = Fixture.CreateAnonymousClient();
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", key);
        return await McpClient.CreateAsync(new HttpClientTransport(
            new HttpClientTransportOptions { Endpoint = new Uri(http.BaseAddress!, "/mcp"), TransportMode = HttpTransportMode.StreamableHttp }, http, ownsHttpClient: true));
    }

    private static async Task<JsonNode> CallAsync(McpClient assistant, string tool, Dictionary<string, object?>? arguments = null)
    {
        var (failed, text) = await SendAsync(assistant, tool, arguments);
        failed.Should().BeFalse(text);
        return JsonNode.Parse(text)!;
    }

    private static async Task<string> RefusalAsync(McpClient assistant, string tool, Dictionary<string, object?> arguments)
    {
        var (failed, text) = await SendAsync(assistant, tool, arguments);
        failed.Should().BeTrue(text);
        return text;
    }

    private static async Task<(bool Failed, string Text)> SendAsync(McpClient assistant, string tool, Dictionary<string, object?>? arguments)
    {
        var result = await assistant.CallToolAsync(tool, arguments);
        return (result.IsError == true, string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text)));
    }

    /// <summary>The first request of a connection, without the client library.</summary>
    private async Task<HttpStatusCode> PostToAssistantAsync(string? key)
    {
        using var client = Fixture.CreateAnonymousClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp")
        {
            Content = JsonContent.Create(new { jsonrpc = "2.0", id = 1, method = "tools/list", @params = new { } })
        };
        request.Headers.Accept.ParseAdd("application/json, text/event-stream");
        if (key != null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        }
        return (await client.SendAsync(request)).StatusCode;
    }

    private async Task<int> LeadsAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Leads.CountAsync(lead => lead.OrganizationId == First.Id);
    }

    private Task SetTimeZoneAsync(string timeZone) => ChangeAsync(async context =>
    {
        (await context.Organizations.SingleAsync(o => o.Id == First.Id)).TimeZone = timeZone;
        await context.SaveChangesAsync();
    });
}
