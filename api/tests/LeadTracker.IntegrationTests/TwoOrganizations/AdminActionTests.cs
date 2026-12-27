using System.Net;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Everything under users, organization, stages, seed and monitoring is for administrators, unless
/// it is listed here as open to every user. A new endpoint there is checked without adding it.
/// The isolation cases make the same calls as an administrator and expect them to work.
/// </summary>
public class AdminActionTests : TwoOrganizationsTest
{
    private static readonly string[] AdminAreas =
    {
        "api/Users", "api/Organization", "api/Stages", "api/Kanban/stages", "api/Seed", "api/Leads/seed", "api/Monitoring"
    };

    private static readonly string[] OpenToEveryUser =
    {
        "GET api/Users/simple",
        "PUT api/Users/me",
        "DELETE api/Users/me",
        "GET api/Organization",
        "GET api/Organization/logo",
        "GET api/Stages",
        "GET api/Stages/{id}",
        "GET api/Kanban/stages"
    };

    public AdminActionTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    public static TheoryData<string> AdminActions => new(IsolationCases.Covered.Keys
        .Where(endpoint => AdminAreas.Any(area => (endpoint.Split(' ')[1] + "/").StartsWith(area + "/", StringComparison.Ordinal)))
        .Except(OpenToEveryUser));

    public static TheoryData<string> OpenActions => new(OpenToEveryUser);

    [Theory]
    [MemberData(nameof(AdminActions))]
    public async Task AdminAction_RefusesAnOrdinaryUser(string endpoint) =>
        (await CallAsync(endpoint, First.Member)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

    [Theory]
    [MemberData(nameof(AdminActions))]
    public async Task AdminAction_RefusesAFormerAdministrator(string endpoint)
    {
        // The access token still says "Admin": it was issued before the role was taken away.
        await using (var context = Fixture.CreateUnfilteredContext())
        {
            await context.UserRoles.Where(role => role.UserId == First.Admin.Account.Id).ExecuteDeleteAsync();
        }

        (await CallAsync(endpoint, First.Admin)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Theory]
    [MemberData(nameof(OpenActions))]
    public async Task OpenAction_LetsAnOrdinaryUserIn(string endpoint) =>
        (await CallAsync(endpoint, First.Member)).StatusCode.Should().NotBe(HttpStatusCode.Forbidden).And.NotBe(HttpStatusCode.Unauthorized);

    private Task<IsolationProbe.Answer> CallAsync(string endpoint, SeededUser user)
    {
        var id = endpoint.Contains("invitationId") ? First.Invitation.Id
            : endpoint.Contains("tages/") ? First.Stage.Id
            : First.Member.BusinessUser.Id;
        return new IsolationProbe(endpoint, Fixture, First, Second).SendAsync(id, null, user: user);
    }
}
