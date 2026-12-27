using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Swashbuckle.AspNetCore.Swagger;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// One action that Swagger can't describe takes the whole /swagger page down.
/// </summary>
public class ApiDocumentationTests : TwoOrganizationsTest
{
    public ApiDocumentationTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task TheDocumentation_DescribesTheApi_WithItsUploadsAndItsToken()
    {
        using var scope = Fixture.Services.CreateScope();
        var document = await scope.ServiceProvider.GetRequiredService<IAsyncSwaggerProvider>().GetSwaggerAsync("v1");

        var upload = document.Paths["/api/Attachments"].Operations![HttpMethod.Post];
        upload.RequestBody!.Content!["multipart/form-data"].Schema!.Properties.Should().ContainKeys("file", "leadId");
        document.Security.Should().ContainSingle().Which.Keys.Should().ContainSingle().Which.Reference.Id.Should().Be("Bearer");
    }
}
