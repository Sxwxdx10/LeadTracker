using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.Entities;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Deleting a stage. When it has leads, they are all listed and the user confirms twice; then they move to "Non assigné".
/// </summary>
public class StageDeletionTests : PipelineTest
{
    private const string Unassigned = "Non assigné";

    public StageDeletionTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task AStageWithNoLead_IsDeletedAtOnce()
    {
        (await DeleteAsync("Négociation")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await StagesAsync()).Should().NotContain("Négociation").And.NotContain(Unassigned);
    }

    public static TheoryData<string> Unconfirmed => new() { "nothing", "once", "one lead", "another lead" };

    [Theory]
    [MemberData(nameof(Unconfirmed))]
    public async Task WithoutBothConfirmations_TheLeadsAreListed_AndNothingChanges(string confirmation)
    {
        var before = await StateAsync();

        var response = await DeleteAsync("Fermé - Gagné", confirmation switch
        {
            "nothing" => null,
            "once" => new { confirmedLeadIds = new[] { Leads["Dan"], Leads["Eve"] } },
            "one lead" => new { confirmedLeadIds = new[] { Leads["Dan"] }, confirmedTwice = true },
            _ => new { confirmedLeadIds = new[] { Leads["Dan"], Leads["Ada"] }, confirmedTwice = true }
        });

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        var leads = (await response.Content.ReadFromJsonAsync<JsonNode>())!["leads"]!.AsArray();
        leads.Select(lead => $"{lead!["title"]}|{lead["fullName"]}|{lead["status"]}|{lead["assignedUserName"]}").Should().BeEquivalentTo(
            $"Dan's project|Dan Ingalls|Won|{First.Admin.BusinessUser.FullName}", $"Eve's project|Eve Online|Won|{First.Member.BusinessUser.FullName}");
        NamesOf(leads.Select(lead => lead!["id"]!.GetValue<Guid>())).Should().Equal("Dan", "Eve");
        (await StateAsync()).Should().Equal(before);
    }

    [Fact]
    public async Task WithBothConfirmations_TheStageIsDeleted_AndItsLeadsMoveToUnassigned()
    {
        var before = await StateAsync();

        (await DeleteAsync("Fermé - Gagné", Confirm("Dan", "Eve"))).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await StagesAsync()).Should().Equal("First stage", "Nouveau", "Qualifié", "Proposition", "Négociation", "Fermé - Perdu", Unassigned);
        (await StateAsync()).Should().Equal(before.Select(lead => lead.Replace("Fermé - Gagné", Unassigned))); // Sales stay sales, in the reports too
    }

    [Fact]
    public async Task TheNextStage_UsesTheSameUnassignedStage()
    {
        await DeleteAsync("Nouveau", Confirm("Ada"));
        await DeleteAsync("Qualifié", Confirm("Bob"));

        (await StagesAsync()).Should().ContainSingle(name => name == Unassigned);
        (await StateAsync()).Count(lead => lead.Contains(Unassigned)).Should().Be(2);
    }

    [Fact]
    public async Task ALeadAddedSinceTheList_IsShownBeforeAnythingChanges()
    {
        await SendAsync(First.Member, HttpMethod.Put, $"/api/leads/{Leads["Bob"]}", new { title = "Bob's project", stageId = Stages["Nouveau"] });

        var response = await DeleteAsync("Nouveau", Confirm("Ada"));

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["leads"]!.AsArray().Should().HaveCount(2);
        (await StagesAsync()).Should().Contain("Nouveau");
    }

    [Fact]
    public async Task ALeadAddedDuringTheDeletion_IsNotMovedUnseen()
    {
        HttpResponseMessage? response = null;
        await RunDuringAChangeAsync(async context =>
        {
            context.Leads.Add(new Lead { OrganizationId = First.Id, Title = "Last minute", StageId = Stages["Négociation"] });
            await context.SaveChangesAsync();
        }, async () => response = await DeleteAsync("Négociation"));

        response!.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await StagesAsync()).Should().Contain("Négociation");
    }

    [Fact]
    public async Task TheUnassignedStage_IsKeptWhileItHasLeads()
    {
        await DeleteAsync("Nouveau", Confirm("Ada"));
        Stages[Unassigned] = (await GetAsync($"/api/leads/{Leads["Ada"]}"))["stageId"]!.GetValue<Guid>();

        (await DeleteAsync(Unassigned, Confirm("Ada"))).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        (await StagesAsync()).Should().Contain(Unassigned);
        await SendAsync(First.Member, HttpMethod.Post, "/api/kanban/leads/move", new { leadId = Leads["Ada"], toStageId = Stages["Qualifié"] });
        (await DeleteAsync(Unassigned)).StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task AMember_CannotDeleteAStage()
    {
        using var client = Fixture.CreateClient(First.Member);

        (await client.DeleteAsync($"/api/kanban/stages/{Stages["Négociation"]}")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await StagesAsync()).Should().Contain("Négociation");
    }

    private object Confirm(params string[] leads) => new { confirmedLeadIds = leads.Select(name => Leads[name]), confirmedTwice = true };

    private async Task<HttpResponseMessage> DeleteAsync(string stage, object? confirmation = null)
    {
        using var client = Fixture.CreateClient(First.Admin);
        return await client.SendAsync(new HttpRequestMessage(HttpMethod.Delete, $"/api/kanban/stages/{Stages[stage]}")
        {
            Content = confirmation == null ? null : JsonContent.Create(confirmation)
        });
    }

    private async Task<IEnumerable<string>> StagesAsync() =>
        (await GetAsync("/api/stages")).AsArray().Select(stage => stage!["name"]!.GetValue<string>());

    /// <summary>What is really stored: each lead with its stage, status, value and last change.</summary>
    private async Task<List<string>> StateAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Leads.Where(lead => lead.OrganizationId == First.Id).OrderBy(lead => lead.Title)
            .Select(lead => $"{lead.Title}|{lead.Stage.Name}|{lead.Status}|{lead.EstimatedValue}|{lead.UpdatedAt:O}").ToListAsync();
    }
}
