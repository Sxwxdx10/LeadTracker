using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The jobs that Hangfire starts at fixed times. Each one can run twice, for example after a restart, and creates nothing
/// extra. They run as in production, with no signed-in user.
/// </summary>
public class ScheduledJobsTests : TwoOrganizationsTest
{
    private static readonly DateTime Start = new(2027, 3, 1, 14, 0, 0, DateTimeKind.Utc);

    public ScheduledJobsTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    private SeededUser Assignee => First.Member;

    [Fact]
    public async Task RepeatedTask_GetsItsNextWeekOnce()
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Daily" });

        await RepeatAsync(Start.AddHours(1));
        await RepeatAsync(Start.AddHours(1));

        var copies = await CopiesAsync(task);
        copies.Select(copy => copy.DueDate).Should().Equal(Enumerable.Range(1, 7).Select(day => Start.AddDays(day)));
        copies.Should().AllSatisfy(copy => copy.Should().BeEquivalentTo(new
        {
            task.Title, OrganizationId = First.Id, AssignedUserId = Assignee.BusinessUser.Id, LeadId = (Guid?)First.Lead.Id, Status = "Pending",
            HasReminder = true, ReminderAt = (DateTime?)copy.DueDate.AddHours(-1), ReminderSent = false, IsRecurring = false
        }));
        (await StoredNotificationsAsync("TaskAssigned", "Nouvelle tâche récurrente")).Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new { UserId = Assignee.BusinessUser.Id, OrganizationId = First.Id, RelatedTaskId = (Guid?)copies[0].Id });

        await RepeatAsync(Start.AddDays(1).AddHours(1));
        (await CopiesAsync(task)).Should().HaveCount(8);
    }

    [Fact]
    public async Task RepeatedTask_GetsItsOwnReminder()
    {
        await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Weekly" });
        await RepeatAsync(Start.AddHours(1));
        await RepeatAsync(Start.AddHours(1));
        await RunRemindersAsync(Start.AddDays(1)); // The reminder of the task itself
        Fixture.Emails.Clear();

        await RunRemindersAsync(Start.AddDays(7).AddHours(-1).AddMinutes(-2));
        Fixture.Emails.Emails.Should().BeEmpty();
        await RunRemindersAsync(Start.AddDays(7).AddHours(-1));

        Fixture.Emails.Emails.Should().ContainSingle().Which.Should().BeOfType<TaskReminderEmail>()
            .Which.Should().BeEquivalentTo(new { ToEmail = Assignee.BusinessUser.Email, TaskDueDate = Start.AddDays(7) });
        (await StoredNotificationsAsync("TaskReminder")).Should().HaveCount(2, "the first task and its copy each have one");
    }

    [Theory]
    [InlineData("Weekly", 2, "2027-01-31", "2027-02-14", "2027-02-28", "2027-03-14")]
    [InlineData("Monthly", 1, "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30")]
    [InlineData("Custom", 20, "2027-01-31", "2027-02-20", "2027-03-12", "2027-04-01")]
    public async Task RepeatedTask_KeepsItsRhythm(string pattern, int interval, string first, params string[] next)
    {
        var due = At(first);
        var task = await CreateAsync(due, new { isRecurring = true, recurrencePattern = pattern, recurrenceInterval = interval });

        for (var day = due; day <= At(next[^1]).AddDays(-1); day = day.AddDays(1))
        {
            await RepeatAsync(day);
        }

        (await CopiesAsync(task)).Select(copy => copy.DueDate).Should().Equal(next.Select(At));
    }

    [Theory]
    [InlineData("Daily", "2027-03-13T14:00:00Z", "2027-03-14T13:00:00Z")] // 9:00 in Toronto, before and after the clock change
    [InlineData("Weekly", "2027-03-10T04:59:59.999Z", "2027-03-17T03:59:59.999Z")] // The end of 9 March, for a task with no time
    [InlineData("Weekly", "2027-03-07T07:30:00Z", "2027-03-14T07:00:00Z")] // 2:30 does not exist on 14 March: 3:00 is next
    [InlineData("Monthly", "2027-01-31T04:59:59.999Z", "2027-03-01T04:59:59.999Z")] // The end of 30 January, then of 28 February
    public async Task RepeatedTask_KeepsItsLocalTime(string pattern, string first, string next)
    {
        await ChangeAsync(context => context.Organizations.Where(o => o.Id == First.Id).ExecuteUpdateAsync(o => o.SetProperty(x => x.TimeZone, "America/Toronto")));
        DateTime Utc(string date) => DateTime.Parse(date, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal);
        var task = await CreateAsync(Utc(first), new { isRecurring = true, recurrencePattern = pattern });

        await RepeatAsync(Utc(next).AddDays(-1));

        (await CopiesAsync(task)).First().DueDate.Should().Be(Utc(next));
    }

    [Fact]
    public async Task CopyThatWasDeletedOrMoved_IsNotCreatedAgain()
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Weekly" });
        await RepeatAsync(Start.AddHours(1));
        var copy = (await CopiesAsync(task)).Should().ContainSingle().Subject;
        await ChangeAsync(context => context.Tasks.Where(t => t.Id == copy.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.DueDate, copy.DueDate.AddDays(-3))));
        await RepeatAsync(Start.AddHours(2));
        (await CopiesAsync(task)).Should().ContainSingle();

        using var client = Fixture.CreateClient(First.Admin);
        (await client.DeleteAsync($"/api/tasks/{copy.Id}")).EnsureSuccessStatusCode();
        await RepeatAsync(Start.AddHours(3));
        (await CopiesAsync(task)).Should().BeEmpty();

        await RepeatAsync(Start.AddDays(7));
        (await CopiesAsync(task)).Should().ContainSingle().Which.DueDate.Should().Be(Start.AddDays(14));
    }

    [Theory]
    [InlineData("14:00:00")]
    [InlineData("1.04:59:59.999")] // The end of the day in Toronto, for a task with no time
    public async Task RepeatedTask_StopsAfterItsLastDay(string time)
    {
        var due = Start.Date + TimeSpan.Parse(time, System.Globalization.CultureInfo.InvariantCulture);
        var endOfLastDay = new DateTime(2027, 3, 4, 4, 59, 59, 999, DateTimeKind.Utc); // 3 March in Toronto
        var task = await CreateAsync(due, new { isRecurring = true, recurrencePattern = "Daily", recurrenceEndDate = endOfLastDay });

        await RepeatAsync(due.AddHours(1));
        await RepeatAsync(due.AddDays(2));
        await RepeatAsync(due.AddDays(5));

        (await CopiesAsync(task)).Select(copy => copy.DueDate).Should().Equal(due.AddDays(1), due.AddDays(2));
    }

    [Fact]
    public async Task PostponingTheFirstTask_LeavesTheOthersWhereTheyAre()
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Weekly" });
        await RepeatAsync(Start.AddHours(1));

        await EditAsync(task.Id, body => { body["dueDate"] = Start.AddDays(2); body.Remove("reminderAt"); });
        await RepeatAsync(Start.AddDays(3));
        await RepeatAsync(Start.AddDays(7));

        var copies = await CopiesAsync(task);
        copies.Select(copy => copy.DueDate).Should().Equal(Start.AddDays(7), Start.AddDays(14));
        copies.Should().AllSatisfy(copy => copy.ReminderAt.Should().Be(copy.DueDate.AddHours(-1)));
    }

    [Theory]
    [InlineData("recurrencePattern", "Daily", 1)]
    [InlineData("recurrenceInterval", 2, 14)]
    public async Task ChangingTheRhythm_StartsAgainFromTheTask(string field, object value, int days)
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Weekly", recurrenceInterval = 1 });

        await EditAsync(task.Id, body => { body[field] = JsonSerializer.SerializeToNode(value); body["dueDate"] = Start.AddDays(2); body.Remove("reminderAt"); });
        await RepeatAsync(Start.AddDays(2 + days - 1));

        (await CopiesAsync(task))[0].DueDate.Should().Be(Start.AddDays(2 + days));
    }

    [Fact]
    public async Task RepetitionTurnedBackOn_StartsFromTheTask()
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Weekly" });
        await EditAsync(task.Id, body => body["isRecurring"] = false);
        await RepeatAsync(Start.AddHours(1));
        (await CopiesAsync(task)).Should().BeEmpty();
        await EditAsync(task.Id, body => { body["isRecurring"] = true; body["dueDate"] = Start.AddDays(1); body.Remove("reminderAt"); });

        await RepeatAsync(Start.AddDays(2));

        (await CopiesAsync(task)).Should().ContainSingle().Which.DueDate.Should().Be(Start.AddDays(8));
    }

    [Fact]
    public async Task RepeatedTask_AfterALongStop_SkipsTheDaysThatPassed()
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Weekly" });

        await RepeatAsync(Start.AddDays(30));

        (await CopiesAsync(task)).Should().ContainSingle().Which.DueDate.Should().Be(Start.AddDays(35));
    }

    [Fact]
    public async Task RepeatedTask_WhenTwoJobsRunTogether_IsCreatedOnce()
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Daily" });

        await RunDuringAChangeAsync(
            context => context.Tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.Notes, "Held")),
            () => RepeatAsync(Start.AddHours(1)), () => RepeatAsync(Start.AddHours(1)));

        (await CopiesAsync(task)).Should().HaveCount(7);
    }

    [Fact]
    public async Task RepeatedTask_WhoseReminderCannotBePlanned_IsRetriedInFull()
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Weekly" });
        Fixture.Jobs.IsDown = true;
        await FluentActions.Awaiting(() => RepeatAsync(Start.AddHours(1))).Should().ThrowAsync<Exception>("Hangfire retries a job that throws");
        (await CopiesAsync(task)).Should().BeEmpty();

        Fixture.Jobs.IsDown = false;
        await RepeatAsync(Start.AddHours(1));
        (await CopiesAsync(task)).Should().ContainSingle();
        Fixture.Jobs.Jobs.Should().HaveCount(2, "the task and its copy each have a reminder");
    }

    [Fact]
    public async Task RepeatedTask_OfADeactivatedOrganization_Waits()
    {
        var task = await CreateAsync(Start, new { isRecurring = true, recurrencePattern = "Weekly" });
        await SetActiveAsync(false);
        await RepeatAsync(Start.AddHours(1));
        (await CopiesAsync(task)).Should().BeEmpty();

        await SetActiveAsync(true);
        await RepeatAsync(Start.AddHours(2));
        (await CopiesAsync(task)).Should().ContainSingle();
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(366)]
    public async Task RepeatedTask_WithAnImpossibleInterval_IsRefused(int interval)
    {
        using var client = Fixture.CreateClient(First.Admin);
        var body = Body(Start, new { isRecurring = true, recurrencePattern = "Daily", recurrenceInterval = interval });
        (await client.PostAsJsonAsync("/api/tasks", body)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        body["status"] = "Pending";
        (await client.PutAsJsonAsync($"/api/tasks/{First.Task.Id}", body)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task OverdueTask_IsNotifiedOnceADay()
    {
        await ChangeAsync(context => context.Organizations.Where(o => o.Id == First.Id).ExecuteUpdateAsync(o => o.SetProperty(x => x.TimeZone, "America/Toronto")));
        var task = await CreateAsync(Start);
        await CheckOverdueAsync(Start.AddMinutes(-1));
        (await StoredNotificationsAsync("TaskOverdue")).Should().BeEmpty();

        await CheckOverdueAsync(Start.AddMinutes(15));
        await CheckOverdueAsync(Start.AddMinutes(15));
        await CheckOverdueAsync(Start.AddHours(23));
        var notification = (await StoredNotificationsAsync("TaskOverdue")).Should().ContainSingle().Subject;
        notification.Should().BeEquivalentTo(new
        {
            UserId = Assignee.BusinessUser.Id, OrganizationId = First.Id, RelatedTaskId = (Guid?)task.Id, RelatedLeadId = (Guid?)First.Lead.Id, Title = "Tâche en retard: Call back"
        });
        notification.Message.Should().Contain("01/03/2027 à 09:00", "the organization is in Toronto");

        // Deleting the notification does not bring it back.
        using var client = Fixture.CreateClient(Assignee);
        (await client.DeleteAsync($"/api/notifications/{notification.Id}")).EnsureSuccessStatusCode();
        await CheckOverdueAsync(Start.AddHours(23.5));
        (await StoredNotificationsAsync("TaskOverdue")).Should().BeEmpty();

        await CheckOverdueAsync(Start.AddHours(24.5));
        await CheckOverdueAsync(Start.AddHours(24.5));
        (await StoredNotificationsAsync("TaskOverdue")).Should().ContainSingle();
    }

    [Fact]
    public async Task OverdueTask_MovedAndLateAgain_IsNotifiedAgain()
    {
        var task = await CreateAsync(Start);
        await CheckOverdueAsync(Start.AddMinutes(15));
        await ChangeAsync(context => context.Tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.DueDate, Start.AddHours(2))));

        await CheckOverdueAsync(Start.AddHours(1));
        (await StoredNotificationsAsync("TaskOverdue")).Should().ContainSingle();
        await CheckOverdueAsync(Start.AddHours(3));
        (await StoredNotificationsAsync("TaskOverdue")).Should().HaveCount(2);
    }

    [Fact]
    public async Task OverdueTask_WhenTwoJobsRunTogether_IsNotifiedOnce()
    {
        var task = await CreateAsync(Start);

        await RunDuringAChangeAsync(
            context => context.Tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.Notes, "Held")),
            () => CheckOverdueAsync(Start.AddHours(1)), () => CheckOverdueAsync(Start.AddHours(1)));

        (await StoredNotificationsAsync("TaskOverdue")).Should().ContainSingle();
    }

    [Theory]
    [InlineData("completed")]
    [InlineData("cancelled")]
    [InlineData("assignee deactivated")]
    [InlineData("organization deactivated")]
    [InlineData("assignee of the other organization")]
    public async Task OverdueAndDigest_LeaveOut(string change)
    {
        var task = await CreateAsync(Start);
        await ChangeAsync(context => change switch
        {
            "completed" => context.Tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.Status, "Completed")),
            "cancelled" => context.Tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.Status, "Cancelled")),
            "assignee deactivated" => context.BusinessUsers.Where(u => u.Id == Assignee.BusinessUser.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.IsActive, false)),
            "organization deactivated" => context.Organizations.Where(o => o.Id == First.Id).ExecuteUpdateAsync(o => o.SetProperty(x => x.IsActive, false)),
            _ => context.Tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.AssignedUserId, Second.Member.BusinessUser.Id))
        });

        await SendDigestAsync(Start.AddHours(-3));
        await CheckOverdueAsync(Start.AddHours(1));

        (await StoredNotificationsAsync("DailyDigest")).Should().BeEmpty();
        (await StoredNotificationsAsync("TaskOverdue")).Should().BeEmpty();
    }

    [Fact]
    public async Task Digest_ListsTheTasksOfTheDay_OncePerPerson()
    {
        await CreateAsync(Start, title: "Morning call");
        await CreateAsync(Start.AddHours(5), title: "Evening call");
        await CreateAsync(Start.AddDays(1), title: "Tomorrow's call");
        await CreateAsync(Start, title: "Admin's call", assignee: First.Admin);
        var morning = Start.Date.AddHours(11);

        await SendDigestAsync(morning);
        await SendDigestAsync(morning);

        var digests = await StoredNotificationsAsync("DailyDigest");
        digests.Should().HaveCount(2).And.AllSatisfy(digest => digest.OrganizationId.Should().Be(First.Id));
        var digest = digests.Should().ContainSingle(n => n.UserId == Assignee.BusinessUser.Id).Subject;
        digest.Message.Should().StartWith("2 tâche(s)").And.Contain("Morning call").And.Contain("Evening call");
        digests.Should().ContainSingle(n => n.UserId == First.Admin.BusinessUser.Id).Which.Message.Should().StartWith("1 tâche(s)").And.Contain("Admin's call");

        // Deleting it does not bring it back, and the next day has its own.
        using var client = Fixture.CreateClient(Assignee);
        (await client.DeleteAsync($"/api/notifications/{digest.Id}")).EnsureSuccessStatusCode();
        await SendDigestAsync(morning.AddHours(1));
        (await StoredNotificationsAsync("DailyDigest")).Should().ContainSingle();
        await SendDigestAsync(morning.AddDays(1));
        (await StoredNotificationsAsync("DailyDigest")).Should().HaveCount(2).And.Contain(n => n.Message.Contains("Tomorrow's call"));
    }

    [Fact]
    public async Task Digest_WhenTwoJobsRunTogether_IsSentOnce()
    {
        await CreateAsync(Start);

        await RunDuringAChangeAsync(
            context => context.BusinessUsers.Where(u => u.Id == Assignee.BusinessUser.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.JobTitle, "Held")),
            () => SendDigestAsync(Start), () => SendDigestAsync(Start));

        (await StoredNotificationsAsync("DailyDigest")).Should().ContainSingle();
    }

    [Fact]
    public async Task LongTitles_FitInEveryNotification()
    {
        var title = new string('t', 200);
        var options = new { isRecurring = true, recurrencePattern = "Weekly" };
        for (var i = 0; i < 6; i++)
        {
            await CreateAsync(Start, options, title);
        }

        await SendDigestAsync(Start);
        await RepeatAsync(Start.AddHours(1));
        await CheckOverdueAsync(Start.AddHours(1));

        (await StoredNotificationsAsync("DailyDigest")).Should().ContainSingle().Which.Message.Should().HaveLength(1000).And.EndWith("...");
        (await StoredNotificationsAsync("TaskAssigned", "Nouvelle tâche récurrente: ttt")).Should().HaveCount(6);
        (await StoredNotificationsAsync("TaskOverdue")).Should().HaveCount(6);
    }

    [Fact]
    public async Task Cleanup_RemovesOnlyNotificationsReadMoreThan30DaysAgo()
    {
        var now = Start;
        await ChangeAsync(async context =>
        {
            foreach (var organization in new[] { First, Second })
            {
                Notification Create(string title, DateTime? readAt) => new()
                {
                    UserId = organization.Member.BusinessUser.Id, OrganizationId = organization.Id, Type = "Cleanup", Title = title, Message = "",
                    CreatedAt = now.AddDays(-90), IsRead = readAt != null, ReadAt = readAt
                };
                context.Notifications.AddRange(Create("read long ago", now.AddDays(-30).AddMinutes(-1)), Create("read lately", now.AddDays(-30).AddMinutes(1)), Create("unread", null));
            }
            await context.SaveChangesAsync();
        });

        await Fixture.RunJobAsync<INotificationService>(now, service => service.DeleteOldReadNotificationsAsync(30));
        await Fixture.RunJobAsync<INotificationService>(now, service => service.DeleteOldReadNotificationsAsync(30));

        var kept = await StoredNotificationsAsync("Cleanup");
        kept.Select(n => (n.OrganizationId, n.Title)).Should().BeEquivalentTo(new[]
        {
            (First.Id, "read lately"), (First.Id, "unread"), (Second.Id, "read lately"), (Second.Id, "unread")
        });
    }

    private static DateTime At(string day) => DateTime.SpecifyKind(DateTime.Parse(day, System.Globalization.CultureInfo.InvariantCulture), DateTimeKind.Utc).AddHours(14);

    private Task RepeatAsync(DateTime time) => Fixture.RunJobAsync<ITaskReminderService>(time, service => service.ProcessRecurringTasksAsync());

    private Task CheckOverdueAsync(DateTime time) => Fixture.RunJobAsync<ITaskReminderService>(time, service => service.CheckOverdueTasksAsync());

    private Task SendDigestAsync(DateTime time) => Fixture.RunJobAsync<ITaskReminderService>(time, service => service.SendDailyDigestAsync());

    private async Task RunRemindersAsync(DateTime time)
    {
        Fixture.Clock.Now = time;
        await Fixture.RunDueJobsAsync();
        Fixture.Clock.Now = time.AddSeconds(30);
        await Fixture.RunDueJobsAsync();
    }

    private Dictionary<string, object?> Body(DateTime due, object? options = null, string title = "Call back", SeededUser? assignee = null)
    {
        var body = new Dictionary<string, object?>
        {
            ["title"] = title, ["dueDate"] = due, ["leadId"] = First.Lead.Id, ["assignedUserId"] = (assignee ?? Assignee).BusinessUser.Id
        };
        foreach (var option in options?.GetType().GetProperties() ?? [])
        {
            body[option.Name] = option.GetValue(options);
        }
        return body;
    }

    private async Task<TaskResponseDto> CreateAsync(DateTime due, object? options = null, string title = "Call back", SeededUser? assignee = null)
    {
        Fixture.Clock.Now = due.AddDays(-1);
        // The seeded tasks would be late at the time of these tests.
        await ChangeAsync(context => context.Tasks.Where(t => t.Id == First.Task.Id || t.Id == Second.Task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.Status, "Completed")));
        using var client = Fixture.CreateClient(First.Admin);
        var answer = await client.PostAsJsonAsync("/api/tasks", Body(due, options, title, assignee));
        answer.StatusCode.Should().Be(HttpStatusCode.Created, await answer.Content.ReadAsStringAsync());
        return (await answer.Content.ReadFromJsonAsync<TaskResponseDto>())!;
    }

    private Task SetActiveAsync(bool active) =>
        ChangeAsync(context => context.Organizations.Where(o => o.Id == First.Id).ExecuteUpdateAsync(o => o.SetProperty(x => x.IsActive, active)));

    private async Task<List<Core.Entities.Task>> CopiesAsync(TaskResponseDto task)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Tasks.Where(t => t.ParentTaskId == task.Id).OrderBy(t => t.DueDate).ToListAsync();
    }

    /// <summary>In the database and in both organizations, so that a notification for anyone counts.</summary>
    private async Task<List<Notification>> StoredNotificationsAsync(string type, string title = "")
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Notifications
            .Where(n => (n.OrganizationId == First.Id || n.OrganizationId == Second.Id) && n.Type == type && n.Title.StartsWith(title))
            .ToListAsync();
    }
}
