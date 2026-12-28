using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure.Services;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// What "organizations stay apart" means for each endpoint. The runner also checks, for every
/// case, that nothing stored for the second organization changed.
/// </summary>
public static class IsolationCases
{
    private static readonly DateTime Tomorrow = DateTime.UtcNow.Date.AddDays(1);

    /// <summary>
    /// Endpoints that touch no organization's records, each with the reason.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> NotApplicable = new Dictionary<string, string>
    {
        ["ANY health"] = "Reports only whether the service is up.",
        ["ANY health/ready"] = "Reports only whether the service is up.",
        ["ANY health/live"] = "Reports only whether the service is up.",
        ["GET api/Monitoring/health"] = "Reports only whether the service is up.",
        ["POST api/Leads/capture/transcript"] = "Turns the audio of the request into text: reads and stores nothing. VoiceNoteTests checks what leaves the server.",
        ["POST api/Auth/register"] = "Not signed in yet: creates a new organization.",
        ["POST api/Auth/register-with-invitation"] = "Not signed in yet: the secret invitation token decides the organization.",
        ["POST api/Auth/login"] = "Not signed in yet: the password and the organization are checked together.",
        ["POST api/Auth/refresh"] = "The secret refresh token decides the account.",
        ["POST api/Auth/logout"] = "The secret refresh token decides the session.",
        ["POST api/Auth/reset-password"] = "Not signed in: always gives the same answer.",
        ["POST api/Auth/forgot-password"] = "Not signed in: always gives the same answer.",
        ["POST api/Auth/confirm-reset-password"] = "Not signed in: the secret reset token decides the account.",
        ["GET api/Auth/validate-invitation"] = "Not signed in yet: the secret invitation token decides the invitation.",
        ["POST api/Users/accept-invitation"] = "Not signed in yet: the secret invitation token decides the organization.",
        ["POST api/lead-import/screenshot/extract"] = "Returns a fixed answer and reads no record.",
        ["POST api/lead-import/google-sheets/preview"] = "Downloads the sheet, then runs the same code as the CSV preview.",
        ["POST api/lead-import/google-sheets"] = "Downloads the sheet, then runs the same code as the CSV import. Its stage and its assigned user are checked in RecordLinkTests.",
        ["ANY kanbanhub/negotiate"] = "First step of the live Kanban connection, covered by its case.",
        ["POST mcp/"] = "One address for every tool of an AI assistant: AssistantTests runs each tool against the other organization.",
    };

