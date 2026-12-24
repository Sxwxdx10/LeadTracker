using FluentAssertions;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Runs the isolation case of every endpoint, and fails when an endpoint has none.
/// The cases are in <see cref="IsolationCases"/>.
/// </summary>
public class OrganizationIsolationTests : TwoOrganizationsTest
{
    public OrganizationIsolationTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    public static TheoryData<string> Endpoints => new(IsolationCases.Covered.Keys);

    [Theory]
    [MemberData(nameof(Endpoints))]
    public async Task Endpoint_KeepsOrganizationsApart(string endpoint)
    {
        var probe = new IsolationProbe(endpoint, Fixture, First, Second);
        await probe.RememberSecondAsync();

        await IsolationCases.Covered[endpoint](probe);

        (await probe.SnapshotAsync(Second)).Should().Be(probe.SecondBefore, "the other organization's records must not change");
    }

    [Fact]
    public void EveryEndpoint_HasAnIsolationCase()
    {
        var endpoints = Fixture.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .SelectMany(endpoint =>
                (endpoint.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods ?? new[] { "ANY" })
                .Select(method => $"{method} {endpoint.RoutePattern.RawText!.TrimStart('/')}"))
            .Distinct();

        endpoints.Should().BeEquivalentTo(IsolationCases.Covered.Keys.Concat(IsolationCases.NotApplicable.Keys),
            "every endpoint needs a case in IsolationCases.Covered, or a reason in IsolationCases.NotApplicable");
    }
}
