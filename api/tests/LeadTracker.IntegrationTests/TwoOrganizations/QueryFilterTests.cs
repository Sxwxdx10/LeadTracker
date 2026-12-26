using System.Reflection;
using FluentAssertions;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The filter that every query gets, for every kind of record an organization owns.
/// <see cref="TwoOrganizationsSetupTests"/> checks that each organization has one of every kind.
/// </summary>
public class QueryFilterTests : TwoOrganizationsTest
{
    public QueryFilterTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    public static TheoryData<Type> OwnedRecords => new(typeof(TenantEntity).Assembly.GetTypes()
        .Where(type => type.IsSubclassOf(typeof(TenantEntity)) && !type.IsAbstract));

    [Theory]
    [MemberData(nameof(OwnedRecords))]
    public async Task Queries_ReturnOnlyTheRecordsOfTheCurrentOrganization(Type type)
    {
        (await OwnersAsync(type, First.Id)).Should().NotBeEmpty().And.OnlyContain(owner => owner == First.Id);
    }

    [Theory]
    [MemberData(nameof(OwnedRecords))]
    public async Task Queries_ReturnNothing_WithoutAnOrganization(Type type)
    {
        (await OwnersAsync(type, null)).Should().BeEmpty();
    }

    [Fact]
    public async Task EveryTableOfOwnedRecords_HasAnIndexThatStartsWithTheOrganization()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        var tables = context.Model.GetEntityTypes()
            .Where(entity => typeof(TenantEntity).IsAssignableFrom(entity.ClrType))
            .Select(entity => entity.GetTableName()!)
            .ToList();

        var indexed = await context.Database.SqlQuery<string>(
            $"""
            SELECT DISTINCT t.relname::text AS "Value"
            FROM pg_index i
            JOIN pg_class t ON t.oid = i.indrelid
            JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = i.indkey[0]
            WHERE a.attname = 'OrganizationId'
            """).ToListAsync();

        tables.Except(indexed).Should().BeEmpty();
    }

    /// <summary>Whose records a query returns, with the API's own services.</summary>
    private async Task<List<Guid>> OwnersAsync(Type type, Guid? organizationId)
    {
        await using var scope = Fixture.Services.CreateAsyncScope();
        var current = (TenantContext)scope.ServiceProvider.GetRequiredService<ITenantContext>();
        current.OrganizationId.Should().BeNull("a new request has no organization yet");
        current.OrganizationId = organizationId;

        var context = scope.ServiceProvider.GetRequiredService<LeadTrackerDbContext>();
        var owners = typeof(QueryFilterTests)
            .GetMethod(nameof(OwnersOfAsync), BindingFlags.NonPublic | BindingFlags.Static)!
            .MakeGenericMethod(type);
        return await (Task<List<Guid>>)owners.Invoke(null, new object[] { context })!;
    }

    private static Task<List<Guid>> OwnersOfAsync<T>(LeadTrackerDbContext context) where T : TenantEntity =>
        context.Set<T>().Select(record => record.OrganizationId).ToListAsync();
}