    public static readonly IReadOnlyDictionary<string, Func<IsolationProbe, Task>> Covered = new Dictionary<string, Func<IsolationProbe, Task>>
    {
        // Access keys
        ["GET api/access-keys"] = p => p.AsMember().ShowsOnlyOwnData(p.First.AccessKey.Id),
        ["POST api/access-keys"] = p => p.ExpectSuccessAsync(null, new CreateAccessKeyDto { Name = "Assistant" }),
        ["DELETE api/access-keys/{id}"] = p => p.AsMember().OtherIdIsNotFound(o => o.AccessKey.Id),

        // Leads
        ["GET api/Leads"] = async p => Total(await p.ShowsOnlyOwnData(p.First.Lead.Id, "?searchTerm=lead"), 1),
        ["GET api/Leads/{id}"] = p => p.OtherIdIsNotFound(o => o.Lead.Id),
        ["GET api/Leads/search-suggestions"] = p => p.ShowsOnlyOwnData(p.First.Lead.Company!, "?query=company"),
        ["GET api/Leads/stats"] = async p => (await p.ShowsOnlyOwnData("totalLeads"))["totalLeads"]!.GetValue<int>().Should().Be(1),
        ["POST api/Leads"] = p => p.RefusesLinksToOtherOrganization(LeadBody(p.First), LeadLinks(p.Second)),
        ["POST api/Leads/capture"] = async p =>
        {
            var own = CaptureBody(p.First, p.First.Stage.Id, p.First.Member.BusinessUser.Id, p.First.Member.BusinessUser.Id);
            await p.IsRefusedAndStoresNothing(CaptureBody(p.First, p.Second.Stage.Id, p.First.Member.BusinessUser.Id, p.First.Member.BusinessUser.Id), "stage");
            await p.IsRefusedAndStoresNothing(CaptureBody(p.First, p.First.Stage.Id, p.Second.Member.BusinessUser.Id, p.First.Member.BusinessUser.Id), "lead user");
            await p.IsRefusedAndStoresNothing(CaptureBody(p.First, p.First.Stage.Id, p.First.Member.BusinessUser.Id, p.Second.Member.BusinessUser.Id), "next step user");
            await p.ExpectSuccessAsync(null, own);
        },
        ["PUT api/Leads/{id}"] = async p =>
        {
            await p.OtherIdIsNotFound(o => o.Lead.Id, LeadBody);
            await p.RefusesLinksToOtherOrganization(LeadBody(p.First), LeadLinks(p.Second), p.First.Lead.Id);
        },
        ["DELETE api/Leads/{id}"] = async p => await p.OtherIdIsNotFound(p.Second.Lead.Id, await AddLeadAsync(p)),
        ["POST api/Leads/search"] = async p =>
            Total(await p.ShowsOnlyOwnData(p.First.Lead.Id, body: new LeadSearchRequest { SearchQuery = "company" }), 1),
        ["POST api/Leads/autocomplete"] = async p =>
        {
            await p.ShowsOnlyOwnData(p.First.Admin.BusinessUser.Id, body: new AutocompleteRequest { Type = "owners", Query = "admin" });
            await p.ShowsOnlyOwnData(p.First.Lead.Company!, body: new AutocompleteRequest { Type = "companies", Query = "company" });
            await p.ShowsOnlyOwnData(p.First.Lead.Source!, body: new AutocompleteRequest { Type = "sources", Query = "source" });
        },
        ["POST api/Leads/filter-options"] = p => p.ShowsOnlyOwnData(p.First.Stage.Id, body: new LeadSearchRequest()),
        ["POST api/Leads/filters"] = p => p.ExpectSuccessAsync(null, FilterBody()),
        ["GET api/Leads/filters"] = p => p.ShowsOnlyOwnData(p.First.SavedSearchFilter.Id),
        ["POST api/Leads/filters/{filterId}/use"] = p => p.OtherIdIsNotFound(o => o.SavedSearchFilter.Id),
        ["PUT api/Leads/filters/{filterId}"] = p => p.AsMember().OtherIdIsNotFound(o => o.SavedSearchFilter.Id, _ => FilterBody()),
        ["DELETE api/Leads/filters/{filterId}"] = p => p.AsMember().OtherIdIsNotFound(o => o.SavedSearchFilter.Id),
        ["POST api/Leads/seed"] = p => p.ExpectSuccessAsync(null, null, "?count=2"),

        // Tasks
        ["GET api/Tasks"] = async p => Total(await p.ShowsOnlyOwnData(p.First.Task.Id), 1),
        ["GET api/Tasks/{id}"] = p => p.OtherIdIsNotFound(o => o.Task.Id),
        ["GET api/Tasks/lead/{leadId}"] = p => p.OtherParentShowsNothing(o => o.Lead.Id, p.First.Task.Id),
        ["GET api/Tasks/my-tasks"] = p => p.AsMember().ShowsOnlyOwnData(p.First.Task.Id),
        ["GET api/Tasks/my-day"] = async p =>
            (await p.AsMember().ShowsOnlyOwnData(p.First.Task.Id))["totalThisWeekCount"]!.GetValue<int>().Should().Be(1),
        ["POST api/Tasks"] = p => p.RefusesLinksToOtherOrganization(NewTaskBody(p.First), new()
        {
            ["leadId"] = p.Second.Lead.Id,
            ["assignedUserId"] = p.Second.Member.BusinessUser.Id
        }),
        ["PUT api/Tasks/{id}"] = async p =>
        {
            await p.OtherIdIsNotFound(o => o.Task.Id, TaskBody);
            var parent = await AddTaskAsync(p);
            await p.RefusesLinksToOtherOrganization(
                new { title = "Edited", type = "Call", status = "Pending", dueDate = Tomorrow, leadId = p.First.Lead.Id, assignedUserId = p.First.Member.BusinessUser.Id, parentTaskId = parent },
                new()
                {
                    ["leadId"] = p.Second.Lead.Id,
                    ["assignedUserId"] = p.Second.Member.BusinessUser.Id,
                    ["parentTaskId"] = p.Second.Task.Id
                },
                p.First.Task.Id);
        },
        ["DELETE api/Tasks/{id}"] = async p => await p.OtherIdIsNotFound(p.Second.Task.Id, await AddTaskAsync(p)),
        ["POST api/Tasks/{id}/complete"] = p => p.OtherIdIsNotFound(o => o.Task.Id, _ => new { notes = "Done" }),

        // Activities
        ["GET api/Activities"] = async p => Total(await p.ShowsOnlyOwnData(p.First.Activity.Id, "?searchTerm=activity"), 1),
        ["GET api/Activities/{id}"] = p => p.OtherIdIsNotFound(o => o.Activity.Id),
        ["GET api/Activities/lead/{leadId}"] = p => p.OtherParentShowsNothing(o => o.Lead.Id, p.First.Activity.Id),
        ["GET api/Activities/my-activities"] = p => p.AsMember().ShowsOnlyOwnData(p.First.Activity.Id),
        ["POST api/Activities"] = p => p.RefusesLinksToOtherOrganization(ActivityBody(p.First), new() { ["leadId"] = p.Second.Lead.Id }),
        ["PUT api/Activities/{id}"] = async p =>
        {
            await p.OtherIdIsNotFound(o => o.Activity.Id, ActivityBody);
            await p.RefusesLinksToOtherOrganization(ActivityBody(p.First), new() { ["leadId"] = p.Second.Lead.Id }, p.First.Activity.Id);
        },
        ["DELETE api/Activities/{id}"] = async p => await p.OtherIdIsNotFound(p.Second.Activity.Id, await AddActivityAsync(p)),
        ["POST api/Activities/{id}/complete"] = p => p.OtherIdIsNotFound(o => o.Activity.Id, _ => new { outcome = "Done" }),

        // Comments
        ["GET api/Comments"] = async p => Total(await p.ShowsOnlyOwnData(p.First.Comment.Id), 1),
        ["GET api/Comments/{id}"] = p => p.OtherIdIsNotFound(o => o.Comment.Id),
        ["GET api/Comments/lead/{leadId}"] = p => p.OtherParentShowsNothing(o => o.Lead.Id, p.First.Comment.Id),
        ["GET api/Comments/task/{taskId}"] = p => p.OtherParentShowsNothing(o => o.Task.Id, p.First.Comment.Id),
        ["GET api/Comments/activity/{activityId}"] = p => p.OtherParentShowsNothing(o => o.Activity.Id, p.First.Comment.Id),
        ["POST api/Comments"] = p => p.RefusesLinksToOtherOrganization(
            new { content = "New", leadId = p.First.Lead.Id, taskId = p.First.Task.Id, activityId = p.First.Activity.Id, parentCommentId = p.First.Comment.Id },
            new()
            {
                ["leadId"] = p.Second.Lead.Id,
                ["taskId"] = p.Second.Task.Id,
                ["activityId"] = p.Second.Activity.Id,
                ["parentCommentId"] = p.Second.Comment.Id
            }),
        ["PUT api/Comments/{id}"] = p => p.AsMember().OtherIdIsNotFound(o => o.Comment.Id, _ => new { content = "Edited" }),
        ["DELETE api/Comments/{id}"] = async p =>
            await p.AsMember().OtherIdIsNotFound(p.Second.Comment.Id, await AddCommentAsync(p)),

        // Attachments
        ["GET api/Attachments"] = async p => Total(await p.ShowsOnlyOwnData(p.First.Attachment.Id), 1),
        ["GET api/Attachments/{id}"] = p => p.OtherIdIsNotFound(o => o.Attachment.Id),
        ["GET api/Attachments/lead/{leadId}"] = p => p.OtherParentShowsNothing(o => o.Lead.Id, p.First.Attachment.Id),
        ["GET api/Attachments/task/{taskId}"] = p => p.OtherParentShowsNothing(o => o.Task.Id, p.First.Attachment.Id),
        ["GET api/Attachments/activity/{activityId}"] = p => p.OtherParentShowsNothing(o => o.Activity.Id, p.First.Attachment.Id),
        ["GET api/Attachments/comment/{commentId}"] = p => p.OtherParentShowsNothing(o => o.Comment.Id, p.First.Attachment.Id),
        ["GET api/Attachments/{id}/download"] = AttachmentDownload,
        ["POST api/Attachments"] = AttachmentUpload,
        ["PUT api/Attachments/{id}"] = p => p.OtherIdIsNotFound(o => o.Attachment.Id, _ => new { description = "Edited" }),
        ["DELETE api/Attachments/{id}"] = p => p.OtherIdIsNotFound(o => o.Attachment.Id),

        // Notifications
        ["GET api/Notifications"] = async p => Total(await p.AsMember().ShowsOnlyOwnData(p.First.Notification.Id), 1),
        ["GET api/Notifications/{id}"] = p => p.AsMember().OtherIdIsNotFound(o => o.Notification.Id),
        ["GET api/Notifications/unread-count"] = async p =>
            (await p.AsMember().ShowsOnlyOwnData("count"))["count"]!.GetValue<int>().Should().Be(1),
        ["PUT api/Notifications/{id}/read"] = p => p.AsMember().OtherIdIsNotFound(o => o.Notification.Id),
        ["PUT api/Notifications/mark-all-read"] = async p =>
            (await p.AsMember().ShowsOnlyOwnData("markedCount"))["markedCount"]!.GetValue<int>().Should().Be(1),
        ["DELETE api/Notifications/{id}"] = p => p.AsMember().OtherIdIsNotFound(o => o.Notification.Id),

        // Stages and Kanban
        ["GET api/Stages"] = p => p.ShowsOnlyOwnData(p.First.Stage.Id),
        ["GET api/Stages/{id}"] = p => p.OtherIdIsNotFound(o => o.Stage.Id),
        ["POST api/Stages"] = p => p.ShowsOnlyOwnData(p.First.Id, body: new { name = "New stage" }),
        ["PUT api/Stages/{id}"] = p => p.OtherIdIsNotFound(o => o.Stage.Id, _ => new { name = "Edited" }),
        ["GET api/Kanban/board"] = async p =>
        {
            var board = await p.ShowsOnlyOwnData(p.First.Lead.Id);
            board["columns"]!.AsArray().Should().ContainSingle();
            board["leads"]!.AsArray().Should().ContainSingle();
            board["metrics"]!["totalLeads"]!.GetValue<int>().Should().Be(1);
        },
        ["GET api/Kanban/stages"] = async p =>
            (await p.ShowsOnlyOwnData(p.First.Stage.Id)).AsArray().Should().ContainSingle()
                .Which!["leadCount"]!.GetValue<int>().Should().Be(1),
        ["GET api/Kanban/metrics"] = async p =>
        {
            var metrics = await p.ShowsOnlyOwnData("totalLeads");
            metrics["totalLeads"]!.GetValue<int>().Should().Be(1);
            metrics["totalValue"]!.GetValue<decimal>().Should().Be(p.First.Lead.EstimatedValue);
        },
        ["POST api/Kanban/stages"] = p => p.ExpectSuccessAsync(null, new { name = "New stage" }),
        ["PUT api/Kanban/stages/{stageId}"] = p => p.OtherIdIsNotFound(o => o.Stage.Id, _ => new { name = "Edited", isActive = true }),
        ["DELETE api/Kanban/stages/{stageId}"] = async p => await p.OtherIdIsNotFound(p.Second.Stage.Id, await AddStageAsync(p)),
        ["POST api/Kanban/leads/move"] = async p => await p.RefusesLinksToOtherOrganization(
            new { leadId = p.First.Lead.Id, fromStageId = p.First.Stage.Id, toStageId = await AddStageAsync(p) },
            new() { ["leadId"] = p.Second.Lead.Id, ["toStageId"] = p.Second.Stage.Id }),
        ["POST api/Kanban/stages/reorder"] = async p =>
        {
            var added = await AddStageAsync(p);
            var refused = await p.SendAsync(null, new { stageIds = new[] { p.Second.Stage.Id, p.First.Stage.Id } });
            refused.StatusCode.Should().Be(HttpStatusCode.NotFound);
            await p.ExpectSuccessAsync(null, new { stageIds = new[] { added, p.First.Stage.Id } });
            await using var context = p.Fixture.CreateUnfilteredContext();
            (await context.Stages.Where(stage => stage.OrganizationId == p.First.Id).OrderBy(stage => stage.Order).Select(stage => stage.Id).ToListAsync())
                .Should().Equal(added, p.First.Stage.Id);
        },
        ["ANY kanbanhub"] = LiveKanban,

        // Analytics
        ["GET api/Analytics"] = async p =>
            (await p.ShowsOnlyOwnData(p.First.Stage.Id))["globalMetrics"]!["totalLeads"]!.GetValue<int>().Should().Be(1),
        ["GET api/Analytics/funnel"] = async p =>
            (await p.ShowsOnlyOwnData(p.First.Stage.Id)).AsArray().Should().ContainSingle().Which!["value"]!.GetValue<int>().Should().Be(1),
        ["GET api/Analytics/sources"] = async p =>
            (await p.ShowsOnlyOwnData(p.First.Lead.Source!)).AsArray().Should().ContainSingle().Which!["leads"]!.GetValue<int>().Should().Be(1),
        ["GET api/Analytics/users"] = async p =>
            (await p.ShowsOnlyOwnData(p.First.Member.BusinessUser.Id)).AsArray().Should().ContainSingle(),
        ["GET api/Analytics/trends"] = async p =>
            (await p.ShowsOnlyOwnData("leads")).AsArray().Sum(period => period!["leads"]!.GetValue<int>()).Should().Be(1),
        ["GET api/Analytics/metrics"] = async p =>
            (await p.ShowsOnlyOwnData("totalLeads"))["totalLeads"]!.GetValue<int>().Should().Be(1),

        // Import
        ["GET api/lead-import/history"] = async p =>
            (await p.ShowsOnlyOwnData(p.First.ImportHistory.Id)).AsArray().Should().ContainSingle(),
        ["GET api/lead-import/history/{id}"] = p => p.OtherIdIsNotFound(o => o.ImportHistory.Id),
        ["POST api/lead-import/csv/preview"] = async p =>
        {
            // The other organization's lead is not a duplicate for us, and must not be hinted at.
            var other = await p.SendAsync(null, CsvForm(p.Second.Lead.Email!));
            JsonDocument.Parse(other.Body).RootElement.GetProperty("warnings").GetArrayLength().Should().Be(0);
            await p.ShowsOnlyOwnData("doublon", body: CsvForm(p.First.Lead.Email!));
        },
        ["POST api/lead-import/csv"] = async p =>
        {
            var imported = await p.SendAsync(null, CsvForm(p.Second.Lead.Email!));
            ImportCounts(imported).Should().Be((1, 0, 0), "the other organization's lead is not a duplicate for us");
            await ExpectLeadsAsync(p, 2);
            await p.IsRefusedAndStoresNothing(CsvForm("new@example.test", p.Second.Stage.Id));
            await p.IsRefusedAndStoresNothing(CsvForm("new@example.test", assignedUserId: p.Second.Member.BusinessUser.Id));
        },
        ["POST api/lead-import/batch"] = async p =>
        {
            var imported = await p.SendAsync(null, new { leads = new[] { new { title = "New", email = p.Second.Lead.Email } } });
            ImportCounts(imported).Should().Be((1, 0, 0), "the other organization's lead is not a duplicate for us");
            await ExpectLeadsAsync(p, 2);

            // The first lead is valid: one link to another organization refuses the whole batch.
            await p.IsRefusedAndStoresNothing(new { leads = new[] { new { title = "New" } }, defaultStageId = p.Second.Stage.Id });
            await p.IsRefusedAndStoresNothing(new { leads = new object[] { new { title = "New" }, new { title = "New", stageId = p.Second.Stage.Id } } });
            await p.IsRefusedAndStoresNothing(new { leads = new object[] { new { title = "New" }, new { title = "New", assignedUserId = p.Second.Member.BusinessUser.Id } } });
        },

        // Organization
        ["GET api/Organization"] = p => p.ShowsOnlyOwnData(p.First.Id),
        ["PUT api/Organization"] = p => p.ShowsOnlyOwnData(p.First.Id, body: new { id = p.Second.Id, name = "Renamed" }),
        ["GET api/Organization/export"] = async p =>
        {
            var export = await p.ShowsOnlyOwnData(p.First.Lead.Id);
            export["leads"]!.AsArray().Should().ContainSingle();
            export["users"]!.AsArray().Should().HaveCount(2);
        },
        ["POST api/Organization/logo"] = p => p.ShowsOnlyOwnData(p.First.Id, body: LogoForm("first")),
        ["GET api/Organization/logo"] = LogoDownload,
        ["DELETE api/Organization"] = async p =>
        {
            await p.ExpectSuccessAsync(null, new { password = await p.Fixture.SetPasswordAsync(p.First.Admin) });
            await using var context = p.Fixture.CreateUnfilteredContext();
            (await context.Organizations.AnyAsync(organization => organization.Id == p.First.Id)).Should().BeFalse();
        },

        // Users
        ["GET api/Auth/me"] = p => p.ShowsOnlyOwnData(p.First.Admin.BusinessUser.Id),
        ["PUT api/Users/me"] = p => p.ShowsOnlyOwnData(p.First.Admin.BusinessUser.Id, body: new { id = p.Second.Admin.BusinessUser.Id, firstName = "Edited" }),
        ["DELETE api/Users/me"] = async p =>
            await p.AsMember().ExpectSuccessAsync(null, new { password = await p.Fixture.SetPasswordAsync(p.First.Member) }),
        ["GET api/Users/simple"] = async p =>
            (await p.ShowsOnlyOwnData(p.First.Member.BusinessUser.Id)).AsArray().Should().HaveCount(2),
        ["GET api/Users"] = async p =>
        {
            var list = await p.ShowsOnlyOwnData(p.First.Member.BusinessUser.Id);
            Total(list, 2);
            list["users"]!.AsArray().Should().OnlyContain(user => user!["organizationName"]!.GetValue<string>() == p.First.Organization.Name);
        },
        ["GET api/Users/{id}"] = p => p.OtherIdIsNotFound(o => o.Member.BusinessUser.Id),
        ["PUT api/Users/{id}/roles"] = p => p.OtherIdIsNotFound(o => o.Member.BusinessUser.Id, _ => new { roles = new[] { "Admin" } }),
        ["PUT api/Users/{id}/status"] = p => p.OtherIdIsNotFound(o => o.Member.BusinessUser.Id, _ => new { isActive = false }),
        ["PUT api/Users/{id:guid}"] = p => p.OtherIdIsNotFound(o => o.Member.BusinessUser.Id, _ => new { firstName = "Edited" }),
        ["POST api/Users/invite"] = async p =>
        {
            await p.ExpectSuccessAsync(null, new { email = $"new@{p.First.Organization.Domain}.test", firstName = "New", lastName = "Person", role = "User" });
            p.Fixture.Emails.Emails.OfType<UserInvitationEmail>().Should().ContainSingle()
                .Which.OrganizationName.Should().Be(p.First.Organization.Name);
        },
        ["GET api/Users/invitations"] = async p =>
            (await p.ShowsOnlyOwnData(p.First.Invitation.Id)).AsArray().Should().ContainSingle(),
        ["DELETE api/Users/invitations/{invitationId}"] = p => p.OtherIdIsNotFound(o => o.Invitation.Id),
        ["POST api/Users/invitations/{invitationId}/resend"] = async p =>
        {
            await p.OtherIdIsNotFound(o => o.Invitation.Id);
            p.Fixture.Emails.Emails.OfType<UserInvitationEmail>().Should().ContainSingle().Which.ToEmail.Should().Be(p.First.Invitation.Email);
        },

        // Test data and monitoring, administrators only
        ["POST api/Seed/leads"] = p => p.ShowsOnlyOwnData(p.First.Id, "?count=2"),
        ["POST api/Seed/stages"] = async p =>
        {
            // Stages are only created for an organization that has none.
            await RemoveStagesAsync(p);
            await p.ShowsOnlyOwnData(p.First.Id);
            await using var context = p.Fixture.CreateUnfilteredContext();
            (await context.Stages.AnyAsync(stage => stage.OrganizationId == p.First.Id)).Should().BeTrue();
        },
        ["POST api/Seed/users"] = p => p.ShowsOnlyOwnData(p.First.Id),
        ["POST api/Seed/all"] = p => p.ShowsOnlyOwnData(p.First.Id, "?leadCount=2"),
        ["GET api/Monitoring/metrics"] = async p =>
        {
            RecordMonitoring(p);
            var metrics = await p.ShowsOnlyOwnData("totalLeads");
            metrics["totalLeads"]!.GetValue<int>().Should().Be(1);
            metrics["totalUsers"]!.GetValue<int>().Should().Be(2);
            metrics["totalOrganizations"]!.GetValue<int>().Should().Be(1);
            metrics["totalRequests"]!.GetValue<int>().Should().Be(1);
        },
        ["GET api/Monitoring/logs/stats"] = async p =>
        {
            RecordMonitoring(p);
            (await p.ShowsOnlyOwnData(p.First.Id))["totalLogs"]!.GetValue<int>().Should().Be(1);
        },
        ["GET api/Monitoring/errors"] = async p =>
        {
            RecordMonitoring(p);
            (await p.ShowsOnlyOwnData(p.First.Id)).AsArray().Should().ContainSingle();
        },
        ["GET api/Monitoring/performance"] = async p =>
        {
            RecordMonitoring(p);
            (await p.ShowsOnlyOwnData(p.First.Id)).AsArray().Should().ContainSingle();
        },
        ["GET api/Monitoring/alerts"] = async p =>
        {
            RecordMonitoring(p);
            (await p.ShowsOnlyOwnData(p.First.Id)).AsArray().Should().ContainSingle();
        },
        ["POST api/Monitoring/alerts/{alertId}/resolve"] = async p =>
        {
            RecordMonitoring(p);
            await p.OtherIdIsNotFound(await AlertIdAsync(p, p.Second), await AlertIdAsync(p, p.First));
            (await AlertAsync(p, p.Second)).GetProperty("isResolved").GetBoolean().Should().BeFalse();
            (await AlertAsync(p, p.First)).GetProperty("isResolved").GetBoolean().Should().BeTrue();
        },
    };

