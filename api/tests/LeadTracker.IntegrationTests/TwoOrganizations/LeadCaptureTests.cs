using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// A reviewed capture saves one lead and one task, or nothing.
/// </summary>
public class LeadCaptureTests : TwoOrganizationsTest
{
    private static readonly DateTime Due = DateTime.UtcNow.Date.AddDays(3).AddHours(14);

    public LeadCaptureTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task Capture_CreatesTheLead_AndOneTaskForTheUserWhoCaptured()
    {
        var answer = await CaptureAsync(_ => { });

        answer.StatusCode.Should().Be(HttpStatusCode.Created, await answer.Content.ReadAsStringAsync());
        var body = (await answer.Content.ReadFromJsonAsync<JsonObject>())!;
        var leadId = body["lead"]!["id"]!.GetValue<Guid>();
        await using var context = Fixture.CreateUnfilteredContext();
        var lead = await context.Leads.SingleAsync(stored => stored.Id == leadId);
        lead.OrganizationId.Should().Be(First.Id);
        lead.FirstName.Should().Be("Ada");
        lead.Email.Should().Be("ada@engine.test");
        lead.StageId.Should().Be(First.Stage.Id);
        var task = await context.Tasks.SingleAsync(stored => stored.LeadId == leadId);
        task.Id.Should().Be(body["nextStep"]!["id"]!.GetValue<Guid>());
        task.OrganizationId.Should().Be(First.Id);
        task.Title.Should().Be("Call Ada");
        task.Type.Should().Be("Call");
        task.Status.Should().Be("Pending");
        task.DueDate.Should().Be(Due);
        task.AssignedUserId.Should().Be(First.Member.BusinessUser.Id);
        Fixture.Jobs.Jobs.Should().ContainSingle("the task has its reminder, as any other task");
    }

    [Fact]
    public async Task NextStep_CanBeGivenToSomeoneElse()
    {
        var answer = await CaptureAsync(body => body["nextStep"]!["assignedUserId"] = First.Admin.BusinessUser.Id);

        var nextStep = (await answer.Content.ReadFromJsonAsync<JsonObject>())!["nextStep"]!;
        nextStep["assignedUserId"]!.GetValue<Guid>().Should().Be(First.Admin.BusinessUser.Id);
    }

    [Theory]
    [InlineData("firstName", "Ada")]
    [InlineData("lastName", "Lovelace")]
    [InlineData("company", "Analytical Engines")]
    public async Task OneName_IsEnough(string field, string value)
    {
        var answer = await CaptureAsync(body =>
        {
            RemoveNames(body);
            body["lead"]![field] = value;
        });

        answer.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Theory]
    [InlineData("no name")]
    [InlineData("blank name")]
    [InlineData("no next step")]
    [InlineData("no due date")]
    [InlineData("no title")]
    [InlineData("no type")]
    [InlineData("wrong email")]
    public async Task IncompleteCapture_StoresNothing(string problem)
    {
        var before = await CountAsync();

        var answer = await CaptureAsync(body =>
        {
            switch (problem)
            {
                case "no name": RemoveNames(body); break;
                case "blank name": RemoveNames(body); body["lead"]!["company"] = "  "; break;
                case "no next step": body.Remove("nextStep"); break;
                case "no due date": body["nextStep"]!.AsObject().Remove("dueDate"); break;
                case "no title": body["nextStep"]!["title"] = ""; break;
                case "no type": body["nextStep"]!.AsObject().Remove("type"); break;
                case "wrong email": body["lead"]!["email"] = "ada"; break;
            }
        });

        answer.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CountAsync()).Should().Be(before);
    }

    [Fact]
    public async Task TaskThatCannotBeStored_LeavesNoLeadBehind()
    {
        var before = await CountAsync();

        // PostgreSQL refuses this character in a text, after the API accepted the request.
        var answer = await CaptureAsync(body => body["nextStep"]!["title"] = "Call\0Ada");

        answer.StatusCode.Should().Be(HttpStatusCode.InternalServerError);
        (await CountAsync()).Should().Be(before);
    }

    [Fact]
    public async Task ReminderThatCannotBeScheduled_DoesNotReportASavedCaptureAsFailed()
    {
        var before = await CountAsync();
        Fixture.Jobs.IsDown = true;

        var answer = await CaptureAsync(_ => { });

        answer.StatusCode.Should().Be(HttpStatusCode.Created, "the lead and the task are saved, so trying again would save them twice");
        (await CountAsync()).Should().Be((before.Leads + 1, before.Tasks + 1));
    }

    private static void RemoveNames(JsonObject body)
    {
        body["lead"]!.AsObject().Remove("firstName");
        body["lead"]!.AsObject().Remove("company");
    }

    private async Task<(int Leads, int Tasks)> CountAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return (await context.Leads.CountAsync(lead => lead.OrganizationId == First.Id),
            await context.Tasks.CountAsync(task => task.OrganizationId == First.Id));
    }

    private async Task<HttpResponseMessage> CaptureAsync(Action<JsonObject> change)
    {
        var body = new JsonObject
        {
            ["lead"] = new JsonObject
            {
                ["title"] = "Ada", ["firstName"] = "Ada", ["company"] = "Analytical Engines", ["email"] = "ada@engine.test", ["stageId"] = First.Stage.Id
            },
            ["nextStep"] = new JsonObject { ["title"] = "Call Ada", ["type"] = "Call", ["dueDate"] = Due }
        };
        change(body);
        using var client = Fixture.CreateClient(First.Member);
        return await client.PostAsJsonAsync("/api/leads/capture", body);
    }
}
