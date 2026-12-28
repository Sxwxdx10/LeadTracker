using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// A new customer gives a name, an email, a password and the name of their company. Nobody has to choose, or
/// remember, an organization identifier.
/// </summary>
public class SignupTests : TwoOrganizationsTest
{
    private readonly string _password = $"Aa1!{Guid.NewGuid():N}";

    public SignupTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task CustomersWithTheSameCompanyName_EachGetTheirOrganization_AndSignInAgain()
    {
        var name = $"Paysages Côté {Guid.NewGuid():N}";
        string[] emails = [NewEmail(), NewEmail()];

        foreach (var email in emails)
        {
            (await SignUpAsync(email, name)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        var organizations = await OrganizationsAsync(name);
        organizations.Should().HaveCount(2);
        organizations.Select(organization => organization.Domain).Should().OnlyHaveUniqueItems()
            .And.OnlyContain(domain => domain!.StartsWith("paysages-cote-"));

        var signedInTo = new List<Guid>();
        foreach (var email in emails)
        {
            var answer = await PostAsync("login", new { email, password = _password });
            answer.StatusCode.Should().Be(HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
            signedInTo.Add((await answer.Content.ReadFromJsonAsync<JsonNode>())!["organization"]!["id"]!.GetValue<Guid>());
        }
        signedInTo.Should().OnlyHaveUniqueItems().And.BeEquivalentTo(organizations.Select(organization => organization.Id));
    }

    [Fact]
    public async Task EmailAlreadyUsed_IsRefused_WithoutLeavingAnOrganizationBehind()
    {
        var name = $"Peinture Luc {Guid.NewGuid():N}";

        var answer = await SignUpAsync(First.Admin.Account.Email!, name);

        answer.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await answer.Content.ReadAsStringAsync()).Should().Contain("already exists");
        (await OrganizationsAsync(name)).Should().BeEmpty();
    }

    [Fact]
    public async Task Login_StillChecksAnIdentifierThatIsGiven_AndThePassword()
    {
        var email = First.Member.Account.Email;
        var password = await Fixture.SetPasswordAsync(First.Member);

        (await PostAsync("login", new { email, password })).StatusCode.Should().Be(HttpStatusCode.OK);
        (await PostAsync("login", new { email, password, organizationDomain = Second.Organization.Domain })).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var wrongPassword = await PostAsync("login", new { email, password = _password });
        var unknownEmail = await PostAsync("login", new { email = NewEmail(), password = _password });
        wrongPassword.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        unknownEmail.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await MessageOfAsync(unknownEmail)).Should().Be(await MessageOfAsync(wrongPassword), "the answer must not tell which addresses have an account");
    }

    [Fact]
    public async Task ForgottenPassword_OnlyNeedsTheEmail()
    {
        var known = await PostAsync("forgot-password", new { email = First.Member.Account.Email });
        var unknown = await PostAsync("forgot-password", new { email = NewEmail() });

        known.StatusCode.Should().Be(HttpStatusCode.OK);
        unknown.StatusCode.Should().Be(HttpStatusCode.OK);
        (await MessageOfAsync(unknown)).Should().Be(await MessageOfAsync(known));
        Fixture.Emails.Emails.Should().ContainSingle().Which.Should().BeOfType<PasswordResetEmail>();
    }

    private static string NewEmail() => $"{Guid.NewGuid():N}@example.test";

    private Task<HttpResponseMessage> SignUpAsync(string email, string organizationName) => PostAsync("register", new
    {
        firstName = "Zoé", lastName = "Côté", email, password = _password, confirmPassword = _password, organizationName
    });

    private async Task<HttpResponseMessage> PostAsync(string action, object body)
    {
        using var client = Fixture.CreateAnonymousClient();
        return await client.PostAsJsonAsync($"/api/auth/{action}", body);
    }

    private static async Task<string?> MessageOfAsync(HttpResponseMessage answer) =>
        (await answer.Content.ReadFromJsonAsync<JsonNode>())!["message"]?.GetValue<string>();

    private async Task<List<LeadTracker.Core.Entities.Organization>> OrganizationsAsync(string name)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Organizations.Where(organization => organization.Name == name).ToListAsync();
    }
}