    private static void Total(System.Text.Json.Nodes.JsonNode list, int expected) =>
        list["totalCount"]!.GetValue<int>().Should().Be(expected);

    private static object LeadBody(SeededOrganization o) =>
        new { title = "Lead", stageId = o.Stage.Id, assignedUserId = o.Member.BusinessUser.Id };

    private static object CaptureBody(SeededOrganization o, Guid stageId, Guid leadUserId, Guid nextStepUserId) => new
    {
        lead = new { title = "Lead", company = $"{o.Organization.Name} company", stageId, assignedUserId = leadUserId },
        nextStep = new { title = "Call", type = "Call", dueDate = Tomorrow, assignedUserId = nextStepUserId }
    };

    private static Dictionary<string, Guid> LeadLinks(SeededOrganization other) => new()
    {
        ["stageId"] = other.Stage.Id,
        ["assignedUserId"] = other.Member.BusinessUser.Id
    };

    private static object NewTaskBody(SeededOrganization o) =>
        new { title = "Task", type = "Call", dueDate = Tomorrow, leadId = o.Lead.Id, assignedUserId = o.Member.BusinessUser.Id };

    private static object TaskBody(SeededOrganization o) =>
        new { title = "Task", type = "Call", status = "Pending", dueDate = Tomorrow, leadId = o.Lead.Id, assignedUserId = o.Member.BusinessUser.Id };

