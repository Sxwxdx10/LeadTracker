using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.Services;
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
    [InlineData(10_000, HttpStatusCode.Created)]
    [InlineData(10_001, HttpStatusCode.BadRequest)]
    public async Task EmailBody_IsKeptInTheNotesOfTheLead(int length, HttpStatusCode expected)
    {
        var body = new string('é', length);

        var answer = await CaptureAsync(capture => capture["lead"]!["notes"] = body);

        answer.StatusCode.Should().Be(expected);
        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Leads.CountAsync(lead => lead.OrganizationId == First.Id && lead.Notes == body)).Should().Be(expected == HttpStatusCode.Created ? 1 : 0);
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

    [Fact]
    public async Task CapturedFile_IsOnlyForItsOrganization_AndGoesWithItsLead()
    {
        var captured = (await (await CaptureAsync(_ => { })).Content.ReadFromJsonAsync<JsonObject>())!;
        var leadId = captured["lead"]!["id"]!.GetValue<Guid>();
        byte[] image = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

        // Someone else's lead can't receive a file, and the refused file is not kept.
        using var other = Fixture.CreateClient(Second.Admin);
        (await other.PostAsync("/api/attachments", ImageOf(leadId, image))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        Fixture.AttachmentFiles(Second).Should().BeEmpty();

        using var member = Fixture.CreateClient(First.Member);
        var uploaded = await member.PostAsync("/api/attachments", ImageOf(leadId, image));
        var fileId = (await uploaded.Content.ReadFromJsonAsync<JsonObject>())!["id"]!.GetValue<Guid>();
        using var colleague = Fixture.CreateClient(First.Admin);
        using var download = await colleague.GetAsync($"/api/attachments/{fileId}/download");
        (await download.Content.ReadAsByteArrayAsync()).Should().Equal(image);
        download.Headers.CacheControl!.NoStore.Should().BeTrue();
        using var anonymous = Fixture.CreateAnonymousClient();
        (await anonymous.GetAsync($"/api/attachments/{fileId}/download")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        foreach (var url in new[] { $"/api/leads/{leadId}", $"/api/attachments/{fileId}", $"/api/attachments/{fileId}/download" })
        {
            (await other.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.NotFound, url);
        }
        (await other.GetStringAsync($"/api/attachments/lead/{leadId}")).Should().Be("[]");
        var storedFile = Path.GetFileName(Fixture.AttachmentFiles(First).Should().ContainSingle().Subject);
        (await other.GetAsync($"/uploads/{First.Id}/{storedFile}")).StatusCode.Should().Be(HttpStatusCode.NotFound, "no address gives the file itself");

        using var delete = new HttpRequestMessage(HttpMethod.Delete, $"/api/leads/{leadId}")
        {
            Content = JsonContent.Create(new { confirmedTaskIds = new[] { captured["nextStep"]!["id"]!.GetValue<Guid>() }, confirmedTwice = true })
        };
        (await member.SendAsync(delete)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        Fixture.AttachmentFiles(First).Should().BeEmpty();
        (await colleague.GetAsync($"/api/attachments/{fileId}/download")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Capture_NeverWritesToTheContact_EvenWhenItsReminderIsSent()
    {
        await CaptureAsync(_ => { });
        Fixture.Emails.Emails.Should().BeEmpty();

        Fixture.Clock.Now = Due;
        await Fixture.RunDueJobsAsync();
        Fixture.Clock.Now = Due.AddSeconds(30); // The email leaves a few seconds after the notification
        await Fixture.RunDueJobsAsync();

        var email = Fixture.Emails.Emails.Should().ContainSingle("only the member is reminded").Which.Should().BeOfType<TaskReminderEmail>().Subject;
        email.ToEmail.Should().Be(First.Member.BusinessUser.Email).And.NotBe("ada@engine.test");
    }

    private static MultipartFormDataContent ImageOf(Guid leadId, byte[] image)
    {
        var file = new ByteArrayContent(image);
        file.Headers.ContentType = new("image/png");
        return new MultipartFormDataContent { { file, "file", "card.png" }, { new StringContent(leadId.ToString()), "leadId" } };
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
