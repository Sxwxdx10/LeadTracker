using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Hangfire;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// A due reminder tells its assignee once, in the app and by email, and nobody else. The jobs run as in production.
/// </summary>
public class ReminderLifecycleTests : TwoOrganizationsTest
{
    private static readonly DateTime Due = new DateTime(2027, 3, 10, 14, 0, 0, DateTimeKind.Utc).AddTicks(1_234_560);
    private static readonly DateTime Reminder = Due.AddHours(-1);

    public ReminderLifecycleTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    private SeededUser Assignee => First.Member;

    [Fact]
    public async Task DueReminder_TellsItsAssigneeOnce_AndNobodyElse()
    {
        await ChangeAsync(context => context.Organizations.Where(o => o.Id == First.Id).ExecuteUpdateAsync(o => o.SetProperty(x => x.TimeZone, "America/Toronto")));
        var task = await CreateAsync();

        await RunJobsAtAsync(Reminder.AddMinutes(-1));
        await ExpectRemindersAsync(0);

        await RunJobsAtAsync(Reminder);
        var notification = (await NotificationsOfAsync(Assignee)).Should().ContainSingle().Subject;
        notification.Should().BeEquivalentTo(new
        {
            Title = "Rappel: Call back", RelatedTaskId = task.Id, RelatedLeadId = First.Lead.Id, OrganizationId = First.Id, IsRead = false
        });
        notification.Message.Should().Contain("10/03/2027 à 09:00", "the organization is in Toronto");
        Fixture.Emails.Emails.Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            ToEmail = Assignee.BusinessUser.Email, TaskTitle = "Call back", TaskDueDate = Due.AddHours(-5), OrganizationName = First.Organization.Name,
            LeadTitle = First.Lead.Title, TaskUrl = $"http://localhost:3000/leads/{First.Lead.Id}"
        });
        foreach (var other in new[] { First.Admin, Second.Admin, Second.Member })
        {
            (await NotificationsOfAsync(other)).Should().BeEmpty();
        }

        // Hangfire may run a job again, for example after a restart.
        await SendReminderAsync(task.Id);
        await RunJobsAtAsync(Due.AddDays(1));
        await ExpectRemindersAsync(1);
    }

    [Fact]
    public async Task FailedEmail_IsRetried_WithoutASecondNotification()
    {
        await CreateAsync();
        Fixture.Emails.IsDown = true;

        // Hangfire retries a job that throws.
        await FluentActions.Awaiting(() => RunJobsAtAsync(Reminder)).Should().ThrowAsync<InvalidOperationException>();
        await FluentActions.Awaiting(() => RunJobsAtAsync(Reminder)).Should().ThrowAsync<InvalidOperationException>();
        GlobalJobFilters.Filters.Should().Contain(filter => filter.Instance is AutomaticRetryAttribute);
        (await NotificationsOfAsync(Assignee)).Should().ContainSingle();

        Fixture.Emails.IsDown = false;
        await RunJobsAtAsync(Reminder.AddMinutes(5));
        await ExpectRemindersAsync(1);
    }

    [Theory]
    [InlineData("completed")]
    [InlineData("moved")]
    [InlineData("turned off")]
    public async Task FailedEmail_IsNotRetried_WhenTheReminderIsNoLongerWanted(string change)
    {
        var task = await CreateAsync();
        Fixture.Emails.IsDown = true;
        await FluentActions.Awaiting(() => RunJobsAtAsync(Reminder)).Should().ThrowAsync<InvalidOperationException>();

        await ApplyAsync(change, task.Id);
        Fixture.Emails.IsDown = false;
        await RunJobsAtAsync(Reminder.AddMinutes(5));

        Fixture.Emails.Emails.Should().BeEmpty();
    }

    [Theory]
    [InlineData("moved", 2)]
    [InlineData("moved", -2)]
    public async Task MovedTask_IsRemindedAtTheNewTimeOnly(string change, int days)
    {
        var task = await CreateAsync();
        await ApplyAsync(change, task.Id, days);

        await RunJobsAtAsync(Reminder.AddDays(Math.Min(days, 0)).AddMinutes(-1));
        await ExpectRemindersAsync(0);
        await RunJobsAtAsync(Reminder.AddDays(Math.Min(days, 0)));
        await ExpectRemindersAsync(days < 0 ? 1 : 0);
        await RunJobsAtAsync(Reminder.AddDays(3));
        await ExpectRemindersAsync(1);
    }

    [Theory]
    [InlineData("completed")]
    [InlineData("cancelled")]
    [InlineData("deleted")]
    [InlineData("turned off")]
    [InlineData("assignee deactivated")]
    [InlineData("organization deactivated")]
    public async Task ReminderThatIsNoLongerWanted_IsNotSent(string change)
    {
        var task = await CreateAsync();
        await ApplyAsync(change, task.Id);

        await RunJobsAtAsync(Due);

        await ExpectRemindersAsync(0);
    }

    [Fact]
    public async Task ReassignedTask_RemindsTheNewAssigneeOnly()
    {
        var task = await CreateAsync();
        await EditAsync(task.Id, body => body["assignedUserId"] = First.Admin.BusinessUser.Id);

        await RunJobsAtAsync(Reminder);

        (await NotificationsOfAsync(First.Admin)).Should().ContainSingle();
        (await NotificationsOfAsync(Assignee)).Should().BeEmpty();
        Fixture.Emails.Emails.Should().ContainSingle().Which.Should().BeOfType<TaskReminderEmail>().Which.ToEmail.Should().Be(First.Admin.BusinessUser.Email);
    }

    [Fact]
    public async Task ReminderAlreadySent_IsSentAgainOnlyWhenItChanges()
    {
        var task = await CreateAsync();
        await RunJobsAtAsync(Reminder);

        // Like a client that does not know when the reminder was, nor that it was sent.
        await EditAsync(task.Id, body => { body["notes"] = "Left a message"; body.Remove("reminderAt"); body.Remove("reminderSent"); });
        await SendReminderAsync(task.Id);
        await RunJobsAtAsync(Reminder.AddMinutes(10));
        await ExpectRemindersAsync(1);

        await EditAsync(task.Id, body => body["hasReminder"] = false);
        await EditAsync(task.Id, body => body["hasReminder"] = true);
        await RunJobsAtAsync(Reminder.AddMinutes(20));
        await ExpectRemindersAsync(2);

        await EditAsync(task.Id, body => { body["reminderMinutesBefore"] = 15; body.Remove("reminderAt"); });
        await RunJobsAtAsync(Due.AddMinutes(-15));
        await ExpectRemindersAsync(3);
    }

    [Fact]
    public async Task JobsForTheSameReminder_RunningTogether_SendItOnce()
    {
        var task = await CreateAsync();
        Fixture.Clock.Now = Reminder;

        await RunDuringAChangeAsync(
            tasks => tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.Notes, "Held")),
            () => SendReminderAsync(task.Id), () => SendReminderAsync(task.Id));

        await RunJobsAtAsync(Reminder);
        await ExpectRemindersAsync(1);
    }

    [Fact]
    public async Task TaskMovedWhileItsReminderStarts_IsRemindedAtTheNewTimeOnly()
    {
        var task = await CreateAsync();
        Fixture.Clock.Now = Reminder;

        await RunDuringAChangeAsync(
            tasks => tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t
                .SetProperty(x => x.DueDate, Due.AddDays(2)).SetProperty(x => x.ReminderAt, Reminder.AddDays(2))),
            () => SendReminderAsync(task.Id));

        await ExpectRemindersAsync(0);
        Fixture.Clock.Now = Reminder.AddDays(2);
        await SendReminderAsync(task.Id);
        await RunJobsAtAsync(Reminder.AddDays(2));
        await ExpectRemindersAsync(1);
    }

    [Fact]
    public async Task TaskReassignedWhileItsReminderStarts_RemindsTheNewAssigneeOnly()
    {
        var task = await CreateAsync();
        Fixture.Clock.Now = Reminder;

        await RunDuringAChangeAsync(
            tasks => tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.AssignedUserId, First.Admin.BusinessUser.Id)),
            () => SendReminderAsync(task.Id));

        await RunJobsAtAsync(Reminder);
        await ExpectRemindersAsync(1);
        (await NotificationsOfAsync(First.Admin)).Should().ContainSingle();
    }

    [Fact]
    public async Task ReminderSentWhileItsTaskIsMoved_IsSentAgainAtTheNewTime()
    {
        var task = await CreateAsync();

        await RunDuringAChangeAsync(
            tasks => tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(t => t.SetProperty(x => x.ReminderSent, true)),
            () => ApplyAsync("moved", task.Id));

        await RunJobsAtAsync(Reminder.AddDays(2));
        await ExpectRemindersAsync(1);
    }

    [Fact]
    public async Task ReminderWhoseEmailCannotBePlanned_IsRetriedInFull()
    {
        var task = await CreateAsync();
        Fixture.Jobs.IsDown = true;
        await FluentActions.Awaiting(() => RunJobsAtAsync(Reminder)).Should().ThrowAsync<BackgroundJobClientException>();
        await ExpectRemindersAsync(0);

        Fixture.Jobs.IsDown = false;
        await RunJobsAtAsync(Reminder);
        await ExpectRemindersAsync(1);
    }

    [Theory]
    [InlineData("t")]
    [InlineData("😀")]
    public async Task LongestTitle_FitsInEveryNotification(string letter)
    {
        var title = string.Concat(Enumerable.Repeat(letter, 200 / letter.Length));
        var task = await CreateAsync(title);
        await EditAsync(task.Id, body => body["assignedUserId"] = First.Admin.BusinessUser.Id);
        await RunJobsAtAsync(Reminder);

        (await NotificationsOfAsync(Assignee, "TaskAssigned")).Should().ContainSingle().Which.Title.Should().StartWith($"Nouvelle tâche: {letter}{letter}").And.EndWith($"{letter}...").And.Subject.Length.Should().BeInRange(199, 200);
        (await NotificationsOfAsync(First.Admin, "TaskAssigned")).Should().ContainSingle().Which.Title.Should().StartWith($"Tâche réassignée: {letter}{letter}");
        (await NotificationsOfAsync(First.Admin)).Should().ContainSingle().Which.Title.Should().StartWith($"Rappel: {letter}{letter}");
    }

    [Fact]
    public async Task Notifications_AreListedReadAndDeletedByTheirOwnerOnly()
    {
        await ChangeAsync(context => context.Notifications.Where(n => n.OrganizationId == First.Id).ExecuteDeleteAsync());
        await CreateAsync("One");
        await CreateAsync("Two");
        await RunJobsAtAsync(Reminder);
        using var owner = Fixture.CreateClient(Assignee);
        using var colleague = Fixture.CreateClient(First.Admin);

        var page = (await owner.GetFromJsonAsync<NotificationListResponseDto>("/api/notifications?pageSize=3&pageNumber=2"))!;
        page.Should().BeEquivalentTo(new { TotalCount = 4, UnreadCount = 4, Page = 2, TotalPages = 2, HasPreviousPage = true, HasNextPage = false });
        page.Data.Should().ContainSingle();
        var reminders = await NotificationsOfAsync(Assignee);
        reminders.Select(n => n.RelatedTaskTitle).Should().BeEquivalentTo("One", "Two");
        reminders.Should().BeInDescendingOrder(n => n.CreatedAt);
        var id = reminders[0].Id;

        (await colleague.GetAsync($"/api/notifications/{id}")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await colleague.PutAsync($"/api/notifications/{id}/read", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await colleague.DeleteAsync($"/api/notifications/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await colleague.PutAsync("/api/notifications/mark-all-read", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await UnreadAsync(owner)).Should().Be(4);

        (await owner.PutAsync($"/api/notifications/{id}/read", null)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        var read = (await owner.GetFromJsonAsync<NotificationResponseDto>($"/api/notifications/{id}"))!;
        read.IsRead.Should().BeTrue();
        read.ReadAt.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
        (await UnreadAsync(owner)).Should().Be(3);
        (await owner.GetFromJsonAsync<NotificationListResponseDto>("/api/notifications?unreadOnly=true"))!.Data.Should().HaveCount(3).And.NotContain(n => n.Id == id);

        var marked = await (await owner.PutAsync("/api/notifications/mark-all-read", null)).Content.ReadFromJsonAsync<JsonObject>();
        marked!["markedCount"]!.GetValue<int>().Should().Be(3);
        (await UnreadAsync(owner)).Should().Be(0);

        (await owner.DeleteAsync($"/api/notifications/{id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await owner.GetAsync($"/api/notifications/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await NotificationsOfAsync(Assignee)).Should().ContainSingle();
    }

    [Theory]
    [InlineData("pageNumber=0")]
    [InlineData("pageSize=0")]
    [InlineData("pageSize=101")]
    public async Task Notifications_WithAPageThatDoesNotExist_AreRefused(string query)
    {
        using var client = Fixture.CreateClient(Assignee);
        (await client.GetAsync($"/api/notifications?{query}")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    private async Task<TaskResponseDto> CreateAsync(string title = "Call back")
    {
        Fixture.Clock.Now = Due.AddDays(-7);
        using var client = Fixture.CreateClient(First.Admin);
        var answer = await client.PostAsJsonAsync("/api/tasks", new { title, dueDate = Due, reminderMinutesBefore = 60, leadId = First.Lead.Id, assignedUserId = Assignee.BusinessUser.Id });
        answer.StatusCode.Should().Be(HttpStatusCode.Created, await answer.Content.ReadAsStringAsync());
        return (await answer.Content.ReadFromJsonAsync<TaskResponseDto>())!;
    }

    private async Task EditAsync(Guid id, Action<JsonObject> change)
    {
        using var client = Fixture.CreateClient(First.Admin);
        var body = (await client.GetFromJsonAsync<JsonObject>($"/api/tasks/{id}"))!;
        change(body);
        var answer = await client.PutAsJsonAsync($"/api/tasks/{id}", body);
        answer.StatusCode.Should().Be(HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
    }

    private async Task ApplyAsync(string change, Guid id, int days = 2)
    {
        using var client = Fixture.CreateClient(First.Admin);
        switch (change)
        {
            case "moved":
                await EditAsync(id, body => { body["dueDate"] = Due.AddDays(days); body.Remove("reminderAt"); });
                break;
            case "completed":
                (await client.PostAsync($"/api/tasks/{id}/complete", null)).EnsureSuccessStatusCode();
                break;
            case "cancelled":
                await EditAsync(id, body => body["status"] = "Cancelled");
                break;
            case "deleted":
                (await client.DeleteAsync($"/api/tasks/{id}")).EnsureSuccessStatusCode();
                break;
            case "turned off":
                await EditAsync(id, body => body["hasReminder"] = false);
                break;
            case "assignee deactivated":
                await ChangeAsync(context => context.BusinessUsers.Where(u => u.Id == Assignee.BusinessUser.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.IsActive, false)));
                break;
            case "organization deactivated":
                await ChangeAsync(context => context.Organizations.Where(o => o.Id == First.Id).ExecuteUpdateAsync(o => o.SetProperty(x => x.IsActive, false)));
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(change), change, null);
        }
    }

    private async Task RunJobsAtAsync(DateTime time)
    {
        Fixture.Clock.Now = time;
        await Fixture.RunDueJobsAsync();
        Fixture.Clock.Now = time.AddSeconds(30); // The email leaves a few seconds after the notification
        await Fixture.RunDueJobsAsync();
    }

    private async Task SendReminderAsync(Guid taskId)
    {
        await using var scope = Fixture.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ITaskReminderService>().SendTaskReminderAsync(taskId);
    }

    /// <summary>In the database, so that a reminder sent to anyone counts.</summary>
    private async Task ExpectRemindersAsync(int count)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        var organizations = new[] { First.Id, Second.Id };
        (await context.Notifications.CountAsync(n => organizations.Contains(n.OrganizationId) && n.Type == "TaskReminder")).Should().Be(count);
        Fixture.Emails.Emails.Should().HaveCount(count).And.AllBeOfType<TaskReminderEmail>();
    }

    private async Task<List<NotificationResponseDto>> NotificationsOfAsync(SeededUser user, string type = "TaskReminder")
    {
        using var client = Fixture.CreateClient(user);
        var answer = (await client.GetFromJsonAsync<NotificationListResponseDto>("/api/notifications?pageSize=100"))!;
        return answer.Data.Where(n => n.Type == type && n.Title != "First notification" && n.Title != "Second notification").ToList();
    }

    /// <summary>
    /// Starts the actions while another transaction changes the task: they wait for it, and go on once the change is stored.
    /// </summary>
    private async Task RunDuringAChangeAsync(Func<DbSet<Core.Entities.Task>, Task> change, params Func<Task>[] actions)
    {
        Task[] running;
        await using (var context = Fixture.CreateUnfilteredContext())
        await using (var activity = Fixture.CreateUnfilteredContext()) // A transaction sees the same activity until its end
        {
            await using var transaction = await context.Database.BeginTransactionAsync();
            await change(context.Tasks);
            running = actions.Select(action => action()).ToArray();
            for (var waiting = 0; waiting < running.Length; await Task.Delay(20))
            {
                running.Should().NotContain(action => action.IsCompleted, "every action waits for the change");
                waiting = await activity.Database.SqlQuery<int>(
                    $"SELECT count(*)::int AS \"Value\" FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'").SingleAsync();
            }
            await transaction.CommitAsync();
        }
        await Task.WhenAll(running);
    }

    private static async Task<int> UnreadAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<UnreadCountResponseDto>("/api/notifications/unread-count"))!.Count;

    private async Task ChangeAsync(Func<LeadTracker.Infrastructure.LeadTrackerDbContext, Task> change)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        await change(context);
    }
}