    private static object ActivityBody(SeededOrganization o) =>
        new { title = "Activity", type = "Note", status = "Planned", leadId = o.Lead.Id };

    private static object FilterBody() =>
        new { name = "Filter", searchCriteria = new { searchQuery = "company" } };

    // Records with nothing attached, so that deleting them is allowed.
    private static Task<Guid> AddLeadAsync(IsolationProbe p) =>
        AddAsync(p, new Lead { OrganizationId = p.First.Id, Title = "Extra", StageId = p.First.Stage.Id });

    private static Task<Guid> AddTaskAsync(IsolationProbe p) =>
        AddAsync(p, new Core.Entities.Task { OrganizationId = p.First.Id, Title = "Extra", DueDate = Tomorrow, HasReminder = false, AssignedUserId = p.First.Member.BusinessUser.Id });

    private static Task<Guid> AddActivityAsync(IsolationProbe p) =>
        AddAsync(p, new Activity { OrganizationId = p.First.Id, Title = "Extra", UserId = p.First.Member.BusinessUser.Id });

    private static Task<Guid> AddCommentAsync(IsolationProbe p) =>
        AddAsync(p, new Comment { OrganizationId = p.First.Id, Content = "Extra", LeadId = p.First.Lead.Id, UserId = p.First.Member.BusinessUser.Id });

