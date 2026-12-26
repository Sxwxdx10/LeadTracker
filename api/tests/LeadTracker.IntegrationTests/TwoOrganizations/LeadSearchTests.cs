using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The search box of the leads page: the suggestions, and the leads found once one is chosen.
/// </summary>
public class LeadSearchTests : TwoOrganizationsTest
{
    public LeadSearchTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Theory]
    [InlineData("ada", "name:Ada Lovelace:1;email:Ada@Engine.test:1")]
    [InlineData("LOVE", "name:Ada Lovelace:1")]
    [InlineData("ada love", "name:Ada Lovelace:1")]
    [InlineData("  ada  ", "name:Ada Lovelace:1;email:Ada@Engine.test:1")]
    [InlineData(" a ", "")]
    [InlineData("ADA@", "email:Ada@Engine.test:1")]
    [InlineData("analytical", "company:Analytical Engines:2")]
    [InlineData("grace", "name:Grace:1")]
    [InlineData("100%", "company:100% Local:1")]
    [InlineData("a_a", "")]
    [InlineData("a", "")]
    public async Task Suggestions_AreTheValuesThatContainTheText_WhateverTheCapitals(string query, string expected)
    {
        await AddLeadsAsync();

        (await SuggestAsync(query)).Should().Equal(expected.Length == 0 ? Array.Empty<string>() : expected.Split(';'));
    }

    [Fact]
    public async Task Suggestions_PutTheMostCommonFirst_AndKeepToTheLimit()
    {
        for (var copy = 0; copy < 12; copy++)
        {
            await AddLeadAsync("Zed", $"Number {copy:00}", company: "Zed Common");
        }

        (await SuggestAsync("zed", 3)).Should().Equal("company:Zed Common:12", "name:Zed Number 00:1", "name:Zed Number 01:1");
    }

    [Theory]
    [InlineData("ada lovelace", 1)]
    [InlineData("ada@engine.test", 1)]
    [InlineData("a LEAD", 3)]
    [InlineData("analytical engines", 2)]
    [InlineData("secret note", 1)]
    [InlineData("grace", 1)]
    [InlineData("100%", 1)]
    [InlineData("nobody", 0)]
    public async Task Search_FindsTheLeadsOfASuggestion_WhateverTheCapitals(string query, int count)
    {
        await AddLeadsAsync();
        using var client = Fixture.CreateClient(First.Member);

        var found = (await client.GetFromJsonAsync<JsonNode>($"/api/leads?searchTerm={Uri.EscapeDataString(query)}"))!;

        found["totalCount"]!.GetValue<int>().Should().Be(count);
    }

    [Theory]
    [InlineData("Qualified", "Qualified")]
    [InlineData("Won", "Open")] // No longer in a won or lost stage
    [InlineData("Lost", "Open")]
    public async Task MovingALeadToAnotherStage_KeepsEverythingElse(string status, string expected)
    {
        using var client = Fixture.CreateClient(First.Member);
        var id = await AddLeadAsync("Ada", "Lovelace", company: "Analytical Engines");
        using var admin = Fixture.CreateClient(First.Admin);
        var stage = await PostAsync(admin, "/api/stages", new { name = "Second stage" });
        var full = (await client.GetFromJsonAsync<JsonObject>($"/api/leads/{id}"))!;
        full["probability"] = 80;
        full["status"] = status;
        (await client.PutAsJsonAsync($"/api/leads/{id}", full)).StatusCode.Should().Be(HttpStatusCode.OK);
        var before = (await client.GetFromJsonAsync<JsonObject>($"/api/leads/{id}"))!;

        (await client.PutAsJsonAsync($"/api/leads/{id}", new { title = "A lead", stageId = stage })).StatusCode.Should().Be(HttpStatusCode.OK);

        var after = (await client.GetFromJsonAsync<JsonObject>($"/api/leads/{id}"))!;
        after["stageId"]!.GetValue<Guid>().Should().Be(stage);
        after["probability"]!.GetValue<int>().Should().Be(80);
        after["status"]!.GetValue<string>().Should().Be(expected);
        foreach (var field in before.Select(field => field.Key).Except(new[] { "stageId", "stageName", "stage", "stageColor", "stageOrder", "status", "updatedAt" }))
        {
            (after[field]?.ToJsonString()).Should().Be(before[field]?.ToJsonString(), field);
        }
    }

    private async Task AddLeadsAsync()
    {
        await AddLeadAsync("Ada", "Lovelace", "Ada@Engine.test", "Analytical Engines", "A Secret Note");
        await AddLeadAsync("Charles", "Babbage", "charles@engine.test", "Analytical Engines");
        await AddLeadAsync("Grace", null, null, "100% Local");
        using var other = Fixture.CreateClient(Second.Member);
        await PostAsync(other, "/api/leads", new { title = "Ada", firstName = "Ada", lastName = "Lovelace", company = "Analytical Engines", stageId = Second.Stage.Id });
    }

    private async Task<Guid> AddLeadAsync(string firstName, string? lastName, string? email = null, string? company = null, string? notes = null)
    {
        using var client = Fixture.CreateClient(First.Member);
        return await PostAsync(client, "/api/leads", new { title = "A lead", firstName, lastName, email, company, notes, stageId = First.Stage.Id });
    }

    private static async Task<Guid> PostAsync(HttpClient client, string path, object body)
    {
        var response = await client.PostAsJsonAsync(path, body);
        response.IsSuccessStatusCode.Should().BeTrue(await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!["id"]!.GetValue<Guid>();
    }

    private async Task<IEnumerable<string>> SuggestAsync(string query, int limit = 10)
    {
        using var client = Fixture.CreateClient(First.Member);
        var suggestions = await client.GetFromJsonAsync<JsonArray>($"/api/leads/search-suggestions?query={Uri.EscapeDataString(query)}&limit={limit}");
        return suggestions!.Select(suggestion => $"{suggestion!["type"]}:{suggestion["text"]}:{suggestion["count"]}");
    }
}
