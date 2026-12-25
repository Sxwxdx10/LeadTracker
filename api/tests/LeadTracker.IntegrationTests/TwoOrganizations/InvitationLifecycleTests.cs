using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Follows an invitation the way a new user does: from the link in the email to signing in with a password.
/// </summary>
public class InvitationLifecycleTests : TwoOrganizationsTest
{
    private const string Register = "/api/auth/register-with-invitation";
    private const string Accept = "/api/users/accept-invitation";

    private readonly string _password = $"Aa1!{Guid.NewGuid():N}";

    public InvitationLifecycleTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    private string Email => $"new.person@{First.Organization.Domain}.test";

    [Theory]
    [InlineData(Register, "admin", "Admin")]
    [InlineData(Register, "manager", "Manager")]
    [InlineData(Register, "sales_rep", "SalesRep")]
    [InlineData(Register, "viewer", "User")]
    [InlineData(Accept, "manager", "Manager")]
    public async Task InvitedUser_SignsInToTheInvitingOrganizationWithTheInvitedRole(string endpoint, string invitedRole, string role)
    {
        (await InviteAsync(role: invitedRole)).StatusCode.Should().Be(HttpStatusCode.OK);
        var token = LastEmailedToken();
        var shown = await ValidateAsync(token);
        shown["valid"]!.GetValue<bool>().Should().BeTrue();
        shown["invitation"]!["organization"]!["name"]!.GetValue<string>().Should().Be(First.Organization.Name);

        (await SignUpAsync(token, endpoint)).StatusCode.Should().Be(HttpStatusCode.OK);

        var session = await SignInAsync(Email);
        session["organization"]!["id"]!.GetValue<Guid>().Should().Be(First.Id);
        session["user"]!["roles"]!.AsArray().Select(name => name!.GetValue<string>()).Should().Equal(role);

        using var client = AnonymousClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session["accessToken"]!.GetValue<string>());
        (await client.GetAsync($"/api/leads/{First.Lead.Id}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.GetAsync($"/api/leads/{Second.Lead.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync("/api/users/invitations")).StatusCode
            .Should().Be(role == "Admin" ? HttpStatusCode.OK : HttpStatusCode.Forbidden);

        (await PendingAsync()).Should().NotContain(Email, "the invitation is used");
    }

    [Theory]
    [InlineData(Register, "used")]
    [InlineData(Register, "expired")]
    [InlineData(Register, "cancelled")]
    [InlineData(Register, "replaced")]
    [InlineData(Register, "organization closed")]
    [InlineData(Accept, "used")]
    [InlineData(Accept, "expired")]
    [InlineData(Accept, "cancelled")]
    [InlineData(Accept, "replaced")]
    [InlineData(Accept, "organization closed")]
    public async Task InvitationThatNoLongerCounts_IsRefused(string endpoint, string reason)
    {
        var id = await InvitationIdAsync(await InviteAsync());
        var token = LastEmailedToken();
        await EndInvitationAsync(id, token, reason);
        var accountsBefore = await AccountsAsync(Email);

        (await ValidateAsync(token))["valid"]!.GetValue<bool>().Should().BeFalse();
        (await SignUpAsync(token, endpoint)).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        (await AccountsAsync(Email)).Should().Be(accountsBefore);
    }

    [Fact]
    public async Task ResentInvitation_WorksWithTheNewLink()
    {
        var id = await InvitationIdAsync(await InviteAsync());
        await ChangeInvitationAsync(id, invitation => invitation.ExpiresAt = DateTime.UtcNow.AddHours(1));

        (await ResendAsync(id)).StatusCode.Should().Be(HttpStatusCode.OK);

        (await FindInvitationAsync(id))!.ExpiresAt.Should().BeAfter(DateTime.UtcNow.AddDays(6));
        (await SignUpAsync(LastEmailedToken())).StatusCode.Should().Be(HttpStatusCode.OK);
        await SignInAsync(Email);
    }

    [Fact]
    public async Task FailedEmail_Returns503AndLeavesNoInvitation()
    {
        Fixture.Emails.IsDown = true;

        (await InviteAsync()).StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);

        (await InvitationsAsync(Email)).Should().Be(0);
        Fixture.Emails.IsDown = false;
        (await InviteAsync()).StatusCode.Should().Be(HttpStatusCode.OK, "the same person can be invited once email works again");
    }

    [Fact]
    public async Task FailedResend_Returns503AndKeepsTheFirstLinkWorking()
    {
        var id = await InvitationIdAsync(await InviteAsync());
        var token = LastEmailedToken();
        Fixture.Emails.IsDown = true;

        (await ResendAsync(id)).StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);