    private static Task<Guid> AddStageAsync(IsolationProbe p) =>
        AddAsync(p, new Stage { OrganizationId = p.First.Id, Name = "Extra", Order = 2 });

    private static async Task<Guid> AddAsync<T>(IsolationProbe p, T record) where T : TenantEntity
    {
        await using var context = p.Fixture.CreateUnfilteredContext();
        context.Add(record);
        await context.SaveChangesAsync();
        return record.Id;
    }

    private static async Task RemoveStagesAsync(IsolationProbe p)
    {
        await using var context = p.Fixture.CreateUnfilteredContext();
        await context.Attachments.Where(record => record.OrganizationId == p.First.Id).ExecuteDeleteAsync();
        await context.Comments.Where(record => record.OrganizationId == p.First.Id).ExecuteDeleteAsync();
        await context.Activities.Where(record => record.OrganizationId == p.First.Id).ExecuteDeleteAsync();
        await context.Notifications.Where(record => record.OrganizationId == p.First.Id).ExecuteDeleteAsync();
        await context.Tasks.Where(record => record.OrganizationId == p.First.Id).ExecuteDeleteAsync();
        await context.Leads.Where(record => record.OrganizationId == p.First.Id).ExecuteDeleteAsync();
        await context.Stages.Where(record => record.OrganizationId == p.First.Id).ExecuteDeleteAsync();
    }

