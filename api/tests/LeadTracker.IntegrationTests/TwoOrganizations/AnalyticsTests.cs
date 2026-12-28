using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.Entities;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The reports, against leads counted by hand. Over 30 days, Eve's lead is too old, but its sale counts.
/// </summary>
public class AnalyticsTests : PipelineTest
{
    public AnalyticsTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Theory]
    [InlineData("period=30d", "6:2:6500.5:16.7")]
    [InlineData("", "6:2:6500.5:16.7")]
    [InlineData("period=90d", "7:2:6500.5:28.6")]
    [InlineData("period=1y", "7:2:6500.5:28.6")]
    public async Task Metrics_CountTheLeadsOfThePeriod(string query, string expected)
    {
        Text(await GetAsync($"/api/analytics/metrics?{query}"), "totalLeads", "totalConversions", "totalRevenue", "avgConversionRate").Should().Be(expected);
        Text((await GetAsync($"/api/analytics?{query}"))["globalMetrics"]!, "totalLeads", "totalConversions", "totalRevenue", "avgConversionRate").Should().Be(expected);
    }

    [Fact]
    public async Task Metrics_CanBeThoseOfOneUser()
    {
        Text(await GetAsync($"/api/analytics/metrics?period=30d&userId={First.Admin.BusinessUser.Id}"), "totalLeads", "totalConversions", "totalRevenue", "avgConversionRate")
            .Should().Be("2:1:5000:50");
    }

    [Fact]
    public async Task Funnel_CountsTheLeadsOfEachStage()
    {
        (await RowsAsync("funnel", "stage", "value", "percentage")).Should().Equal(
            "First stage:1:16.7", "Nouveau:1:16.7", "Qualifié:1:16.7", "Proposition:1:16.7", "Négociation:0:0", "Fermé - Gagné:1:16.7", "Fermé - Perdu:1:16.7");
    }

    [Fact]
    public async Task Funnel_CountsTheLeadsThatGotToEachStage()
    {
        var before = new[] { "First stage:open:6", "Nouveau:open:4", "Qualifié:open:3", "Proposition:open:2", "Négociation:open:1", "Fermé - Gagné:won:1" };
        (await FunnelAsync()).Should().Equal(before.Append("Fermé - Perdu:lost:"));

        // Wherever the closed stages are on the board, and even when the lead that was won lost its stage
        await ChangeAsync(async context =>
        {
            var stages = await context.Stages.Where(stage => stage.OrganizationId == First.Id).ToListAsync();
            stages.Single(stage => stage.IsWonStage).Order = -2;
            stages.Single(stage => stage.IsLostStage).Order = -1;
            var unassigned = new Stage { OrganizationId = First.Id, Name = Stage.UnassignedName, Order = 9 };
            context.Stages.Add(unassigned);
            (await context.Leads.SingleAsync(lead => lead.Id == Leads["Dan"])).StageId = unassigned.Id;
            await context.SaveChangesAsync();
        });
        (await FunnelAsync()).Should().Equal(new[] { before[^1], "Fermé - Perdu:lost:" }.Concat(before[..^1]).Append("Non assigné:unassigned:"));

        async Task<IEnumerable<string>> FunnelAsync() =>
            (await GetAsync("/api/analytics/funnel")).AsArray().Select(row => $"{row!["stage"]}:{row["kind"]}:{row["reached"]}");
    }

    [Fact]
    public async Task Sources_CountTheirLeadsAndSales()
    {
        (await RowsAsync("sources", "source", "leads", "conversions", "revenue", "conversionRate"))
            .Should().BeEquivalentTo("Website:3:1:5000:33.3", "LinkedIn:1:1:1500.5:0", "First source:1:0:0:0", ":1:0:0:0");
    }

    [Fact]
    public async Task Users_CountTheirLeadsAndSales()
    {
        var fields = new[] { "userName", "leads", "conversions", "revenue", "conversionRate", "avgDealSize", "avgSalesCycle" };
        var (admin, member) = (First.Admin.BusinessUser.FullName, First.Member.BusinessUser.FullName);

        (await RowsAsync("users", fields)).Should().Equal($"{admin}:2:1:5000:50:5000:3", $"{member}:3:1:1500.5:0:1500.5:30", ":1:0:0:0:0:0");
        (await RowsAsync("users", fields, "period=90d")).Should().Equal($"{admin}:2:1:5000:50:5000:3", $"{member}:4:1:1500.5:25:1500.5:30", ":1:0:0:0:0:0");
    }

    [Fact]
    public async Task TheUsersToChooseFrom_StayTheSame_WhenOneIsChosen()
    {
        var all = (await GetAsync("/api/analytics"))["users"]!.ToJsonString();

        all.Should().Contain(First.Admin.BusinessUser.Id.ToString()).And.Contain(First.Member.BusinessUser.Id.ToString());
        (await GetAsync($"/api/analytics?userId={First.Admin.BusinessUser.Id}"))["users"]!.ToJsonString().Should().Be(all);
    }

    [Fact]
    public async Task ASale_CountsOnTheDayItIsMade_AndNoLongerWhenItIsReopened()
    {
        await ChangeAsync(async context =>
        {
            (await context.Leads.SingleAsync(lead => lead.Id == Leads["Ada"])).CreatedAt = DateTime.UtcNow.AddDays(-200);
            await context.SaveChangesAsync();
        });
        const string today = "/api/analytics/metrics?period=7d";
        var before = Text(await GetAsync(today), "totalConversions", "totalRevenue");

        await MoveAsync("Fermé - Gagné");
        Text(await GetAsync(today), "totalConversions", "totalRevenue").Should().Be("2:7000").And.NotBe(before);

        // A later change of the lead is not another sale
        await using (var context = Fixture.CreateUnfilteredContext())
        {
            var ada = await context.Leads.SingleAsync(lead => lead.Id == Leads["Ada"]);
            var closed = ada.ClosedAt = DateTime.UtcNow.AddDays(-20);
            await context.SaveChangesAsync();
            await SendAsync(First.Member, HttpMethod.Put, $"/api/leads/{ada.Id}", new { title = "Ada's project", notes = "Paid", stageId = ada.StageId, status = "Won" });
            await context.Entry(ada).ReloadAsync();
            ada.Notes.Should().Be("Paid");
            ada.ClosedAt.Should().BeCloseTo(closed!.Value, TimeSpan.FromSeconds(1));
        }

        await MoveAsync("Nouveau");
        Text(await GetAsync("/api/analytics/metrics?period=30d"), "totalConversions", "totalRevenue").Should().Be("2:6500.5");

        Task MoveAsync(string stage) => SendAsync(First.Member, HttpMethod.Post, "/api/kanban/leads/move", new { leadId = Leads["Ada"], toStageId = Stages[stage] });
    }

    [Theory]
    [InlineData("period=custom")]
    [InlineData("period=custom&startDate=2024-12-11&endDate=2024-12-10")]
    [InlineData("period=custom&startDate=0001-01-01")]
    [InlineData("period=2w")]
    [InlineData("period=30d&userId=me")]
    public async Task APeriodThatMakesNoSense_IsRefused(string query)
    {
        using var client = Fixture.CreateClient(First.Member);
        (await client.GetAsync($"/api/analytics?{query}")).StatusCode.Should().Be(System.Net.HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task TheDays_AreThoseOfTheOrganization()
    {
        await ChangeAsync(async context =>
        {
            (await context.Organizations.SingleAsync(organization => organization.Id == First.Id)).TimeZone = "America/Toronto";
            context.Leads.Add(new Lead { OrganizationId = First.Id, Title = "Late", StageId = First.Stage.Id, CreatedAt = new DateTime(2024, 12, 11, 3, 0, 0, DateTimeKind.Utc) }); // 22:00 on the 10th
            await context.SaveChangesAsync();
        });

        (await RowsAsync("trends", new[] { "period", "unit", "leads" }, "period=custom&startDate=2024-12-09&endDate=2024-12-10")).Should().Equal("2024-12-09:day:0", "2024-12-10:day:1");
        (await RowsAsync("trends", new[] { "period" }, "period=custom&startDate=2024-12-11&endDate=2024-12-11")).Should().BeEmpty();
    }

    [Theory]
    [InlineData("period=7d&endDate=2024-12-14", "day", 7, "2024-12-08", "2024-12-14")]
    [InlineData("period=90d&endDate=2024-12-31", "week", 14, "2024-10-03", "2024-12-30")]
    [InlineData("period=1y&endDate=2024-12-31", "month", 12, "2024-01-01", "2024-12-01")]
    public async Task Trends_LeaveNoHole(string query, string unit, int count, string first, string last)
    {
        await ChangeAsync(async context =>
        {
            context.Leads.Add(new Lead { OrganizationId = First.Id, Title = "Only one", StageId = First.Stage.Id, CreatedAt = new DateTime(2024, 12, 9, 12, 0, 0, DateTimeKind.Utc) });
            await context.SaveChangesAsync();
        });

        var rows = (await GetAsync($"/api/analytics/trends?{query}")).AsArray();

        rows.Should().HaveCount(count).And.OnlyContain(row => row!["unit"]!.ToString() == unit);
        rows[0]!["period"]!.ToString().Should().Be(first);
        rows[^1]!["period"]!.ToString().Should().Be(last);
    }

    [Theory]
    [InlineData("period=1y&endDate=2024-12-31", "2024-02-01:1:0:0:0:0", "2024-08-01:1:0:0:0:0", "2024-12-01:3:1:700:33.3:700")] // The oldest first
    [InlineData("period=90d&endDate=2024-12-31T00:00:00Z", "2024-12-09:3:1:700:33.3:700")] // The week of Monday 9
    [InlineData("period=30d&endDate=2024-12-31", "2024-12-09:1:0:0:0:0", "2024-12-10:2:1:700:50:700")]
    [InlineData("period=7d&endDate=2024-12-14", "2024-12-09:1:0:0:0:0", "2024-12-10:2:1:700:50:700")]
    [InlineData("period=custom&startDate=2024-12-01&endDate=2024-12-10", "2024-12-09:1:0:0:0:0", "2024-12-10:2:1:700:50:700")] // The last day counts
    [InlineData("period=custom&startDate=2024-12-01&endDate=2024-12-09", "2024-12-09:1:0:0:0:0")]
    [InlineData("period=custom&startDate=2023-12-05&endDate=2024-12-09", "2023-12-05:1:1:50:100:50", "2024-02-01:1:0:0:0:0", "2024-08-01:1:0:0:0:0", "2024-12-01:1:0:0:0:0")] // Two Decembers
    public async Task Trends_FollowTheCalendar(string query, params string[] expected)
    {
        await ChangeAsync(async context =>
        {
            Add("2023-12-09T10:00:00Z", "Won", 50);
            Add("2024-02-03T10:00:00Z", "Open", 10);
            Add("2024-08-15T10:00:00Z", "Open", 20);
            Add("2024-12-09T10:00:00Z", "Lost", 30);
            Add("2024-12-10T10:00:00Z", "Won", 700);
            Add("2024-12-10T11:00:00Z", "Open", 40);
            await context.SaveChangesAsync();

            void Add(string created, string status, decimal value) => context.Leads.Add(new Lead
            {
                OrganizationId = First.Id, Title = "Old", StageId = First.Stage.Id, Status = status, EstimatedValue = value,
                CreatedAt = DateTimeOffset.Parse(created).UtcDateTime
            });
        });

        (await RowsAsync("trends", new[] { "period", "leads", "conversions", "revenue", "conversionRate", "avgDealSize" }, query)).Where(row => !row.EndsWith(":0:0:0:0:0")).Should().Equal(expected);
    }

    [Fact]
    public async Task TheWholeReport_IsTheSameAsItsParts()
    {
        var report = await GetAsync("/api/analytics?period=90d");

        foreach (var (part, field) in new[] { ("funnel", "conversionFunnel"), ("sources", "sourceAnalysis"), ("users", "userPerformance"), ("trends", "temporalTrends"), ("metrics", "globalMetrics") })
        {
            report[field]!.ToJsonString().Should().Be((await GetAsync($"/api/analytics/{part}?period=90d")).ToJsonString(), part);
        }
    }

    private Task<IEnumerable<string>> RowsAsync(string report, params string[] fields) => RowsAsync(report, fields, "period=30d");

    private async Task<IEnumerable<string>> RowsAsync(string report, string[] fields, string query) =>
        (await GetAsync($"/api/analytics/{report}?{query}")).AsArray().Select(row => Text(row!, fields));

    private static string Text(JsonNode row, params string[] fields) => string.Join(':', fields.Select(field =>
        row[field]!.GetValueKind() == System.Text.Json.JsonValueKind.Number ? row[field]!.GetValue<decimal>().ToString("0.##", System.Globalization.CultureInfo.InvariantCulture) : row[field]!.ToString()));
}
