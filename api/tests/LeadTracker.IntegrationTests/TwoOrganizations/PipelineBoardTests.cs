using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The Kanban board: its totals, its stages and the leads moved on it. Deleting a stage is in <see cref="StageDeletionTests"/>.
/// </summary>
public class PipelineBoardTests : PipelineTest
{
    public PipelineBoardTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    /// <summary>name:order:leads:value:value weighted by the probability</summary>
    private static readonly string[] CountedStages =
    {
        "First stage:1:1:1000:500",
        "Nouveau:2:1:2000:200",
        "Qualifié:3:1:3000:1200",
        "Proposition:4:1:0:0",
        "Négociation:5:0:0:0",
        "Fermé - Gagné:6:2:6500.5:6500.5",
        "Fermé - Perdu:7:1:800:0"
    };

    [Fact]
    public async Task Stages_CountTheirLeads()
    {
        Totals(await GetAsync("/api/kanban/stages")).Should().Equal(CountedStages);
    }

    [Fact]
    public async Task Board_ShowsEveryLeadInItsStage_WithTheSameTotals()
    {
        var board = await GetAsync("/api/kanban/board");

        Totals(board["columns"]!).Should().Equal(CountedStages);
        board["leads"]!.AsArray().Select(lead => (lead!["id"]!.GetValue<Guid>(), lead["stageId"]!.GetValue<Guid>())).Should().BeEquivalentTo(new[]
        {
            (Leads["First"], Stages["First stage"]), (Leads["Ada"], Stages["Nouveau"]), (Leads["Bob"], Stages["Qualifié"]),
            (Leads["Cleo"], Stages["Proposition"]), (Leads["Dan"], Stages["Fermé - Gagné"]), (Leads["Eve"], Stages["Fermé - Gagné"]),
            (Leads["Finn"], Stages["Fermé - Perdu"])
        });
        CheckMetrics(board["metrics"]!);
    }

    [Fact]
    public async Task Metrics_MatchTheLeads()
    {
        CheckMetrics(await GetAsync("/api/kanban/metrics"));
    }

    [Fact]
    public async Task LeadStats_ShownAboveTheBoard_MatchTheLeads()
    {
        var stats = await GetAsync("/api/leads/stats");

        CheckMetrics(stats, "winRate");
        stats["conversionRate"]!.GetValue<double>().Should().BeApproximately(100 * 2 / 7.0, 0.001);
        stats["inProgressLeads"]!.GetValue<int>().Should().Be(1);
    }

    [Theory]
    [InlineData("Ada", "Qualifié", "Qualified")]
    [InlineData("Ada", "Proposition", "InProgress")]
    [InlineData("Ada", "Négociation", "InProgress")]
    [InlineData("Ada", "Fermé - Gagné", "Won")]
    [InlineData("Ada", "Fermé - Perdu", "Lost")]
    [InlineData("Dan", "Nouveau", "Open")]
    [InlineData("Dan", "First stage", "Open")] // The organization's own stage: no longer won
    [InlineData("Bob", "First stage", "Qualified")] // And nothing to change here
    public async Task MovingALead_ChangesItsStageAndItsStatus(string lead, string stage, string status)
    {
        var moved = await SendAsync(First.Member, HttpMethod.Post, "/api/kanban/leads/move", new { leadId = Leads[lead], toStageId = Stages[stage] });

        moved!["status"]!.GetValue<string>().Should().Be(status);
        var stored = await GetAsync($"/api/leads/{Leads[lead]}");
        stored["stageId"]!.GetValue<Guid>().Should().Be(Stages[stage]);
        stored["status"]!.GetValue<string>().Should().Be(status);
        Totals(await GetAsync("/api/kanban/stages")).Should().NotEqual(CountedStages);
    }

    [Theory]
    [InlineData("Ada", "Won", "Fermé - Gagné")]
    [InlineData("Ada", "Lost", "Fermé - Perdu")]
    [InlineData("Ada", "Qualified", "Qualifié")]
    [InlineData("Dan", "Lost", "Fermé - Perdu")]
    [InlineData("Dan", "Open", "Nouveau")]
    public async Task ChangingTheStatusOfALead_MovesItToTheMatchingStage(string lead, string status, string stage)
    {
        await SendAsync(First.Member, HttpMethod.Put, $"/api/leads/{Leads[lead]}", new { title = "Edited", status });

        var stored = await GetAsync($"/api/leads/{Leads[lead]}");
        stored["status"]!.GetValue<string>().Should().Be(status);
        stored["stageId"]!.GetValue<Guid>().Should().Be(Stages[stage]);
    }

    [Theory]
    [InlineData("Fermé - Gagné", "Won")]
    [InlineData("Qualifié", "Qualified")]
    [InlineData("First stage", "Open")]
    public async Task ANewLead_HasTheStatusOfItsStage(string stage, string status)
    {
        var created = await SendAsync(First.Member, HttpMethod.Post, "/api/leads", new { title = "New", stageId = Stages[stage] });

        created!["status"]!.GetValue<string>().Should().Be(status);
    }