    private static async Task ExpectLeadsAsync(IsolationProbe p, int expected)
    {
        await using var context = p.Fixture.CreateUnfilteredContext();
        (await context.Leads.CountAsync(lead => lead.OrganizationId == p.First.Id)).Should().Be(expected);
    }

    private static MultipartFormDataContent CsvForm(string email, Guid? defaultStageId = null, Guid? assignedUserId = null)
    {
        var mapping = new
        {
            columnMapping = new Dictionary<string, string> { ["FirstName"] = "FirstName", ["LastName"] = "LastName", ["Email"] = "Email" },
            defaultStageId,
            nextStep = new { title = "Call", type = "Call", dueDate = "2027-05-04T14:00:00Z", assignedUserId }
        };
        return new MultipartFormDataContent
        {
            { FileContent($"FirstName,LastName,Email\nNew,Person,{email}\n", "text/csv"), "file", "leads.csv" },
            { new StringContent(JsonSerializer.Serialize(mapping)), "mappingJson" }
        };
    }

    private static (int Success, int Duplicates, int Errors) ImportCounts(IsolationProbe.Answer answer)
    {
        answer.StatusCode.Should().Be(HttpStatusCode.OK, answer.Body);
        var result = JsonDocument.Parse(answer.Body).RootElement;
        return (result.GetProperty("successCount").GetInt32(), result.GetProperty("duplicateCount").GetInt32(), result.GetProperty("errorCount").GetInt32());
    }

