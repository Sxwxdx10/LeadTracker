using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Models;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The digest of the day: at 7:00 where the organization is, each person gets the tasks of that day, in the app and by
/// email. The job runs every 15 minutes, with no signed-in user.
/// </summary>
public class DailyDigestTests : TwoOrganizationsTest
{
    /// <summary>7:00 on 1 March 2027 in Toronto.</summary>
    private static readonly DateTime Seven = new(2027, 3, 1, 12, 0, 0, DateTimeKind.Utc);

    public DailyDigestTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    private SeededUser Assignee => First.Member;

    [Theory]
    [InlineData("America/Toronto", "2027-03-01T12:00:00Z", "2027-03-01T05:00:00Z", "2027-03-02T05:00:00Z")]
    [InlineData("America/Toronto", "2027-07-01T11:00:00Z", "2027-07-01T04:00:00Z", "2027-07-02T04:00:00Z")]
    [InlineData("America/Toronto", "2027-03-14T11:00:00Z", "2027-03-14T05:00:00Z", "2027-03-15T04:00:00Z")] // The clock changes that night
    [InlineData("Asia/Kolkata", "2027-03-01T01:30:00Z", "2027-02-28T18:30:00Z", "2027-03-01T18:30:00Z")]
    [InlineData("UTC", "2027-03-01T07:00:00Z", "2027-03-01T00:00:00Z", "2027-03-02T00:00:00Z")]
    [InlineData("Not/AZone", "2027-03-01T07:00:00Z", "2027-03-01T00:00:00Z", "2027-03-02T00:00:00Z")]
    public async Task Digest_IsSentAtSeven_WithTheTasksOfThatDay(string timeZone, string seven, string dayStart, string dayEnd)
    {
        await SetTimeZoneAsync(timeZone);
        await AddTasksAsync(
            ("the day before", Utc(dayStart).AddMilliseconds(-1)), ("first", Utc(dayStart)),
            ("last", Utc(dayEnd).AddMilliseconds(-1)), ("the day after", Utc(dayEnd)));

        await RunAsync(Utc(seven).AddMinutes(-1));
        (await DigestsAsync()).Should().BeEmpty();
        await RunAsync(Utc(seven));
        await RunAsync(Utc(seven).AddMinutes(15));

        (await DigestsAsync()).Should().ContainSingle().Which.Message.Should().Be("2 tâche(s) à faire aujourd'hui: first, last");
        Sent().Should().ContainSingle().Which.Tasks.Select(task => task.Title).Should().Equal("first", "last");
    }

