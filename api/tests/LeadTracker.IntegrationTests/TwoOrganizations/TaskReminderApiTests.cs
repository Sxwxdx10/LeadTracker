using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Hangfire.States;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

public class TaskReminderApiTests : TwoOrganizationsTest
{
    public TaskReminderApiTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task CreatingATaskWithAReminder_Returns201AndSchedulesExactlyOneJob()
    {
        using var client = Fixture.CreateClient(First.Member);
        var dueDate = DateTime.UtcNow.Date.AddDays(3);
        var request = new CreateTaskDto
        {
            Title = "Call back",
            DueDate = dueDate,
            LeadId = First.Lead.Id,
            AssignedUserId = First.Member.BusinessUser.Id,
            HasReminder = true,
            ReminderMinutesBefore = 90
        };

        var response = await client.PostAsJsonAsync("/api/tasks", request);

        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        var created = (await response.Content.ReadFromJsonAsync<TaskResponseDto>())!;

        var recorded = Fixture.Jobs.Jobs.Should().ContainSingle().Subject;
        recorded.Job.Method.Name.Should().Be(nameof(ITaskReminderService.SendTaskReminderAsync));
        recorded.Job.Args.Should().Equal(created.Id);
        recorded.State.Should().BeOfType<ScheduledState>()
            .Which.EnqueueAt.Should().Be(dueDate.AddMinutes(-90));

        await using var context = Fixture.CreateUnfilteredContext();
        var stored = await context.Tasks.SingleAsync(task => task.Id == created.Id);
        stored.OrganizationId.Should().Be(First.Id);
        stored.ReminderAt.Should().Be(dueDate.AddMinutes(-90));
        Fixture.Emails.Emails.Should().BeEmpty();
    }
    [Fact]
    public async Task SchedulingAReminder_WhenHangfireIsDisabled_DoesNotFail()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        var task = await context.Tasks.SingleAsync(task => task.Id == First.Task.Id);
        task.HasReminder = true;
        await context.SaveChangesAsync();
        using var scope = Fixture.Services.CreateScope();
        var notifications = scope.ServiceProvider.GetRequiredService<INotificationService>();
        var service = new TaskReminderService(context, Fixture.Emails, notifications,
            NullLogger<TaskReminderService>.Instance, new ConfigurationBuilder().Build(), Fixture.Clock, backgroundJobs: null);

        await service.ScheduleTaskReminderAsync(task.Id);

        task.ReminderAt.Should().Be(task.DueDate.AddMinutes(-60));
        task.ReminderSent.Should().BeFalse();
    }
}