    private static ByteArrayContent FileContent(string text, string contentType)
    {
        var content = new ByteArrayContent(Encoding.UTF8.GetBytes(text));
        content.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        return content;
    }

    private static MultipartFormDataContent AttachmentForm(string text, Dictionary<string, Guid> links)
    {
        var form = new MultipartFormDataContent { { FileContent(text, "text/plain"), "file", "note.txt" } };
        foreach (var (name, id) in links)
        {
            form.Add(new StringContent(id.ToString()), name);
        }

        return form;
    }

    private static MultipartFormDataContent LogoForm(string text) =>
        new() { { FileContent(text, "image/png"), "logo", "logo.png" } };

    private static async Task AttachmentUpload(IsolationProbe p)
    {
        var own = new Dictionary<string, Guid>
        {
            ["leadId"] = p.First.Lead.Id,
            ["taskId"] = p.First.Task.Id,
            ["activityId"] = p.First.Activity.Id,
            ["commentId"] = p.First.Comment.Id
        };
        var other = new Dictionary<string, Guid>
        {
            ["leadId"] = p.Second.Lead.Id,
            ["taskId"] = p.Second.Task.Id,
            ["activityId"] = p.Second.Activity.Id,
            ["commentId"] = p.Second.Comment.Id
        };

        foreach (var link in other)
        {
            await p.IsRefusedAndStoresNothing(AttachmentForm("text", new(own) { [link.Key] = link.Value }), link.Key);
            p.Fixture.AttachmentFiles(p.First).Should().BeEmpty("a refused upload must not leave a file behind");
        }

        await p.ExpectSuccessAsync(null, AttachmentForm("text", own));
        p.Fixture.AttachmentFiles(p.First).Should().ContainSingle();
        p.Fixture.AttachmentFiles(p.Second).Should().BeEmpty();
    }

