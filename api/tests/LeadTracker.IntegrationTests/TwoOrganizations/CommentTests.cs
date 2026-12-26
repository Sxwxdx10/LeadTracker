using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Comments and their replies. The seeded comment is the member's, on the lead, its task and its activity.
/// What another organization may see of them is checked in <see cref="IsolationCases"/>.
/// </summary>
public class CommentTests : TwoOrganizationsTest
{
    public CommentTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task Replies_AppearUnderTheirParent_InEveryList()
    {
        var reply = await AddAsync(First.Admin, "Reply", First.Comment.Id);
        var later = await AddAsync(First.Member, "Later reply", First.Comment.Id);
        var answer = await AddAsync(First.Member, "Answer to the reply", reply);

        using var client = Fixture.CreateClient(First.Member);
        foreach (var list in new[] { $"lead/{First.Lead.Id}", $"task/{First.Task.Id}", $"activity/{First.Activity.Id}", "", $"?leadId={First.Lead.Id}" })
        {
            var answered = (await client.GetFromJsonAsync<JsonNode>($"/api/comments/{list}"))!;
            var comment = (answered as JsonArray ?? answered["data"]!.AsArray()).Should().ContainSingle(list).Subject!;
            Tree(comment).Should().Be($"{First.Comment.Id}({reply}({answer}()),{later}())", list);
        }
        Tree((await client.GetFromJsonAsync<JsonNode>($"/api/comments/{First.Comment.Id}"))!)
            .Should().Be($"{First.Comment.Id}({reply}({answer}()),{later}())");
        (await client.GetFromJsonAsync<JsonNode>($"/api/comments/{answer}"))!["userName"]!.GetValue<string>()
            .Should().Be(First.Member.BusinessUser.FullName);
    }

    [Fact]
    public async Task Reply_BelongsToTheSameRecordsAsItsParent()
    {
        using var client = Fixture.CreateClient(First.Admin);
        var otherLead = await CreateLeadAsync(client);

        var reply = await AddAsync(First.Admin, "Reply", First.Comment.Id, otherLead);

        await using var context = Fixture.CreateUnfilteredContext();
        var stored = await context.Comments.SingleAsync(comment => comment.Id == reply);
        (stored.LeadId, stored.TaskId, stored.ActivityId).Should().Be((First.Lead.Id, First.Task.Id, First.Activity.Id));
    }

    [Fact]
    public async Task OnlyTheAuthor_EditsOrDeletesAComment()
    {
        using var admin = Fixture.CreateClient(First.Admin);
        using var author = Fixture.CreateClient(First.Member);
        var path = $"/api/comments/{First.Comment.Id}";

        (await admin.PutAsJsonAsync(path, new { content = "Changed by someone else" })).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await admin.DeleteAsync(path)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        var kept = (await author.GetFromJsonAsync<JsonNode>(path))!;
        kept["content"]!.GetValue<string>().Should().Be(First.Comment.Content);
        kept["isEdited"]!.GetValue<bool>().Should().BeFalse();

        (await author.PutAsJsonAsync(path, new { content = "Changed by its author" })).StatusCode.Should().Be(HttpStatusCode.OK);
        var edited = (await author.GetFromJsonAsync<JsonNode>(path))!;
        edited["content"]!.GetValue<string>().Should().Be("Changed by its author");
        edited["isEdited"]!.GetValue<bool>().Should().BeTrue();

        (await author.DeleteAsync(path)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await author.GetAsync(path)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task CommentWithReplies_IsNotDeleted_SoTheRepliesOfOthersAreKept()
    {
        var reply = await AddAsync(First.Admin, "Reply", First.Comment.Id);
        using var author = Fixture.CreateClient(First.Member);
        using var admin = Fixture.CreateClient(First.Admin);

        (await author.DeleteAsync($"/api/comments/{First.Comment.Id}")).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await StoredAsync()).Should().BeEquivalentTo(new[] { First.Comment.Id, reply });

        (await admin.DeleteAsync($"/api/comments/{reply}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await author.DeleteAsync($"/api/comments/{First.Comment.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await StoredAsync()).Should().BeEmpty();
    }

    [Theory]
    [InlineData("tasks")]
    [InlineData("activities")]
    [InlineData("leads")]
    public async Task DeletingTheRecord_DeletesItsCommentsAndTheirReplies(string path)
    {
        await AddAsync(First.Admin, "Reply", await AddAsync(First.Admin, "Reply", First.Comment.Id));
        using var client = Fixture.CreateClient(First.Admin);
        var id = path switch { "tasks" => First.Task.Id, "activities" => First.Activity.Id, _ => First.Lead.Id };
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/{path}/{id}");
        if (path == "leads")
        {
            request.Content = JsonContent.Create(new { confirmedTaskIds = new[] { First.Task.Id }, confirmedTwice = true });
        }

        (await client.SendAsync(request)).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await StoredAsync()).Should().BeEmpty();
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public async Task CommentWithNoText_IsRefused(string? content)
    {
        using var client = Fixture.CreateClient(First.Member);
        (await client.PostAsJsonAsync("/api/comments", new { content, leadId = First.Lead.Id })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync($"/api/comments/{First.Comment.Id}", new { content })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Comments_AreNewestFirst_AndPaged()
    {
        var second = await AddAsync(First.Member, "Second");
        var third = await AddAsync(First.Member, "Third");
        using var client = Fixture.CreateClient(First.Member);

        var page = (await client.GetFromJsonAsync<JsonNode>($"/api/comments?leadId={First.Lead.Id}&pageSize=2"))!;
        page["data"]!.AsArray().Select(Id).Should().Equal(third, second);
        page["totalCount"]!.GetValue<int>().Should().Be(3);
        page["hasNextPage"]!.GetValue<bool>().Should().BeTrue();
        var last = (await client.GetFromJsonAsync<JsonNode>($"/api/comments?leadId={First.Lead.Id}&pageSize=2&pageNumber=2"))!;
        last["data"]!.AsArray().Select(Id).Should().Equal(First.Comment.Id);
        (await client.GetFromJsonAsync<JsonArray>($"/api/comments/lead/{First.Lead.Id}"))!.Select(Id)
            .Should().Equal(third, second, First.Comment.Id);
    }

    private static Guid Id(JsonNode? comment) => comment!["id"]!.GetValue<Guid>();

    private static string Tree(JsonNode comment) =>
        $"{Id(comment)}({string.Join(",", comment["replies"]!.AsArray().Select(reply => Tree(reply!)))})";

    private async Task<Guid> AddAsync(SeededUser author, string content, Guid? parent = null, Guid? lead = null)
    {
        using var client = Fixture.CreateClient(author);
        var response = await client.PostAsJsonAsync("/api/comments", new { content, leadId = lead ?? First.Lead.Id, parentCommentId = parent });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return Id(await response.Content.ReadFromJsonAsync<JsonNode>());
    }

    private async Task<Guid> CreateLeadAsync(HttpClient client)
    {
        var response = await client.PostAsJsonAsync("/api/leads", new { title = "Other", stageId = First.Stage.Id });
        response.StatusCode.Should().Be(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        return Id(await response.Content.ReadFromJsonAsync<JsonNode>());
    }

    private async Task<List<Guid>> StoredAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Comments.Where(comment => comment.OrganizationId == First.Id).Select(comment => comment.Id).ToListAsync();
    }
}
