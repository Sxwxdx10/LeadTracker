using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.DTOs;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

public class TaskLifecycleTests : TwoOrganizationsTest
{
    private static readonly DateTime Due = new(2027, 3, 10, 14, 0, 0, DateTimeKind.Utc);

    public TaskLifecycleTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    private Guid Assignee => First.Member.BusinessUser.Id;

    [Fact]
    public async Task Task_IsCreatedEditedCompletedAndDeleted()
    {
        var created = await CreateAsync(new { title = "Call back", description = "About the quote", type = "Call", dueDate = Due, priority = "High", leadId = First.Lead.Id, assignedUserId = Assignee });
        created.Should().BeEquivalentTo(new { Title = "Call back", Description = "About the quote", Status = "Pending", DueDate = Due, Priority = "High", LeadId = First.Lead.Id, LeadTitle = First.Lead.Title, AssignedUserId = Assignee });
        (await GetAsync<TaskResponseDto>($"/api/tasks/{created.Id}")).Should().BeEquivalentTo(created,
            options => options.Excluding(task => task.CreatedAt).Excluding(task => task.UpdatedAt), "PostgreSQL rounds those two");

        var edited = await EditAsync(created.Id, new { title = "Send the quote", type = "Email", status = "Pending", dueDate = Due.AddDays(1), priority = "Low", leadId = First.Lead.Id, assignedUserId = First.Admin.BusinessUser.Id });
        edited.Should().BeEquivalentTo(new { Title = "Send the quote", Description = (string?)null, Type = "Email", DueDate = Due.AddDays(1), Priority = "Low", AssignedUserId = First.Admin.BusinessUser.Id });

        using var client = Fixture.CreateClient(First.Member);
        var answer = await client.PostAsJsonAsync($"/api/tasks/{created.Id}/complete", new { notes = "Accepted", durationMinutes = 25 });
        answer.StatusCode.Should().Be(HttpStatusCode.OK);
        var completed = await GetAsync<TaskResponseDto>($"/api/tasks/{created.Id}");
        completed.Should().BeEquivalentTo(new { Status = "Completed", IsCompleted = true, Notes = "Accepted", DurationMinutes = 25 });
        completed.CompletedAt.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));

        (await client.DeleteAsync($"/api/tasks/{created.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.GetAsync($"/api/tasks/{created.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await StoredAsync(created.Id)).Should().BeNull();
    }

    [Theory]
    [InlineData("searchTerm=QUOTE", "Quote")]
    [InlineData("leadId={otherLead}", "Quote")]
    [InlineData("assignedUserId={admin}", "Visit")]
    [InlineData("type=Email", "Quote")]
    [InlineData("status=Completed", "Visit")]
    [InlineData("priority=Urgent", "Report")]
    [InlineData("dueFrom=2027-03-11T14:00:00Z", "Visit", "Report")]
    [InlineData("dueTo=2027-03-11T14:00:00Z", "Quote", "Visit")]
    [InlineData("dueFrom=2027-03-11T00:00:00&dueTo=2027-03-11T23:59:59", "Visit")]
    [InlineData("dueFrom=2027-03-11", "Visit", "Report")]
    [InlineData("dueFrom=2027-03-11T09:00:00-05:00&dueTo=2027-03-11T09:00:00-05:00", "Visit")]
    [InlineData("sortBy=title&sortDirection=desc", "Visit", "Report", "Quote")]
    [InlineData("pageSize=2&pageNumber=2", "Report")]
    public async Task Filters_ReturnTheMatchingTasksInOrder(string query, params string[] expected)
    {
        var otherLead = await AddLeadAsync();
        await RemoveSeededTaskAsync();
        await CreateAsync(new { title = "Quote", type = "Email", dueDate = Due, leadId = otherLead, assignedUserId = Assignee });
        var visit = await CreateAsync(new { title = "Visit", type = "Meeting", dueDate = Due.AddDays(1), leadId = First.Lead.Id, assignedUserId = First.Admin.BusinessUser.Id });
        await CreateAsync(new { title = "Report", type = "Call", dueDate = Due.AddDays(2), priority = "Urgent", assignedUserId = Assignee });
        using (var client = Fixture.CreateClient(First.Member))
        {
            (await client.PostAsync($"/api/tasks/{visit.Id}/complete", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        query = query.Replace("{otherLead}", otherLead.ToString()).Replace("{admin}", First.Admin.BusinessUser.Id.ToString()).Replace("+", "%2B");
        var page = await GetAsync<TaskListResponseDto>($"/api/tasks?{query}");

        page.Data.Select(task => task.Title).Should().Equal(expected);
        page.TotalCount.Should().Be(query.Contains("pageSize") ? 3 : expected.Length);
    }

    [Theory]
    [InlineData("2027-03-10T14:00:00Z")]
    [InlineData("2027-03-10T09:00:00-05:00")]
    [InlineData("2027-03-10T14:00:00")]
    public async Task Dates_AreKeptWithAndWithoutATimeZone(string date)
    {
        var body = new { title = "Dated", type = "Call", status = "Completed", dueDate = date, completedAt = date, reminderAt = date, isRecurring = true, recurrencePattern = "Weekly", recurrenceEndDate = date, assignedUserId = Assignee };

        var created = await CreateAsync(body);
        created.Should().BeEquivalentTo(new { DueDate = Due, ReminderAt = Due, RecurrenceEndDate = Due });

        var other = await CreateAsync(new { title = "Other", type = "Call", dueDate = Due.AddMonths(1), assignedUserId = Assignee });
        var edited = await EditAsync(other.Id, body);
        edited.Should().BeEquivalentTo(new { DueDate = Due, CompletedAt = Due, ReminderAt = Due, RecurrenceEndDate = Due });
    }

    [Fact]
    public async Task EditingTheStatus_KeepsTheCompletionDateInStep()
    {
        var task = await CreateAsync(new { title = "Status", type = "Call", dueDate = Due, assignedUserId = Assignee });

        (await EditAsync(task.Id, Body("Completed"))).CompletedAt.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
        (await EditAsync(task.Id, Body("Pending"))).CompletedAt.Should().BeNull();

        object Body(string status) => new { title = "Status", type = "Call", status, dueDate = Due, assignedUserId = Assignee };
    }

    [Fact]
    public async Task RecurrencePatternThatIsTooLong_IsRefused()
    {
        using var client = Fixture.CreateClient(First.Member);

        var answer = await client.PostAsJsonAsync("/api/tasks", new { title = "Repeat", type = "Call", dueDate = Due, isRecurring = true, recurrencePattern = new string('x', 21), assignedUserId = Assignee });

        answer.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    // A task due at 23:30 on March 9, one at 00:30 and one at 23:30 on March 10, then one at 00:30 on March 11, all in UTC.
    // Toronto is 5 hours behind UTC, or 4 from March 14, 2027.
    [Theory]
    [InlineData("2027-03-09T23:59:59Z", null, "9 late", "10 early,10 late,11 early", "")]
    [InlineData("2027-03-10T00:00:00Z", null, "10 early,10 late", "11 early", "9 late")]
    [InlineData("2027-03-10T00:00:00Z", "America/Toronto", "9 late,10 early", "10 late,11 early", "")]
    [InlineData("2027-03-10T04:59:59Z", "America/Toronto", "9 late,10 early", "10 late,11 early", "")]
    [InlineData("2027-03-10T05:00:00Z", "America/Toronto", "10 late,11 early", "", "10 early,9 late")]
    [InlineData("2027-03-10T00:00:00Z", "Not/AZone", "10 early,10 late", "11 early", "9 late")]
    public async Task MyDay_FollowsTheDayWhereTheUserIs(string now, string? timeZone, string today, string week, string overdue)
    {
        await AddTasksAroundMidnightAsync();
        Fixture.Clock.Now = DateTimeOffset.Parse(now);

        Titles(await GetAsync<MyDayTasksResponseDto>($"/api/tasks/my-day{(timeZone == null ? "" : $"?timeZone={timeZone}")}"))
            .Should().Equal(today, week, overdue);
    }

    [Fact]
    public async Task MyDay_WithoutATimeZone_UsesTheOneOfTheOrganization()
    {
        await AddTasksAroundMidnightAsync();
        await using (var context = Fixture.CreateUnfilteredContext())
        {
            (await context.Organizations.SingleAsync(organization => organization.Id == First.Id)).TimeZone = "America/Toronto";
            await context.SaveChangesAsync();
        }

        Fixture.Clock.Now = DateTimeOffset.Parse("2027-03-10T00:00:00Z");

        Titles(await GetAsync<MyDayTasksResponseDto>("/api/tasks/my-day")).Should().Equal("9 late,10 early", "10 late,11 early", "");
    }

    [Fact]
    public async Task MyDay_LeavesOutDoneTasksAndThoseOfOthers()
    {
        await RemoveSeededTaskAsync();
        var done = await CreateAsync(new { title = "Done", type = "Call", dueDate = Due, assignedUserId = Assignee });
        await EditAsync(done.Id, new { title = "Done", type = "Call", status = "Completed", dueDate = Due, assignedUserId = Assignee });
        var cancelled = await CreateAsync(new { title = "Cancelled", type = "Call", dueDate = Due, assignedUserId = Assignee });
        await EditAsync(cancelled.Id, new { title = "Cancelled", type = "Call", status = "Cancelled", dueDate = Due, assignedUserId = Assignee });
        await CreateAsync(new { title = "Not mine", type = "Call", dueDate = Due, assignedUserId = First.Admin.BusinessUser.Id });
        await CreateAsync(new { title = "Mine", type = "Call", dueDate = Due, assignedUserId = Assignee });
        Fixture.Clock.Now = new DateTimeOffset(Due);

        Titles(await GetAsync<MyDayTasksResponseDto>("/api/tasks/my-day")).Should().Equal("Mine", "", "");
    }

    [Fact]
    public async Task DeletingARepeatingTask_KeepsTheTasksItCreated()
    {
        var repeating = await CreateAsync(new { title = "Weekly call", type = "Call", dueDate = Due, isRecurring = true, recurrencePattern = "Weekly", assignedUserId = Assignee });
        var created = await AddOccurrenceAsync(repeating.Id, First.Lead.Id);

        using var client = Fixture.CreateClient(First.Member);
        (await client.DeleteAsync($"/api/tasks/{repeating.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await StoredAsync(repeating.Id)).Should().BeNull();
        (await StoredAsync(created))!.ParentTaskId.Should().BeNull();
    }

    [Fact]
    public async Task DeletingALeadWithoutTasks_NeedsNoList()
    {
        var lead = await AddLeadAsync();

        (await DeleteLeadAsync(lead)).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await LeadExistsAsync(lead)).Should().BeFalse();
    }

    [Fact]
    public async Task DeletingALeadWithTasks_NeedsTheListAndTwoConfirmations()
    {
        var lead = First.Lead.Id;
        var repeating = await CreateAsync(new { title = "Weekly call", type = "Call", dueDate = Due, isRecurring = true, recurrencePattern = "Weekly", leadId = lead, assignedUserId = Assignee });
        var occurrence = await AddOccurrenceAsync(repeating.Id, lead);
        var onOtherLead = await AddOccurrenceAsync(repeating.Id, await AddLeadAsync());
        var all = new[] { First.Task.Id, repeating.Id, occurrence };

        await RefusedAsync(null);
        await RefusedAsync(new { confirmedTwice = true });
        await RefusedAsync(new { confirmedTaskIds = all });
        await RefusedAsync(new { confirmedTaskIds = all, confirmedTwice = false });
        await RefusedAsync(new { confirmedTaskIds = all.Skip(1), confirmedTwice = true });

        (await DeleteLeadAsync(lead, new { confirmedTaskIds = all, confirmedTwice = true })).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await LeadExistsAsync(lead)).Should().BeFalse();
        foreach (var id in all)
        {
            (await StoredAsync(id)).Should().BeNull();
        }

        (await StoredAsync(onOtherLead))!.ParentTaskId.Should().BeNull("it belongs to a lead that stays");
        (await StoredAsync(Second.Task.Id)).Should().NotBeNull();

        async Task RefusedAsync(object? confirmation)
        {
            var answer = await DeleteLeadAsync(lead, confirmation);
            answer.StatusCode.Should().Be(HttpStatusCode.Conflict);
            var tasks = (await answer.Content.ReadFromJsonAsync<JsonNode>())!["tasks"]!.AsArray();
            tasks.Select(task => task!["id"]!.GetValue<Guid>()).Should().BeEquivalentTo(all);
            tasks.Select(task => task!["title"]!.GetValue<string>()).Should().Contain("Weekly call");
            (await LeadExistsAsync(lead)).Should().BeTrue();
            (await StoredAsync(First.Task.Id)).Should().NotBeNull();
        }
    }

    private static string[] Titles(MyDayTasksResponseDto day)
    {
        new[] { day.TotalTodayCount, day.TotalThisWeekCount, day.TotalOverdueCount }
            .Should().Equal(day.TodayTasks.Count, day.ThisWeekTasks.Count, day.OverdueTasks.Count);
        return new[] { day.TodayTasks, day.ThisWeekTasks, day.OverdueTasks }
            .Select(tasks => string.Join(",", tasks.Select(task => task.Title))).ToArray();
    }

    private async Task AddTasksAroundMidnightAsync()
    {
        await RemoveSeededTaskAsync();
        foreach (var (title, date) in new[] { ("9 late", "2027-03-09T23:30:00Z"), ("10 early", "2027-03-10T00:30:00Z"), ("10 late", "2027-03-10T23:30:00Z"), ("11 early", "2027-03-11T00:30:00Z") })
        {
            await CreateAsync(new { title, type = "Call", dueDate = date, assignedUserId = Assignee });
        }
    }

    private async Task<TaskResponseDto> CreateAsync(object body)
    {
        using var client = Fixture.CreateClient(First.Member);
        var answer = await client.PostAsJsonAsync("/api/tasks", body);
        answer.StatusCode.Should().Be(HttpStatusCode.Created, await answer.Content.ReadAsStringAsync());
        return (await answer.Content.ReadFromJsonAsync<TaskResponseDto>())!;
    }

    private async Task<TaskResponseDto> EditAsync(Guid id, object body)
    {
        using var client = Fixture.CreateClient(First.Member);
        var answer = await client.PutAsJsonAsync($"/api/tasks/{id}", body);
        answer.StatusCode.Should().Be(HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
        return await GetAsync<TaskResponseDto>($"/api/tasks/{id}");
    }

    private async Task<T> GetAsync<T>(string url)
    {
        using var client = Fixture.CreateClient(First.Member);
        var answer = await client.GetAsync(url);
        answer.StatusCode.Should().Be(HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
        return (await answer.Content.ReadFromJsonAsync<T>())!;
    }

    private async Task<HttpResponseMessage> DeleteLeadAsync(Guid id, object? confirmation = null)
    {
        using var client = Fixture.CreateClient(First.Member);
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/leads/{id}");
        if (confirmation != null)
        {
            request.Content = JsonContent.Create(confirmation);
        }

        return await client.SendAsync(request);
    }

    private async Task<Guid> AddLeadAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        var lead = new Core.Entities.Lead { OrganizationId = First.Id, StageId = First.Stage.Id, Title = "Other lead", FirstName = "Other", LastName = "Lead", Email = "other.lead@example.test" };
        context.Leads.Add(lead);
        await context.SaveChangesAsync();
        return lead.Id;
    }

    /// <summary>A task like the ones the repeating job creates from <paramref name="parent"/>.</summary>
    private async Task<Guid> AddOccurrenceAsync(Guid parent, Guid lead)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        var task = new Core.Entities.Task { OrganizationId = First.Id, Title = "Weekly call", DueDate = Due.AddDays(7), LeadId = lead, AssignedUserId = Assignee, ParentTaskId = parent };
        context.Tasks.Add(task);
        await context.SaveChangesAsync();
        return task.Id;
    }

    private async Task RemoveSeededTaskAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        await context.Tasks.Where(task => task.Id == First.Task.Id).ExecuteDeleteAsync();
    }

    private async Task<Core.Entities.Task?> StoredAsync(Guid id)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Tasks.SingleOrDefaultAsync(task => task.Id == id);
    }

    private async Task<bool> LeadExistsAsync(Guid id)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Leads.AnyAsync(lead => lead.Id == id);
    }
}
