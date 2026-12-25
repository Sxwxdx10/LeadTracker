using System.Text.Json.Nodes;
using FluentAssertions;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The fields a response about a user, an invitation or an attachment may hold. A field added to
/// one of them turns a test red until it is added here on purpose.
/// </summary>
public class ResponseFieldsTests : TwoOrganizationsTest
{
    private static readonly string[] CurrentUser = { "id", "firstName", "lastName", "fullName", "email", "jobTitle", "roles" };

    private static readonly string[] UserChoice = { "id", "firstName", "lastName", "fullName", "email" };

    private static readonly string[] ManagedUser =
    {
        "id", "firstName", "lastName", "fullName", "email", "jobTitle", "phoneNumber",
        "isActive", "lastLoginAt", "createdAt", "roles", "organizationName"
    };

    private static readonly string[] ExportedUser = { "id", "email", "firstName", "lastName", "isActive" };

    // The members screen copies the invitation link, so an administrator does get its token.
    private static readonly string[] PendingInvitation =
    {
        "id", "email", "firstName", "lastName", "jobTitle", "role", "invitationToken", "expiresAt", "isExpired"
    };

    private static readonly string[] SentInvitation = { "success", "message", "invitationId", "invitationUrl" };

    private static readonly string[] InvitationToAccept = { "email", "firstName", "lastName", "jobTitle", "role", "organization" };

    private static readonly string[] Attachment =
    {
        "id", "originalFileName", "contentType", "fileSize", "fileSizeFormatted", "description",
        "leadId", "taskId", "activityId", "commentId", "uploadedByUserId", "uploadedByUserName",
        "createdAt", "updatedAt", "isImage", "isDocument"
    };

    public ResponseFieldsTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task UserResponses_HoldOnlyTheAllowedFields()
    {
        var id = First.Member.BusinessUser.Id;
        Fields(await CallAsync("GET api/auth/me")).Should().BeEquivalentTo(CurrentUser);
        Fields(await CallAsync("PUT api/users/me", new { firstName = "Edited" })).Should().BeEquivalentTo(CurrentUser);
        Fields(await CallAsync("PUT api/users/me", new { })).Should().BeEquivalentTo(CurrentUser);
        Fields((await CallAsync("GET api/users/simple"))[0]).Should().BeEquivalentTo(UserChoice);
        Fields((await CallAsync("GET api/users"))["users"]![0]).Should().BeEquivalentTo(ManagedUser);
        Fields(await CallAsync($"GET api/users/{id}")).Should().BeEquivalentTo(ManagedUser);
        Fields((await CallAsync("GET api/organization/export"))["users"]![0]).Should().BeEquivalentTo(ExportedUser);
    }

    [Fact]
    public async Task InvitationResponses_HoldOnlyTheAllowedFields()
    {
        Fields((await CallAsync("GET api/users/invitations"))[0]).Should().BeEquivalentTo(PendingInvitation);

        var invited = new { email = $"new@{First.Organization.Domain}.test", firstName = "New", lastName = "Person", role = "User" };
        Fields(await CallAsync("POST api/users/invite", invited)).Should().BeEquivalentTo(SentInvitation);

        var valid = await CallAsync($"GET api/auth/validate-invitation?token={First.Invitation.InvitationToken}");
        Fields(valid["invitation"]).Should().BeEquivalentTo(InvitationToAccept);
        Fields(valid["invitation"]!["organization"]).Should().BeEquivalentTo("id", "name", "domain");
    }

    [Fact]
    public async Task AttachmentResponses_HoldOnlyTheAllowedFields()
    {
        var id = First.Attachment.Id;
        Fields((await CallAsync("GET api/attachments"))["data"]![0]).Should().BeEquivalentTo(Attachment);
        Fields(await CallAsync($"GET api/attachments/{id}")).Should().BeEquivalentTo(Attachment);
        Fields(await CallAsync($"PUT api/attachments/{id}", new { description = "Edited" })).Should().BeEquivalentTo(Attachment);
        Fields((await CallAsync($"GET api/attachments/lead/{First.Lead.Id}"))[0]).Should().BeEquivalentTo(Attachment);
        Fields((await CallAsync($"GET api/attachments/task/{First.Task.Id}"))[0]).Should().BeEquivalentTo(Attachment);
        Fields((await CallAsync($"GET api/attachments/activity/{First.Activity.Id}"))[0]).Should().BeEquivalentTo(Attachment);
        Fields((await CallAsync($"GET api/attachments/comment/{First.Comment.Id}"))[0]).Should().BeEquivalentTo(Attachment);
    }

    private async Task<JsonNode> CallAsync(string endpoint, object? body = null) =>
        JsonNode.Parse((await new IsolationProbe(endpoint, Fixture, First, Second).ExpectSuccessAsync(null, body)).Body)!;

    private static IEnumerable<string> Fields(JsonNode? node) => node!.AsObject().Select(field => field.Key);
}
