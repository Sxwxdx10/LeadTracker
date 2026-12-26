using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.Entities;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The reports, against leads counted by hand. Over 30 days, Eve's lead is too old.
/// </summary>
public class AnalyticsTests : PipelineTest
{
    public AnalyticsTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Theory]
    [InlineData("period=30d", "6:1:5000:16.7")]
    [InlineData("", "6:1:5000:16.7")]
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
    public async Task Sources_CountTheirLeadsAndSales()
    {
        (await RowsAsync("sources", "source", "leads", "conversions", "revenue", "conversionRate"))
            .Should().BeEquivalentTo("Website:3:1:5000:33.3", "LinkedIn:1:0:0:0", "First source:1:0:0:0");
    }

    [Fact]
    public async Task Users_CountTheirLeadsAndSales()
    {
        var fields = new[] { "userName", "leads", "conversions", "revenue", "conversionRate", "avgDealSize", "avgSalesCycle" };
        var (admin, member) = (First.Admin.BusinessUser.FullName, First.Member.BusinessUser.FullName);

        (await RowsAsync("users", fields)).Should().Equal($"{admin}:2:1:5000:50:5000:3", $"{member}:3:0:0:0:0:0");
        (await RowsAsync("users", fields, "period=90d")).Should().Equal($"{admin}:2:1:5000:50:5000:3", $"{member}:4:1:1500.5:25:1500.5:30");
    }

    [Theory]
    [InlineData("period=1y&endDate=2024-12-31", "Feb 2024:1:0:0:0:0", "Aug 2024:1:0:0:0:0", "Dec 2024:3:1:700:33.3:700")] // The oldest first
    [InlineData("period=90d&endDate=2024-12-31T00:00:00Z", "Dec 2024:3:1:700:33.3:700")]
    [InlineData("period=30d&endDate=2024-12-31", "Dec 9:1:0:0:0:0", "Dec 10:2:1:700:50:700")]
    [InlineData("period=7d&endDate=2024-12-14", "Mon 9:1:0:0:0:0", "Tue 10:2:1:700:50:700")]
    [InlineData("period=custom&startDate=2024-08-01&endDate=2024-12-10", "Aug 15:1:0:0:0:0", "Dec 9:1:0:0:0:0")]
    [InlineData("period=custom&startDate=2023-12-01&endDate=2024-12-10", "Dec 9:1:1:50:100:50", "Feb 3:1:0:0:0:0", "Aug 15:1:0:0:0:0", "Dec 9:1:0:0:0:0")] // Two years, two days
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

        (await RowsAsync("trends", new[] { "period", "leads", "conversions", "revenue", "conversionRate", "avgDealSize" }, query)).Should().Equal(expected);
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