    [Fact]
    public async Task ReorderedStages_AreStoredAndShownInTheirNewOrder()
    {
        var order = new[] { "Fermé - Perdu", "Nouveau", "First stage", "Fermé - Gagné", "Négociation", "Qualifié", "Proposition" };

        await SendAsync(First.Admin, HttpMethod.Post, "/api/kanban/stages/reorder", new { stageIds = order.Select(name => Stages[name]) });

        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Stages.Where(stage => stage.OrganizationId == First.Id).OrderBy(stage => stage.Order).Select(stage => $"{stage.Name}:{stage.Order}").ToListAsync())
            .Should().Equal(order.Select((name, index) => $"{name}:{index + 1}"));
        Names(await GetAsync("/api/kanban/stages")).Should().Equal(order);
        Names(await GetAsync("/api/stages")).Should().Equal(order);
        (await GetAsync("/api/analytics/funnel")).AsArray().Select(stage => stage!["stage"]!.GetValue<string>()).Should().Equal(order);
    }

    [Theory]
    [InlineData("/api/kanban/stages")]
    [InlineData("/api/stages")]
    public async Task ANewStage_ComesLast_AndIsRead_AndChanged(string path)
    {
        var id = (await SendAsync(First.Admin, HttpMethod.Post, path, new { name = "Signature", description = "Contract sent", color = "#112233" }))!["id"]!.GetValue<Guid>();

        Check(await GetAsync($"/api/stages/{id}"), "Signature", "Contract sent", "#112233", 8);
        Check((await GetAsync("/api/kanban/stages")).AsArray().Last()!, "Signature", "Contract sent", "#112233", 8);

        await SendAsync(First.Admin, HttpMethod.Put, $"{path}/{id}", new { name = "Signed", description = "Contract back", color = "#445566", isActive = true });

        Check(await GetAsync($"/api/stages/{id}"), "Signed", "Contract back", "#445566", 8);

        static void Check(JsonNode stage, string name, string description, string color, int order)
        {
            stage["name"]!.GetValue<string>().Should().Be(name);
            stage["description"]!.GetValue<string>().Should().Be(description);
            stage["color"]!.GetValue<string>().Should().Be(color);
            stage["order"]!.GetValue<int>().Should().Be(order);
        }
    }

    [Fact]
    public async Task AChangedStage_ComesBackWithItsTotals()
    {
        var changed = await SendAsync(First.Admin, HttpMethod.Put, $"/api/kanban/stages/{Stages["Fermé - Gagné"]}",
            new { name = "Signé", color = "#059669", isActive = true, isWonStage = true });

        Totals(new JsonArray(changed)).Should().Equal("Signé:6:2:6500.5:6500.5");
    }

    [Fact]
    public async Task AnOrganizationWithNoStage_CanAddItsFirst()
    {
        await ChangeAsync(async context =>
        {
            await context.Leads.Where(lead => lead.OrganizationId == First.Id && lead.Id != First.Lead.Id).ExecuteDeleteAsync();
            await context.Stages.Where(stage => stage.OrganizationId == First.Id && stage.Id != First.Stage.Id).ExecuteDeleteAsync();
        });
        (await SendAsync(First.Admin, HttpMethod.Delete, $"/api/leads/{First.Lead.Id}", new { confirmedTaskIds = new[] { First.Task.Id }, confirmedTwice = true })).Should().BeNull();
        await SendAsync(First.Admin, HttpMethod.Delete, $"/api/kanban/stages/{First.Stage.Id}");

        await SendAsync(First.Admin, HttpMethod.Post, "/api/stages", new { name = "New start" });

        Names(await GetAsync("/api/stages")).Should().Equal("New start");
    }

    private static void CheckMetrics(JsonNode metrics, string rate = "overallConversionRate")
    {
        metrics["totalLeads"]!.GetValue<int>().Should().Be(7);
        metrics["openLeads"]!.GetValue<int>().Should().Be(2);
        metrics["qualifiedLeads"]!.GetValue<int>().Should().Be(1);
        metrics["wonLeads"]!.GetValue<int>().Should().Be(2);
        metrics["lostLeads"]!.GetValue<int>().Should().Be(1);
        metrics["totalValue"]!.GetValue<decimal>().Should().Be(13300.50m); // 1000 + 2000 + 3000 + 5000 + 800 + 1500.50
        metrics["wonValue"]!.GetValue<decimal>().Should().Be(6500.50m); // 5000 + 1500.50
        metrics["potentialValue"]!.GetValue<decimal>().Should().Be(8400.50m); // 500 + 200 + 1200 + 5000 + 1500.50
        metrics["averageDealSize"]!.GetValue<decimal>().Should().BeApproximately(13300.50m / 7, 0.001m);
        metrics[rate]!.GetValue<double>().Should().BeApproximately(100 * 2 / 7.0, 0.001);
    }

    private static IEnumerable<string> Names(JsonNode stages) => stages.AsArray().Select(stage => stage!["name"]!.GetValue<string>());

    private static IEnumerable<string> Totals(JsonNode stages) => stages.AsArray().Select(stage => FormattableString.Invariant(
        $"{stage!["name"]}:{stage["order"]}:{stage["leadCount"]}:{stage["totalValue"]!.GetValue<decimal>():0.##}:{stage["potentialValue"]!.GetValue<decimal>():0.##}"));
}