        (await SignUpAsync(token)).StatusCode.Should().Be(HttpStatusCode.OK, "no other link was ever sent");
    }

    [Fact]
    public async Task SecondInvitationForTheSameAddress_IsRefused()
    {
        (await InviteAsync()).StatusCode.Should().Be(HttpStatusCode.OK);

        (await InviteAsync(Email.ToUpperInvariant())).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await InviteAsync(Second.Member.Account.Email)).StatusCode.Should().Be(HttpStatusCode.BadRequest, "they already have an account");

        Fixture.Emails.Emails.Should().ContainSingle();
    }

    [Fact]
    public async Task UnknownRole_IsRefused()
    {
        var role = $"Role{Guid.NewGuid():N}";

        (await InviteAsync(role: role)).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        Fixture.Emails.Emails.Should().BeEmpty();
        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Roles.AnyAsync(stored => stored.Name == role)).Should().BeFalse();
    }

    [Theory]
    [InlineData("pat.o'brien")]
    [InlineData("josé")]
    public async Task AddressWithASpecialCharacter_CanSignUp(string name)
    {
        var email = $"{name}@{First.Organization.Domain}.test";
        (await InviteAsync(email)).StatusCode.Should().Be(HttpStatusCode.OK);

        (await SignUpAsync(LastEmailedToken())).StatusCode.Should().Be(HttpStatusCode.OK);

        await SignInAsync(email);
    }

    [Fact]
    public async Task AddressInvitedWithCapitalLetters_CanResetItsPassword()
    {
        await InviteAsync($"Capital.Letters@{First.Organization.Domain}.test");
        (await SignUpAsync(LastEmailedToken())).StatusCode.Should().Be(HttpStatusCode.OK);

        using var client = AnonymousClient();
        await client.PostAsJsonAsync("/api/auth/forgot-password",
            new { email = $"capital.letters@{First.Organization.Domain}.test", organizationDomain = First.Organization.Domain });

        Fixture.Emails.Emails.OfType<PasswordResetEmail>().Should().ContainSingle();
    }

    [Theory]
    [InlineData(Register)]
    [InlineData(Accept)]
    public async Task RefusedPassword_LeavesTheInvitationUsable(string endpoint)
    {
        await InviteAsync();
        var token = LastEmailedToken();

        (await SignUpAsync(token, endpoint, "onlylowercase")).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        (await SignUpAsync(token, endpoint)).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData(Register)]
    [InlineData(Accept)]
    public async Task FormSentTwiceAtOnce_CreatesOneAccount(string endpoint)
    {
        await InviteAsync();
        var token = LastEmailedToken();

        var answers = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => SignUpAsync(token, endpoint)));

        answers.Select(answer => answer.StatusCode).Order()
            .Should().Equal(HttpStatusCode.OK, HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.BadRequest);
        (await AccountsAsync(Email)).Should().Be((1, 1));
        await SignInAsync(Email);
    }

    private async Task EndInvitationAsync(Guid id, string token, string reason)
    {
        switch (reason)
        {
            case "used":
                (await SignUpAsync(token)).StatusCode.Should().Be(HttpStatusCode.OK);
                break;
            case "expired":
                await ChangeInvitationAsync(id, invitation => invitation.ExpiresAt = DateTime.UtcNow.AddSeconds(-1));
                break;
            case "cancelled":
                using (var client = Fixture.CreateClient(First.Admin))
                {
                    (await client.DeleteAsync($"/api/users/invitations/{id}")).StatusCode.Should().Be(HttpStatusCode.OK);
                }

                break;
            case "replaced":
                (await ResendAsync(id)).StatusCode.Should().Be(HttpStatusCode.OK);
                break;
            case "organization closed":
                await using (var context = Fixture.CreateUnfilteredContext())
                {
                    (await context.Organizations.SingleAsync(organization => organization.Id == First.Id)).IsActive = false;
                    await context.SaveChangesAsync();
                }

                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(reason), reason, null);
        }
    }

    private async Task<HttpResponseMessage> InviteAsync(string? email = null, string role = "viewer")
    {
        using var client = Fixture.CreateClient(First.Admin);
        return await client.PostAsJsonAsync("/api/users/invite", new { email = email ?? Email, firstName = "New", lastName = "Person", role });
    }

    private static async Task<Guid> InvitationIdAsync(HttpResponseMessage response)
    {
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!["invitationId"]!.GetValue<Guid>();
    }

    /// <summary>The token in the link of the last email, which is all the invited person gets.</summary>
    private string LastEmailedToken() =>
        Fixture.Emails.Emails.OfType<UserInvitationEmail>().Last().InvitationUrl.Split("/register?token=")[1];

    private async Task<HttpResponseMessage> ResendAsync(Guid id)
    {
        using var client = Fixture.CreateClient(First.Admin);
        return await client.PostAsync($"/api/users/invitations/{id}/resend", null);
    }

    private async Task<string[]> PendingAsync()
    {
        using var client = Fixture.CreateClient(First.Admin);
        var invitations = await client.GetFromJsonAsync<JsonArray>("/api/users/invitations");
        return invitations!.Select(invitation => invitation!["email"]!.GetValue<string>()).ToArray();
    }

    private async Task<JsonNode> ValidateAsync(string token)
    {
        using var client = AnonymousClient();
        return (await client.GetFromJsonAsync<JsonNode>($"/api/auth/validate-invitation?token={token}"))!;
    }

    private async Task<HttpResponseMessage> SignUpAsync(string token, string endpoint = Register, string? password = null)
    {
        using var client = AnonymousClient();
        password ??= _password;
        return await client.PostAsJsonAsync(endpoint, new { invitationToken = token, password, confirmPassword = password });
    }

    private async Task<JsonNode> SignInAsync(string email)
    {
        using var client = AnonymousClient();
        var response = await client.PostAsJsonAsync("/api/auth/login",
            new { email, password = _password, organizationDomain = First.Organization.Domain });
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }

    private HttpClient AnonymousClient() => new(Fixture.CreateHandler()) { BaseAddress = new Uri("http://localhost") };

    private async Task ChangeInvitationAsync(Guid id, Action<UserInvitation> change)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        change(await context.UserInvitations.SingleAsync(invitation => invitation.Id == id));
        await context.SaveChangesAsync();
    }

    private async Task<UserInvitation?> FindInvitationAsync(Guid id)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.UserInvitations.SingleOrDefaultAsync(invitation => invitation.Id == id);
    }

    private async Task<int> InvitationsAsync(string email)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.UserInvitations.CountAsync(invitation => invitation.Email == email);
    }

    private async Task<(int Accounts, int BusinessUsers)> AccountsAsync(string email)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return (await context.Users.CountAsync(user => user.Email == email),
            await context.BusinessUsers.CountAsync(user => user.Email == email));
    }
}