    [Fact]
    public async Task DigestEmail_HoldsWhatItsReaderNeeds()
    {
        await SetTimeZoneAsync("America/Toronto");
        await AddTasksAsync(("Call Ada", Seven.AddHours(2)));

        await RunAsync(Seven);

        Sent().Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            ToEmail = Assignee.BusinessUser.Email, ToName = Assignee.BusinessUser.FullName, OrganizationName = First.Organization.Name,
            Day = new DateTime(2027, 3, 1), TasksUrl = "http://localhost:3000/my-day",
            Tasks = new[] { new { Title = "Call Ada", DueDate = new DateTime(2027, 3, 1, 9, 0, 0), Priority = "High", LeadTitle = First.Lead.Title } }
        });
    }

    [Fact]
    public async Task DigestEmail_LeavesOutALeadOfAnotherOrganization()
    {
        await AddTasksAsync(("Call Ada", Seven.AddHours(2)));
        await ChangeAsync(context => context.Tasks.Where(t => t.Title == "Call Ada" && t.OrganizationId == First.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.LeadId, Second.Lead.Id)));

        await RunAsync(Seven);

        Sent().Should().ContainSingle().Which.Tasks.Should().ContainSingle().Which.LeadTitle.Should().BeNull();
    }

    [Fact]
    public async Task FailedEmail_IsRetried_WithoutASecondNotification()
    {
        await AddTasksAsync(("Call Ada", Seven.AddHours(2)));
        Fixture.Emails.IsDown = true;
        await FluentActions.Awaiting(() => RunAsync(Seven)).Should().ThrowAsync<InvalidOperationException>("Hangfire retries a job that throws");

        Fixture.Emails.IsDown = false;
        await RunAsync(Seven.AddMinutes(15));

        Sent().Should().ContainSingle();
        (await DigestsAsync()).Should().ContainSingle();
    }

    [Theory]
    [InlineData("the tasks are done")]
    [InlineData("the reader is deactivated")]
    public async Task FailedEmail_IsNotRetried_When(string change)
    {
        await AddTasksAsync(("Call Ada", Seven.AddHours(2)));
        Fixture.Emails.IsDown = true;
        await FluentActions.Awaiting(() => RunAsync(Seven)).Should().ThrowAsync<InvalidOperationException>();

        if (change == "the tasks are done")
        {
            await ChangeAsync(context => context.Tasks.Where(t => t.OrganizationId == First.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.Status, "Completed")));
        }
        else
        {
            await ChangeAsync(context => context.BusinessUsers.Where(u => u.Id == Assignee.BusinessUser.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.IsActive, false)));
        }
        Fixture.Emails.IsDown = false;
        await RunAsync(Seven.AddMinutes(15));

        Sent().Should().BeEmpty();
    }

    [Fact]
    public async Task FailedEmail_IsNotRetried_TheNextDay()
    {
        await AddTasksAsync(("Call Ada", Seven.AddHours(2)), ("Call Bob", Seven.AddHours(26)));
        Fixture.Emails.IsDown = true;
        await FluentActions.Awaiting(() => RunAsync(Seven)).Should().ThrowAsync<InvalidOperationException>();

        Fixture.Emails.IsDown = false;
        await RunAsync(Seven.AddDays(1));

        Sent().Should().ContainSingle("the email of the day before is too late").Which.Tasks.Should().ContainSingle().Which.Title.Should().Be("Call Bob");
    }

    [Fact]
    public async Task Digest_AfterAStop_IsSentLate()
    {
        await AddTasksAsync(("Call Ada", Seven.AddHours(8)));
        await RunAsync(Seven.AddHours(5));
        Sent().Should().ContainSingle();
    }

    [Fact]
    public async Task TaskAddedDuringTheDay_DoesNotBringADigest()
    {
        await RunAsync(Seven);
        await AddTasksAsync(("Call Ada", Seven.AddHours(4)));
        await RunAsync(Seven.AddHours(3));
        Sent().Should().BeEmpty();
        (await DigestsAsync()).Should().BeEmpty();
    }

    [Fact]
    public async Task PersonWhoJoinsDuringTheDay_StartsTheNextDay()
    {
        await AddTasksAsync(("Call Ada", Seven.AddHours(4)), ("Call Bob", Seven.AddHours(28)));
        await ChangeAsync(context => context.BusinessUsers.Where(u => u.Id == Assignee.BusinessUser.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.CreatedAt, Seven.AddHours(1))));

        await RunAsync(Seven.AddHours(2));
        Sent().Should().BeEmpty();
        await RunAsync(Seven.AddDays(1));
        Sent().Should().ContainSingle().Which.Tasks.Should().ContainSingle().Which.Title.Should().Be("Call Bob");
    }

    [Theory]
    [InlineData("UTC", "2027-03-01T07:00:00Z", "America/Los_Angeles", "2027-03-01T15:00:00Z", 1)] // The same day, further west
    [InlineData("America/Toronto", "2027-03-01T12:00:00Z", "Pacific/Auckland", "2027-03-01T18:00:00Z", 2)] // Already 2 March there
    public async Task ChangingTheTimeZone_KeepsOneDigestForEachDay(string before, string firstRun, string after, string secondRun, int digests)
    {
        await SetTimeZoneAsync(before);
        await AddTasksAsync(("Call Ada", Utc("2027-03-01T16:00:00Z")));
        await RunAsync(Utc(firstRun));
        await SetTimeZoneAsync(after);
        await RunAsync(Utc(secondRun));
        Sent().Should().HaveCount(digests);
        Sent().Select(digest => digest.Day).Should().OnlyHaveUniqueItems();
    }

    [Theory]
    [InlineData("America/Toronto", "America/Toronto")]
    [InlineData("Not/AZone", "UTC")]
    [InlineData(null, "UTC")]
    public async Task NewOrganization_KeepsTheTimeZoneOfItsCreator_AndCountsInCanadianDollars(string? sent, string stored)
    {
        using var client = Fixture.CreateAnonymousClient();
        var suffix = Guid.NewGuid().ToString("N");
        var answer = await client.PostAsJsonAsync("/api/auth/register", new
        {
            firstName = "New", lastName = "Admin", email = $"new@{suffix}.test", password = "Test-only-1!", confirmPassword = "Test-only-1!",
            organizationName = suffix, organizationDomain = suffix, timeZone = sent
        });
        answer.StatusCode.Should().Be(HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
        var organization = (await answer.Content.ReadFromJsonAsync<AuthResponse>())!.Organization;
        organization.TimeZone.Should().Be(stored);
        organization.Currency.Should().Be("CAD");
    }

    [Fact]
    public async Task OrganizationTimeZone_MustExist()
    {
        using var client = Fixture.CreateClient(First.Admin);
        (await client.PutAsJsonAsync("/api/organization", new { timeZone = "Not/AZone" })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync("/api/organization", new { timeZone = "America/Toronto" })).StatusCode.Should().Be(HttpStatusCode.OK);
        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Organizations.SingleAsync(o => o.Id == First.Id)).TimeZone.Should().Be("America/Toronto");
    }

    private static DateTime Utc(string date) => DateTime.Parse(date, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal);

    private IEnumerable<DailyDigestEmail> Sent() => Fixture.Emails.Emails.Cast<DailyDigestEmail>();

    /// <summary>Runs the scheduled job, then the emails it planned.</summary>
    private async Task RunAsync(DateTime time)
    {
        await Fixture.RunJobAsync<ITaskReminderService>(time, service => service.SendDailyDigestAsync());
        Fixture.Clock.Now = time.AddSeconds(30);
        await Fixture.RunDueJobsAsync();
    }

    private Task SetTimeZoneAsync(string timeZone) =>
        ChangeAsync(context => context.Organizations.Where(o => o.Id == First.Id).ExecuteUpdateAsync(o => o.SetProperty(x => x.TimeZone, timeZone)));

    public override async Task InitializeAsync()
    {
        await base.InitializeAsync();
        await ChangeAsync(context => context.Tasks.ExecuteDeleteAsync()); // The job goes through every organization, those of the tests before included
    }

    private Task AddTasksAsync(params (string Title, DateTime DueDate)[] tasks) => ChangeAsync(async context =>
    {
        context.Tasks.AddRange(tasks.Select(task => new Core.Entities.Task
        {
            Title = task.Title, DueDate = task.DueDate, Priority = "High", OrganizationId = First.Id, LeadId = First.Lead.Id, AssignedUserId = Assignee.BusinessUser.Id
        }));
        await context.SaveChangesAsync();
    });

    private async Task<List<Notification>> DigestsAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Notifications.Where(n => (n.OrganizationId == First.Id || n.OrganizationId == Second.Id) && n.Type == "DailyDigest").ToListAsync();
    }
}
