using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.Entities;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Base class for the tests of the board, the reports and the search. The first organization has the six usual stages
/// and these seven leads, so that every total can be counted by hand:
/// <code>
/// lead   stage           status       value  prob.  source    assigned to  created
/// First  First stage     Open        1000     50%   (own)     member       now
/// Ada    Nouveau         Open        2000     10%   Website   member       1 day ago
/// Bob    Qualifié        Qualified   3000     40%   Website   admin        2 days ago
/// Cleo   Proposition     InProgress  (none)   60%   LinkedIn  member       3 days ago
/// Dan    Fermé - Gagné   Won         5000    100%   Website   admin        5 days ago, won 2 days ago
/// Finn   Fermé - Perdu   Lost         800      0%   (none)    nobody       5 days ago
/// Eve    Fermé - Gagné   Won         1500.50 100%   LinkedIn  member       40 days ago, won 10 days ago
/// </code>
/// The other organization has one more won lead, which no total may count.
/// </summary>
public abstract class PipelineTest : TwoOrganizationsTest
{
    protected PipelineTest(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    protected Dictionary<string, Guid> Stages { get; } = new();
    protected Dictionary<string, Guid> Leads { get; } = new();

    public override async Task InitializeAsync()
    {
        await base.InitializeAsync();
        await using var context = Fixture.CreateUnfilteredContext();
        Stages["First stage"] = First.Stage.Id;
        Leads["First"] = First.Lead.Id;
        foreach (var name in new[] { "Nouveau", "Qualifié", "Proposition", "Négociation", "Fermé - Gagné", "Fermé - Perdu" })
        {
            var stage = new Stage
            {
                OrganizationId = First.Id,
                Name = name,
                Order = Stages.Count + 1,
                IsWonStage = name == "Fermé - Gagné",
                IsLostStage = name == "Fermé - Perdu"
            };
            context.Stages.Add(stage);
            Stages[name] = stage.Id;
        }

        Guid member = First.Member.BusinessUser.Id, admin = First.Admin.BusinessUser.Id;
        Add("Ada", "Lovelace", "Nouveau", "Open", 2000, 10, "Website", member, 1, company: "Analytical Engines");
        Add("Bob", "Kahn", "Qualifié", "Qualified", 3000, 40, "Website", admin, 2, company: "Packets");
        Add("Cleo", "Patra", "Proposition", "InProgress", null, 60, "LinkedIn", member, 3, company: "Packets");
        Add("Dan", "Ingalls", "Fermé - Gagné", "Won", 5000, 100, "Website", admin, 5, wonDaysAgo: 2);
        Add("Finn", "Hill", "Fermé - Perdu", "Lost", 800, 0, null, null, 5);
        Add("Eve", "Online", "Fermé - Gagné", "Won", 1500.50m, 100, "LinkedIn", member, 40, wonDaysAgo: 10);
        context.Leads.Add(new Lead
        {
            OrganizationId = Second.Id, Title = "Not counted", FirstName = "Ada", LastName = "Lovelace", Company = "Packets",
            Source = "Website", Status = "Won", EstimatedValue = 99999, StageId = Second.Stage.Id
        });
        await context.SaveChangesAsync();

        void Add(string firstName, string lastName, string stage, string status, decimal? value, int probability, string? source,
            Guid? assignedTo, int daysAgo, int? wonDaysAgo = null, string? company = null)
        {
            var now = DateTime.UtcNow;
            var lead = new Lead
            {
                OrganizationId = First.Id, Title = $"{firstName}'s project", FirstName = firstName, LastName = lastName, Company = company,
                Status = status, EstimatedValue = value, Probability = probability, Source = source, AssignedUserId = assignedTo,
                StageId = Stages[stage], CreatedAt = now.AddDays(-daysAgo), UpdatedAt = now.AddDays(-(wonDaysAgo ?? daysAgo)),
                ClosedAt = wonDaysAgo.HasValue ? now.AddDays(-wonDaysAgo.Value) : null
            };
            context.Leads.Add(lead);
            Leads[firstName] = lead.Id;
        }
    }

    protected async Task<JsonNode> GetAsync(string path)
    {
        using var client = Fixture.CreateClient(First.Member);
        return (await ReadAsync(await client.GetAsync(path)))!;
    }

    protected async Task<JsonNode?> SendAsync(SeededUser user, HttpMethod method, string path, object? body = null)
    {
        using var client = Fixture.CreateClient(user);
        return await ReadAsync(await client.SendAsync(new HttpRequestMessage(method, path) { Content = body == null ? null : JsonContent.Create(body) }));
    }

    /// <summary>The names of these leads in the list of the class, sorted.</summary>
    protected IEnumerable<string> NamesOf(IEnumerable<Guid> ids) =>
        ids.Select(id => Leads.Single(lead => lead.Value == id).Key).OrderBy(name => name);

    private static async Task<JsonNode?> ReadAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.Should().BeTrue($"{(int)response.StatusCode} {body}");
        return body.Length == 0 ? null : JsonNode.Parse(body);
    }
}
