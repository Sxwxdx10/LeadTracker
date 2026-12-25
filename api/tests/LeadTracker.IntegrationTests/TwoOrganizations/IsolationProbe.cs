using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using FluentAssertions;
using LeadTracker.Core.Entities;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Calls one endpoint as the first organization and checks that nothing crosses over to or from
/// the second one. Every check also makes the same call with the first organization's own data and
/// expects it to work, so a wrong address or a broken body cannot pass for isolation.
/// </summary>
public sealed class IsolationProbe
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private static readonly string[] NeverReturned =
        { "passwordHash", "securityStamp", "concurrencyStamp", "tokenHash", "filePath", "thumbnailPath" };

    private readonly string _method;
    private readonly string _route;

    public IsolationProbe(string endpoint, TwoOrganizationsFixture fixture, SeededOrganization first, SeededOrganization second)
    {
        (_method, _route) = (endpoint.Split(' ')[0], endpoint.Split(' ')[1]);
        Fixture = fixture;
        First = first;
        Second = second;
        User = first.Admin;
    }

    public TwoOrganizationsFixture Fixture { get; }
    public SeededOrganization First { get; }
    public SeededOrganization Second { get; }

    /// <summary>Who makes the calls: the administrator, unless a record belongs to the ordinary user.</summary>
    public SeededUser User { get; private set; }

    public IsolationProbe AsMember()
    {
        User = First.Member;
        return this;
    }

    /// <summary>What was stored for the second organization before the case ran.</summary>
    public string SecondBefore { get; private set; } = null!;

    /// <summary>
    /// Call again when a case first has to add something to the second organization itself.
    /// </summary>
    public async Task RememberSecondAsync() => SecondBefore = await SnapshotAsync(Second);

    /// <summary>
    /// The second organization's ID gets a 404, and the first organization's own ID works.
    /// </summary>
    public async Task OtherIdIsNotFound(Func<SeededOrganization, object> id, Func<SeededOrganization, object>? body = null) =>
        await OtherIdIsNotFound(id(Second), id(First), body);

    public async Task OtherIdIsNotFound(object otherId, object ownId, Func<SeededOrganization, object>? body = null)
    {
        var other = await SendAsync(otherId, body?.Invoke(First));
        other.StatusCode.Should().Be(HttpStatusCode.NotFound, "the ID belongs to another organization: {0}", other.Body);

        await ExpectSuccessAsync(ownId, body?.Invoke(First));
    }

    /// <summary>
    /// The answer holds the first organization's data and nothing of the second's.
    /// </summary>
    public async Task<JsonNode> ShowsOnlyOwnData(object expected, string query = "", object? body = null, object? id = null)
    {
        var response = await ExpectSuccessAsync(id, body, query);
        response.Body.Should().Contain(expected.ToString());
        return JsonNode.Parse(response.Body)!;
    }

    /// <summary>
    /// A list under one record: empty for the second organization's record, filled for our own.
    /// </summary>
    public async Task OtherParentShowsNothing(Func<SeededOrganization, object> parentId, object expected)
    {
        (await ExpectSuccessAsync(parentId(Second), null)).Body.Should().Be("[]");
        await ShowsOnlyOwnData(expected, id: parentId(First));
    }

    /// <summary>
    /// A body that points at the second organization's record is refused and stores nothing.
    /// The same body with our own record is accepted.
    /// </summary>
    public async Task RefusesLinksToOtherOrganization(object body, Dictionary<string, Guid> otherIds, object? id = null)
    {
        foreach (var (property, otherId) in otherIds)
        {
            var linked = JsonSerializer.SerializeToNode(body, WebJson)!.AsObject();
            linked.ContainsKey(property).Should().BeTrue("the valid body must set {0}", property);
            linked[property] = otherId;
            await IsRefusedAndStoresNothing(linked, property, id);
        }

        await ExpectSuccessAsync(id, body);
    }

    public async Task<Answer> IsRefusedAndStoresNothing(object body, string link = "stage or user", object? id = null)
    {
        var before = await SnapshotAsync(First);

        var response = await SendAsync(id, body);

        ((int)response.StatusCode).Should().BeOneOf(new[] { 400, 404 }, "{0} belongs to another organization: {1}", link, response.Body);
        (await SnapshotAsync(First)).Should().Be(before, "a refused request must not store anything");
        return response;
    }

    public async Task<Answer> ExpectSuccessAsync(object? id, object? body, string query = "")
    {
        var response = await SendAsync(id, body, query);
        ((int)response.StatusCode).Should().BeInRange(200, 299, response.Body);
        ExpectNothingOfSecond(response.Body);
        foreach (var field in NeverReturned)
        {
            response.Body.Should().NotContainEquivalentOf($"\"{field}\":", "this field never leaves the server");
        }

        return response;
    }

    public async Task<Answer> SendAsync(object? id, object? body, string query = "", SeededUser? user = null)
    {
        using var client = Fixture.CreateClient(user ?? User);
        var path = id == null ? _route : Regex.Replace(_route, "{[^}]+}", id.ToString()!);
        path.Should().NotContain("{", "the case must give the ID in the address");
        using var request = new HttpRequestMessage(new HttpMethod(_method), $"/{path}{query}");
        request.Content = body switch
        {
            null => null,
            HttpContent content => content,
            _ => JsonContent.Create(body)
        };

        using var response = await client.SendAsync(request);
        return new Answer(response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    public void ExpectNothingOfSecond(string text)
    {
        text.Should().NotContain("Second ").And.NotContain(Second.Organization.Domain);
        foreach (var id in Second.AllIds())
        {
            text.Should().NotContain(id.ToString());
        }
    }

    /// <summary>
    /// Every stored row of an organization, as text, to compare before and after a call.
    /// </summary>
    public async Task<string> SnapshotAsync(SeededOrganization organization)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        var rows = new List<string>();
        foreach (var type in context.Model.GetEntityTypes().Select(entity => entity.ClrType).Where(typeof(TenantEntity).IsAssignableFrom))
        {
            await (Task)GetType().GetMethod(nameof(AddRowsAsync), System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!
                .MakeGenericMethod(type).Invoke(null, new object[] { context, organization.Id, rows })!;
        }

        var accounts = await context.Users.AsNoTracking().Where(user => user.OrganizationId == organization.Id).ToListAsync();
        var accountIds = accounts.Select(account => account.Id).ToList();
        AddRows(context, accounts, rows);
        AddRows(context, await context.Organizations.AsNoTracking().Where(stored => stored.Id == organization.Id).ToListAsync(), rows);
        AddRows(context, await context.UserRoles.AsNoTracking().Where(role => accountIds.Contains(role.UserId)).ToListAsync(), rows);
        AddRows(context, await context.RefreshTokens.AsNoTracking().Where(token => accountIds.Contains(token.UserId)).ToListAsync(), rows);
        return string.Join('\n', rows.Order(StringComparer.Ordinal));
    }

    private static async Task AddRowsAsync<T>(DbContext context, Guid organizationId, List<string> rows) where T : TenantEntity =>
        AddRows(context, await context.Set<T>().AsNoTracking().Where(entity => entity.OrganizationId == organizationId).ToListAsync(), rows);

    private static void AddRows<T>(DbContext context, IEnumerable<T> entities, List<string> rows) where T : class =>
        rows.AddRange(entities.Select(entity => typeof(T).Name + " " + string.Join("; ",
            context.Entry(entity).Properties.Select(property =>
                $"{property.Metadata.Name}={JsonSerializer.Serialize(property.CurrentValue)}"))));

    public sealed record Answer(HttpStatusCode StatusCode, string Body);
}