    private static async Task AttachmentDownload(IsolationProbe p)
    {
        var ids = new Dictionary<SeededOrganization, Guid>();
        foreach (var organization in new[] { p.First, p.Second })
        {
            var upload = new IsolationProbe("POST api/Attachments", p.Fixture, organization, organization);
            var answer = await upload.SendAsync(null, AttachmentForm($"file of {organization.Id}", new()));
            ids[organization] = JsonDocument.Parse(answer.Body).RootElement.GetProperty("id").GetGuid();
        }

        await p.RememberSecondAsync();

        await p.OtherIdIsNotFound(ids[p.Second], ids[p.First]);
        (await p.ExpectSuccessAsync(ids[p.First], null)).Body.Should().Be($"file of {p.First.Id}");
    }

    private static async Task LogoDownload(IsolationProbe p)
    {
        foreach (var organization in new[] { p.First, p.Second })
        {
            var upload = new IsolationProbe("POST api/Organization/logo", p.Fixture, organization, organization);
            (await upload.SendAsync(null, LogoForm($"logo of {organization.Id}"))).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        await p.RememberSecondAsync();

        (await p.ExpectSuccessAsync(null, null)).Body.Should().Be($"logo of {p.First.Id}");
    }

    private static async Task LiveKanban(IsolationProbe p)
    {
        var firstSaw = new List<string>();
        var secondSaw = new List<string>();
        await using var first = Connect(p, p.First.Member, firstSaw);
        await using var second = Connect(p, p.Second.Member, secondSaw);
        await first.StartAsync();
        await second.StartAsync();

        await second.InvokeAsync("JoinKanbanRoom", p.Second.Id.ToString());
        var join = () => second.InvokeAsync("JoinKanbanRoom", p.First.Id.ToString());
        await join.Should().ThrowAsync<HubException>("the room belongs to another organization");

        // Messages arrive in order, so once both have the last one, a stray one would be there too.
        var hub = p.Fixture.Services.GetRequiredService<IHubContext<Api.Hubs.KanbanHub, Api.Hubs.IKanbanClient>>();
        await hub.Clients.Group(p.First.Id.ToString()).StageDeleted("first");
        await hub.Clients.Group(p.Second.Id.ToString()).StageDeleted("second");
        await hub.Clients.Group(p.First.Id.ToString()).StageDeleted("last");
        await hub.Clients.Group(p.Second.Id.ToString()).StageDeleted("last");
        await WaitUntilAsync(() => firstSaw.Contains("last") && secondSaw.Contains("last"));

        firstSaw.Should().Equal("first", "last");
        secondSaw.Should().Equal("second", "last");
    }

    private static HubConnection Connect(IsolationProbe p, SeededUser user, List<string> saw)
    {
        var connection = new HubConnectionBuilder()
            .WithUrl("http://localhost/kanbanhub", options =>
            {
                options.Transports = HttpTransportType.LongPolling;
                options.HttpMessageHandlerFactory = _ => p.Fixture.CreateHandler();
                options.AccessTokenProvider = () => Task.FromResult<string?>(user.AccessToken);
            })
            .Build();
        connection.On<string>("StageDeleted", saw.Add);
        return connection;
    }

    private static async Task WaitUntilAsync(Func<bool> condition)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (!condition())
        {
            await Task.Delay(20, timeout.Token);
        }
    }

    // Monitoring data lives in memory, not in the database.
    private static void RecordMonitoring(IsolationProbe p)
    {
        foreach (var organization in new[] { p.First, p.Second })
        {
            var (organizationId, userId) = (organization.Id.ToString(), organization.Member.BusinessUser.Id.ToString());
            MonitoringService.RecordError("Error", "Failed", null, organizationId, userId, "/api/leads");
            MonitoringService.RecordPerformanceMetric("/api/leads", "GET", 5, 200, organizationId, userId);
            AlertService.RecordAlert(AlertType.CriticalError, AlertSeverity.High, "Alert", "Failed", null, organizationId, userId);
        }
    }

    private static async Task<JsonElement> AlertAsync(IsolationProbe p, SeededOrganization organization)
    {
        var alerts = await new IsolationProbe("GET api/Monitoring/alerts", p.Fixture, organization, organization).SendAsync(null, null, "?count=50");
        return JsonDocument.Parse(alerts.Body).RootElement.EnumerateArray()
            .Single(alert => alert.GetProperty("organizationId").GetString() == organization.Id.ToString());
    }

    private static async Task<string> AlertIdAsync(IsolationProbe p, SeededOrganization organization) =>
        (await AlertAsync(p, organization)).GetProperty("id").GetString()!;
}
