using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Checks the shared setup itself, so the API tests built on it can trust it.
/// </summary>
public class TwoOrganizationsSetupTests : TwoOrganizationsTest
{
    public TwoOrganizationsSetupTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task Database_IsBuiltByTheRealMigrations()
    {
        await using var context = Fixture.CreateUnfilteredContext();

        var applied = await context.Database.GetAppliedMigrationsAsync();

        applied.Should().NotBeEmpty().And.Equal(context.Database.GetMigrations());
    }

    [Fact]
    public async Task EachOrganization_HasOneOfEveryRecord()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        var recordTypes = context.Model.GetEntityTypes()
            .Select(entityType => entityType.ClrType)
            .Where(type => type.Assembly == typeof(TenantEntity).Assembly)
            .ToList();
        var tenantTypes = recordTypes.Where(type => typeof(TenantEntity).IsAssignableFrom(type)).ToList();

        // Records that are not a TenantEntity are checked by name below.
        recordTypes.Except(tenantTypes).Should().BeEquivalentTo(
            new[] { typeof(Organization), typeof(ApplicationUser), typeof(RefreshToken) },
            "a new kind of record must be added to the seeder and to this test");

        foreach (var organization in new[] { First, Second })
        {
            foreach (var type in tenantTypes)
            {
                // One administrator and one ordinary user, and one of everything else.
                var expected = type == typeof(User) ? 2 : 1;
                (await CountAsync(context, type, organization.Id)).Should().Be(expected,
                    "{0} should have its own {1}", organization.Organization.Name, type.Name);
            }

            (await context.Organizations.CountAsync(stored => stored.Id == organization.Id)).Should().Be(1);
            (await context.Users.CountAsync(user => user.OrganizationId == organization.Id)).Should().Be(2);
            (await context.RefreshTokens.CountAsync(token => token.User.OrganizationId == organization.Id)).Should().Be(1);
        }
    }

    [Fact]
    public async Task SignedInUsers_SeeOnlyTheirOwnOrganization()
    {
        foreach (var organization in new[] { First, Second })
        {
            foreach (var user in new[] { organization.Admin, organization.Member })
            {
                using var client = Fixture.CreateClient(user);

                var tasks = await client.GetFromJsonAsync<List<TaskResponseDto>>($"/api/tasks/lead/{organization.Lead.Id}");

                tasks.Should().ContainSingle().Which.Id.Should().Be(organization.Task.Id);
            }
        }
    }

    [Fact]
    public async Task OnlyTheAdministrator_HasTheAdminRole()
    {
        using var admin = Fixture.CreateClient(First.Admin);
        using var member = Fixture.CreateClient(First.Member);

        (await admin.GetAsync("/api/users/invitations")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await member.GetAsync("/api/users/invitations")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task OutgoingEmail_IsRecordedInsteadOfSent()
    {
        using var client = Fixture.CreateClient(First.Admin);
        var request = new InviteUserRequest
        {
            Email = $"new@{First.Organization.Domain}.test",
            FirstName = "New",
            LastName = "Person",
            Role = "User"
        };

        var response = await client.PostAsJsonAsync("/api/users/invite", request);

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var email = Fixture.Emails.Emails.Should().ContainSingle().Which.Should().BeOfType<UserInvitationEmail>().Subject;
        email.ToEmail.Should().Be(request.Email);
        email.OrganizationName.Should().Be(First.Organization.Name);
    }

    private static Task<int> CountAsync(LeadTrackerDbContext context, Type type, Guid organizationId)
    {
        var count = typeof(TwoOrganizationsSetupTests)
            .GetMethod(nameof(CountOfAsync), System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!
            .MakeGenericMethod(type);
        return (Task<int>)count.Invoke(null, new object[] { context, organizationId })!;
    }

    private static Task<int> CountOfAsync<T>(LeadTrackerDbContext context, Guid organizationId) where T : TenantEntity =>
        context.Set<T>().CountAsync(entity => entity.OrganizationId == organizationId);
}
