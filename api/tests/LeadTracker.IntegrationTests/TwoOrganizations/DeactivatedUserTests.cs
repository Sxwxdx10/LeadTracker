using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using LeadTracker.Core.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

public class DeactivatedUserTests : TwoOrganizationsTest
{
    private readonly string _password = $"Aa1!{Guid.NewGuid():N}";

    public DeactivatedUserTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task DeactivatedUser_CannotGetANewSession()
    {
        await SetPasswordAsync(First.Member);
        var signedIn = await LoginAsync(First.Member);
        signedIn.StatusCode.Should().Be(HttpStatusCode.OK);
        var refreshed = await RefreshAsync(RefreshTokenOf(signedIn));
        refreshed.StatusCode.Should().Be(HttpStatusCode.OK, "the session works while the user is active");

        (await SetActiveAsync(First.Admin, First.Member, false)).StatusCode.Should().Be(HttpStatusCode.OK);

        (await RefreshAsync(RefreshTokenOf(refreshed))).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await LoginAsync(First.Member)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task DeactivatedAdmin_CannotReactivateItself()
    {
        (await SetActiveAsync(First.Admin, First.Admin, false)).StatusCode.Should().Be(HttpStatusCode.OK);

        var answer = await SetActiveAsync(First.Admin, First.Admin, true);

        answer.StatusCode.Should().Be(HttpStatusCode.Unauthorized, "the access token was issued before the deactivation");
        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Users.SingleAsync(user => user.Id == First.Admin.Account.Id)).IsActive.Should().BeFalse();
        (await context.BusinessUsers.SingleAsync(user => user.Id == First.Admin.BusinessUser.Id)).IsActive.Should().BeFalse();
    }

    private async Task SetPasswordAsync(SeededUser user)
    {
        using var scope = Fixture.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var account = await users.FindByIdAsync(user.Account.Id.ToString());
        (await users.AddPasswordAsync(account!, _password)).Succeeded.Should().BeTrue();
    }

    private Task<HttpResponseMessage> LoginAsync(SeededUser user) =>
        PostAsync("login", new { email = user.Account.Email, password = _password, organizationDomain = First.Organization.Domain });

    private Task<HttpResponseMessage> RefreshAsync(string refreshToken) => PostAsync("refresh", new { refreshToken });

    private async Task<HttpResponseMessage> PostAsync(string action, object body)
    {
        using var client = new HttpClient(Fixture.CreateHandler()) { BaseAddress = new Uri("http://localhost") };
        return await client.PostAsJsonAsync($"/api/auth/{action}", body);
    }

    private async Task<HttpResponseMessage> SetActiveAsync(SeededUser caller, SeededUser user, bool isActive)
    {
        using var client = Fixture.CreateClient(caller);
        return await client.PutAsJsonAsync($"/api/users/{user.BusinessUser.Id}/status", new { isActive });
    }

    /// <summary>The refresh token is only in the cookie, never in the answer's body.</summary>
    private static string RefreshTokenOf(HttpResponseMessage response)
    {
        var cookie = response.Headers.GetValues("Set-Cookie").Should().ContainSingle().Subject;
        return Uri.UnescapeDataString(cookie.Split(';')[0].Split('=', 2)[1]);
    }
}
