using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using LeadTracker.Core.Entities;
using LeadTracker.Infrastructure.Services;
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
        (await SetRolesAsync(First.Member, "Admin")).StatusCode.Should().Be(HttpStatusCode.OK, "another admin has to remain");
        (await SetActiveAsync(First.Admin, First.Admin, false)).StatusCode.Should().Be(HttpStatusCode.OK);

        var answer = await SetActiveAsync(First.Admin, First.Admin, true);

        answer.StatusCode.Should().Be(HttpStatusCode.Unauthorized, "the access token was issued before the deactivation");
        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Users.SingleAsync(user => user.Id == First.Admin.Account.Id)).IsActive.Should().BeFalse();
        (await context.BusinessUsers.SingleAsync(user => user.Id == First.Admin.BusinessUser.Id)).IsActive.Should().BeFalse();
    }

    [Fact]
    public async Task TheLastActiveAdmin_CanNeitherBeDeactivatedNorDemoted()
    {
        await SetRolesAsync(First.Member, "Admin");
        (await SetActiveAsync(First.Admin, First.Member, false)).StatusCode.Should().Be(HttpStatusCode.OK);

        (await SetActiveAsync(First.Admin, First.Admin, false)).StatusCode.Should().Be(HttpStatusCode.Conflict, "the other admin is deactivated");
        var demoted = await SetRolesAsync(First.Admin, "User");
        demoted.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await demoted.Content.ReadAsStringAsync()).Should().Contain("lastAdmin");

        await using var context = Fixture.CreateUnfilteredContext();
        (await context.ActiveAdmins(First.Id).Select(admin => admin.Id).ToListAsync()).Should().Equal(First.Admin.BusinessUser.Id);
    }

    [Fact]
    public async Task AnUnknownRole_LeavesTheRolesAsTheyWere()
    {
        (await SetRolesAsync(First.Member, "Nothing")).IsSuccessStatusCode.Should().BeFalse();

        await using var context = Fixture.CreateUnfilteredContext();
        (await context.UserRoles.CountAsync(role => role.UserId == First.Member.Account.Id)).Should().Be(1);
    }

    [Fact]
    public async Task WorkCannotBeGivenToADeactivatedUser()
    {
        using var client = Fixture.CreateClient(First.Admin);
        object Lead(string title) => new
        {
            title, company = "Company", status = "Open", stageId = First.Stage.Id, assignedUserId = First.Member.BusinessUser.Id, currency = "CAD", probability = 50
        };
        object Work(string title) => new
        {
            title, type = "Call", priority = "Medium", dueDate = DateTime.UtcNow.AddDays(1), assignedUserId = First.Member.BusinessUser.Id
        };
        (await client.PostAsJsonAsync("/api/leads", Lead("Before"))).StatusCode.Should().Be(HttpStatusCode.Created);
        (await client.PostAsJsonAsync("/api/tasks", Work("Before"))).StatusCode.Should().Be(HttpStatusCode.Created);

        await SetActiveAsync(First.Admin, First.Member, false);

        (await client.PostAsJsonAsync("/api/leads", Lead("After"))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PostAsJsonAsync("/api/tasks", Work("After"))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync($"/api/leads/{First.Lead.Id}", Lead("Renamed"))).StatusCode.Should().Be(HttpStatusCode.OK, "it was already theirs");
    }

    private async Task<HttpResponseMessage> SetRolesAsync(SeededUser user, string role)
    {
        using var client = Fixture.CreateClient(First.Admin);
        return await client.PutAsJsonAsync($"/api/users/{user.BusinessUser.Id}/roles", new { roles = new[] { role } });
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
