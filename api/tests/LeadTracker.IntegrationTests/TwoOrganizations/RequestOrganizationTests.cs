using System.Net;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The access token decides the organization of a request. The X-Org-Id header may only repeat it.
/// </summary>
public class RequestOrganizationTests : TwoOrganizationsTest
{
    public RequestOrganizationTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task Header_WithTheirOwnOrganization_IsAccepted()
    {
        var answer = await GetLeadsAsync(First.Id.ToString());

        answer.Status.Should().Be(HttpStatusCode.OK);
        answer.Body.Should().Contain(First.Lead.Id.ToString()).And.NotContain(Second.Lead.Id.ToString());
    }

    [Fact]
    public async Task Header_WithAnotherOrganization_IsRefused()
    {
        var answer = await GetLeadsAsync(Second.Id.ToString());

        answer.Status.Should().Be(HttpStatusCode.Forbidden);
        answer.Body.Should().Contain("does not match").And.NotContain(Second.Lead.Id.ToString());
    }

    [Fact]
    public async Task Header_ThatIsNotAnId_IsRefused()
    {
        var answer = await GetLeadsAsync("not-an-id");

        answer.Status.Should().Be(HttpStatusCode.Forbidden);
        answer.Body.Should().Contain("Invalid organization header");
    }

    [Fact]
    public async Task DeactivatedOrganization_IsRefused_WhileTheTokenIsStillValid()
    {
        (await GetLeadsAsync()).Status.Should().Be(HttpStatusCode.OK);
        await ChangeAsync(context => context.Organizations
            .Where(organization => organization.Id == First.Id)
            .ExecuteUpdateAsync(update => update.SetProperty(organization => organization.IsActive, false)));

        var answer = await GetLeadsAsync();

        answer.Status.Should().Be(HttpStatusCode.Forbidden);
        answer.Body.Should().Contain("inactive");
    }

    private async Task<(HttpStatusCode Status, string Body)> GetLeadsAsync(string? organizationHeader = null)
    {
        using var client = Fixture.CreateClient(First.Admin);
        if (organizationHeader != null)
        {
            client.DefaultRequestHeaders.Add("X-Org-Id", organizationHeader);
        }

        var response = await client.GetAsync("/api/leads");
        return (response.StatusCode, await response.Content.ReadAsStringAsync());
    }
}
