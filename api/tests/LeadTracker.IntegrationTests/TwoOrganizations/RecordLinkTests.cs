using System.Text.Json;
using FluentAssertions;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// What a link between records may not carry over to another organization, where
/// <see cref="IsolationCases"/> cannot show it: emails, and the import that needs Google.
/// </summary>
public class RecordLinkTests : TwoOrganizationsTest
{
    public RecordLinkTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task GoogleSheetsImport_WithAnotherOrganizationsStage_IsRefusedBeforeTheDownload()
    {
        const string sheetUrl = "https://docs.google.com/spreadsheets/d/not-a-sheet/edit";

        var refused = await Probe("POST api/lead-import/google-sheets").IsRefusedAndStoresNothing(new
        {
            sheetUrl,
            mapping = new { sheetUrl, defaultStageId = Second.Stage.Id }
        });

        refused.Body.Should().Contain("Stage not found");
    }

    [Fact]
    public async Task GoogleSheetsImport_ForAnotherOrganizationsUser_IsRefusedBeforeTheDownload()
    {
        const string sheetUrl = "https://docs.google.com/spreadsheets/d/not-a-sheet/edit";
        var nextStep = new { title = "Call", type = "Call", dueDate = "2099-05-04T14:00:00Z", assignedUserId = Second.Member.BusinessUser.Id };

        var refused = await Probe("POST api/lead-import/google-sheets").IsRefusedAndStoresNothing(new { sheetUrl, mapping = new { sheetUrl, nextStep } });

        refused.Body.Should().Contain("User not found");
    }

    [Fact]
    public async Task InvitationEmails_HoldOnlyTheInvitingOrganizationsData()
    {
        await Probe("POST api/users/invite").ExpectSuccessAsync(null,
            new { email = $"new@{First.Organization.Domain}.test", firstName = "New", lastName = "Person", role = "User" });
        await Probe("POST api/users/invitations/{invitationId}/resend").ExpectSuccessAsync(First.Invitation.Id, null);

        var emails = Fixture.Emails.Emails.Cast<UserInvitationEmail>().ToList();
        emails.Should().HaveCount(2).And.OnlyContain(email => email.OrganizationName == First.Organization.Name);
        ExpectEmailsHoldNothingOfSecond();
    }

    [Fact]
    public async Task PasswordResetEmail_IsSentOnlyForTheUsersOwnOrganization()
    {
        var email = First.Member.Account.Email;
        await Probe("POST api/auth/forgot-password").ExpectSuccessAsync(null, new { email, organizationDomain = First.Organization.Domain });
        Fixture.Emails.Emails.Should().ContainSingle().Which.Should().BeOfType<PasswordResetEmail>().Which.ToEmail.Should().Be(email);
        ExpectEmailsHoldNothingOfSecond();
        Fixture.Emails.Clear();

        await Probe("POST api/auth/forgot-password").SendAsync(null, new { email, organizationDomain = Second.Organization.Domain });

        Fixture.Emails.Emails.Should().BeEmpty("the user is not in that organization");
    }

    [Fact]
    public async Task ReminderEmail_HoldsOnlyTheTasksOrganizationsData()
    {
        await SendReminderAsync(First.Task.Id);

        var reminder = Fixture.Emails.Emails.Should().ContainSingle().Which.Should().BeOfType<TaskReminderEmail>().Subject;
        reminder.ToEmail.Should().Be(First.Member.BusinessUser.Email);
        reminder.LeadTitle.Should().Be(First.Lead.Title);
        reminder.OrganizationName.Should().Be(First.Organization.Name);
        ExpectEmailsHoldNothingOfSecond();
    }

    [Fact]
    public async Task ReminderEmail_WithAStoredLinkToAnotherOrganizationsLead_LeavesTheLeadOut()
    {
        await StoreAsync(task => task.LeadId = Second.Lead.Id);

        await SendReminderAsync(First.Task.Id);

        Fixture.Emails.Emails.Should().ContainSingle().Which.Should().BeOfType<TaskReminderEmail>()
            .Which.LeadTitle.Should().BeNull();
        ExpectEmailsHoldNothingOfSecond();
    }

    [Fact]
    public async Task ReminderEmail_ForATaskStoredWithAnotherOrganizationsUser_IsNotSent()
    {
        await StoreAsync(task => task.AssignedUserId = Second.Member.BusinessUser.Id);

        await SendReminderAsync(First.Task.Id);

        Fixture.Emails.Emails.Should().BeEmpty();
    }

    private IsolationProbe Probe(string endpoint) => new(endpoint, Fixture, First, Second);

    /// <summary>Links like these could be stored before the API refused them.</summary>
    private async Task StoreAsync(Action<Core.Entities.Task> change)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        change(await context.Tasks.SingleAsync(task => task.Id == First.Task.Id));
        await context.SaveChangesAsync();
    }

    private async Task SendReminderAsync(Guid taskId)
    {
        await StoreAsync(task => task.HasReminder = true);
        using var scope = Fixture.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ITaskReminderService>().SendTaskReminderAsync(taskId);
        Fixture.Clock.Now = DateTime.UtcNow.AddMinutes(1);
        await Fixture.RunDueJobsAsync();
    }

    private void ExpectEmailsHoldNothingOfSecond() =>
        Probe("GET none").ExpectNothingOfSecond(JsonSerializer.Serialize(Fixture.Emails.Emails));
}
