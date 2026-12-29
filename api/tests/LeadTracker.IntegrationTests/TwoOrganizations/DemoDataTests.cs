using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using LeadTracker.Core.DTOs;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

public class DemoDataTests : TwoOrganizationsTest
{
    public DemoDataTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Theory]
    [InlineData("api/seed/leads?count=20")]
    [InlineData("api/seed/leads?count=20&trade=painting")]
    [InlineData("api/seed/all?leadCount=20")]
    [InlineData("api/leads/seed?count=20")]
    public async Task DemoLeads_FillTheDayOfTheOneWhoAsks(string endpoint)
    {
        using var client = Fixture.CreateClient(First.Admin);

        (await client.PostAsync(endpoint, null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var day = (await client.GetFromJsonAsync<MyDayTasksResponseDto>("/api/tasks/my-day"))!;
        day.TotalOverdueCount.Should().BeGreaterOrEqualTo(2);
        day.TotalTodayCount.Should().BeGreaterOrEqualTo(3);
        day.TotalThisWeekCount.Should().BeGreaterThan(3);
        day.TodayTasks.Should().OnlyContain(task => task.LeadId != null && task.LeadTitle != null);
    }
}
