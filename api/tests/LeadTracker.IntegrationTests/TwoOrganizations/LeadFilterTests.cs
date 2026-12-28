using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// The filters of the leads page, alone, together and saved. The search box is in <see cref="LeadSearchTests"/>.
/// </summary>
public class LeadFilterTests : PipelineTest
{
    public LeadFilterTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    /// <summary>filter: the same criteria for the list and for the search, and the leads they must return</summary>
    public static TheoryData<string, string> Filters => new()
    {
        { "", "Ada,Bob,Cleo,Dan,Eve,Finn,First" },
        { "stages=Nouveau", "Ada" },
        { "stages=Nouveau,Qualifié,Fermé - Gagné", "Ada,Bob,Dan,Eve" },
        { "stages=Négociation", "" },
        { "owners=admin", "Bob,Dan" },
        { "owners=admin,member", "Ada,Bob,Cleo,Dan,Eve,First" },
        { "statuses=Won", "Dan,Eve" },
        { "statuses=Won,Lost", "Dan,Eve,Finn" },
        { "companies=Packets", "Bob,Cleo" },
        { "companies=Packets,Analytical Engines", "Ada,Bob,Cleo" },
        { "minValue=2000", "Ada,Bob,Dan" },
        { "maxValue=1500.5", "Cleo,Eve,Finn,First" }, // No value counts as 0, as on the page
        { "minValue=1000;maxValue=3000", "Ada,Bob,Eve,First" },
        { "minProbability=60", "Cleo,Dan,Eve" },
        { "minProbability=10;maxProbability=50", "Ada,Bob,First" },
        { "from=-4", "Ada,Bob,Cleo,First" },
        { "to=-4", "Dan,Eve,Finn" },
        { "from=-10;to=-2.5", "Cleo,Dan,Finn" },
        { "stages=Nouveau,Qualifié,Fermé - Gagné;owners=admin;minValue=4000", "Dan" },
        { "search=PACKETS;statuses=Qualified,Open", "Bob" },
        { "search=ada love", "Ada" }
    };

    [Theory]
    [MemberData(nameof(Filters))]
    public async Task TheList_HasTheLeadsOfTheFilter(string filter, string expected)
    {
        var query = new List<string> { "pageSize=100" };
        foreach (var (key, value) in Criteria(filter))
        {
            var name = key switch { "searchQuery" => "searchTerm", "ownerIds" => "assignedUserIds", _ => key };
            query.AddRange((value as IEnumerable<object> ?? new[] { value }).Select(item => $"{name}={Uri.EscapeDataString(Convert.ToString(item, System.Globalization.CultureInfo.InvariantCulture)!)}"));
        }

        var list = await GetAsync($"/api/leads?{string.Join('&', query)}");

        Names(list["data"]!).Should().Equal(Split(expected));
        list["totalCount"]!.GetValue<int>().Should().Be(Split(expected).Length);
    }

    /// <summary>The columns of the table that people sort by, under the names that it sends</summary>
    [Theory]
    [InlineData("firstName", "Ada,Bob,Cleo,Dan,Eve,Finn,First")]
    [InlineData("stageId", "Ada,Bob,Cleo,Dan|Eve,Finn")]
    [InlineData("expectedCloseDate", "Cleo,Ada,Bob")]
    public async Task TheList_IsSortedByTheColumnsOfTheTable(string column, string expected)
    {
        var today = new DateTime(2027, 3, 10, 0, 0, 0, DateTimeKind.Utc);
        await ChangeAsync(async context =>
        {
            foreach (var (name, days) in new[] { ("Cleo", 1), ("Ada", 2), ("Bob", 3) })
            {
                (await context.Leads.SingleAsync(lead => lead.Id == Leads[name])).ExpectedCloseDate = today.AddDays(days);
            }
            await context.SaveChangesAsync();
        });
        var groups = expected.Split(',').Select(group => group.Split('|')).ToList();

        var ascending = await SortedAsync("asc");
        var descending = await SortedAsync("desc");

        ascending.Should().HaveSameCount(groups.SelectMany(group => group));
        ascending.Select(GroupOf).Should().BeInAscendingOrder();
        descending.Select(GroupOf).Should().BeInDescendingOrder();

        int GroupOf(string name) => groups.FindIndex(group => group.Contains(name));

        async Task<List<string>> SortedAsync(string direction)
        {
            var leads = (await GetAsync($"/api/leads?pageSize=100&sortBy={column}&sortDirection={direction}"))["data"]!.AsArray();
            var names = Leads.ToDictionary(lead => lead.Value, lead => lead.Key);
            return leads.Select(lead => names[lead!["id"]!.GetValue<Guid>()]).Where(name => GroupOf(name) >= 0).ToList();
        }
    }

    [Fact]
    public async Task TheList_SaysWhenTheNextTaskOfEachLeadIsDue()
    {
        var due = new DateTime(2027, 3, 10, 14, 0, 0, DateTimeKind.Utc);
        await ChangeAsync(async context =>
        {
            Add("Ada", due.AddDays(2), "Pending");
            Add("Ada", due, "Pending");
            Add("Ada", due.AddDays(-2), "Completed");
            Add("Bob", due, "Cancelled");
            await context.SaveChangesAsync();

            void Add(string lead, DateTime dueDate, string status) => context.Tasks.Add(new Core.Entities.Task
            {
                OrganizationId = First.Id, Title = "Call", LeadId = Leads[lead], DueDate = dueDate, Status = status, AssignedUserId = First.Member.BusinessUser.Id
            });
        });

        var leads = (await GetAsync("/api/leads?pageSize=100"))["data"]!.AsArray();

        NextOf("Ada").Should().Be(due);
        NextOf("Bob").Should().BeNull();
        NextOf("Cleo").Should().BeNull();

        DateTime? NextOf(string lead) => leads.Single(found => found!["id"]!.GetValue<Guid>() == Leads[lead])!["nextTaskDueDate"]?.GetValue<DateTime>().ToUniversalTime();
    }

    [Theory]
    [MemberData(nameof(Filters))]
    public async Task TheSearch_HasTheLeadsOfTheFilter(string filter, string expected)
    {
        var found = await SendAsync(First.Member, HttpMethod.Post, "/api/leads/search", Criteria(filter));

        Names(found!["leads"]!).Should().Equal(Split(expected));
        found["totalCount"]!.GetValue<int>().Should().Be(Split(expected).Length);
    }

    /// <summary>Such leads were stored before a status moved its lead, and remain when their stage is deleted</summary>
    [Fact]
    public async Task ASaleLeftInAnOrdinaryStage_IsFoundWhereTheBoardShowsIt()
    {
        await ChangeAsync(async context =>
        {
            context.Leads.Add(new Core.Entities.Lead { OrganizationId = First.Id, Title = "Old sale", FirstName = "Old", Status = "Won", StageId = Stages["Qualifié"] });
            await context.SaveChangesAsync();
        });

        (await TitlesAsync("Qualifié")).Should().Equal("Bob's project");
        (await TitlesAsync("Fermé - Gagné")).Should().BeEquivalentTo("Dan's project", "Eve's project", "Old sale");

        await ChangeAsync(context => context.Stages.Where(stage => stage.Id == Stages["Fermé - Gagné"]).ExecuteUpdateAsync(set => set.SetProperty(stage => stage.IsWonStage, false)));
        (await TitlesAsync("Qualifié")).Should().BeEquivalentTo("Bob's project", "Old sale"); // No stage is for sales any more

        async Task<IEnumerable<string>> TitlesAsync(string stage) =>
            (await GetAsync($"/api/leads?pageSize=100&stageIds={Stages[stage]}"))["data"]!.AsArray().Select(lead => lead!["title"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("name", "asc", "Ada,Bob,Cleo,Dan,Eve,Finn,First")]
    [InlineData("name", "desc", "First,Finn,Eve,Dan,Cleo,Bob,Ada")]
    [InlineData("createdAt", "desc", "First,Ada,Bob,Cleo")]
    [InlineData("createdAt", "asc", "Eve")]
    [InlineData("stage", "asc", "Dan")]
    [InlineData("owner", "asc", "")]
    [InlineData("company", "asc", "Ada")]
    [InlineData("email", "asc", "First")]
    [InlineData("lastActivity", "desc", "")]
    public async Task TheSearch_IsSorted(string sortBy, string sortDirection, string first)
    {
        var found = await SendAsync(First.Member, HttpMethod.Post, "/api/leads/search", new { sortBy, sortDirection });

        var names = found!["leads"]!.AsArray().Select(lead => lead!["firstName"]!.GetValue<string>()).ToList();
        names.Should().HaveCount(7);
        if (sortBy == "stage") names[..2].Should().BeEquivalentTo("Dan", "Eve");
        else names.Take(Split(first).Length).Should().Equal(Split(first));
    }

    [Fact]
    public async Task TheSearch_IsCutInPages()
    {
        var second = await SendAsync(First.Member, HttpMethod.Post, "/api/leads/search", new { sortBy = "name", sortDirection = "asc", page = 2, pageSize = 3 });

        second!["leads"]!.AsArray().Select(lead => lead!["firstName"]!.GetValue<string>()).Should().Equal("Dan", "Eve", "Finn");
        second["totalCount"]!.GetValue<int>().Should().Be(7);
        second["totalPages"]!.GetValue<int>().Should().Be(3);
    }

    [Fact]
    public async Task TheOptions_CountTheLeadsOfEachChoice()
    {
        var options = await SendAsync(First.Member, HttpMethod.Post, "/api/leads/filter-options", new { });

        Counts("stages").Should().BeEquivalentTo("First stage:1", "Nouveau:1", "Qualifié:1", "Proposition:1", "Fermé - Gagné:2", "Fermé - Perdu:1");
        Counts("owners").Should().BeEquivalentTo($"{First.Admin.BusinessUser.FullName}:2", $"{First.Member.BusinessUser.FullName}:4");
        Counts("statuses").Should().BeEquivalentTo("Open:2", "Qualified:1", "InProgress:1", "Won:2", "Lost:1");
        Counts("sources").Should().BeEquivalentTo("Website:3", "LinkedIn:2", "First source:1");

        IEnumerable<string> Counts(string field) => options![field]!.AsArray().Select(option => $"{option!["label"]}:{option["count"]}");
    }

    [Theory]
    [InlineData("companies", "PACK", "Packets:2")]
    [InlineData("sources", "e", "Website:3;LinkedIn:2;First source:1")]
    [InlineData("companies", "nobody", "")]
    public async Task Autocomplete_ProposesTheValuesOfTheLeads(string type, string query, string expected)
    {
        var answer = await SendAsync(First.Member, HttpMethod.Post, "/api/leads/autocomplete", new { type, query });

        answer!["suggestions"]!.AsArray().Select(suggestion => $"{suggestion!["label"]}:{suggestion["count"]}")
            .Should().BeEquivalentTo(expected.Split(';', StringSplitOptions.RemoveEmptyEntries));
    }

    [Fact]
    public async Task Autocomplete_ProposesTheUsersWithTheirLeads()
    {
        var answer = await SendAsync(First.Member, HttpMethod.Post, "/api/leads/autocomplete", new { type = "owners", query = First.Admin.BusinessUser.Email.ToUpperInvariant() });

        var owner = answer!["suggestions"]!.AsArray().Should().ContainSingle().Which!;
        owner["value"]!.GetValue<string>().Should().Be(First.Admin.BusinessUser.Id.ToString());
        owner["count"]!.GetValue<int>().Should().Be(2);
    }

    [Theory]
    [MemberData(nameof(Filters))]
    public async Task ASavedFilter_StillReturnsItsLeads(string filter, string expected)
    {
        var saved = await SendAsync(First.Member, HttpMethod.Post, "/api/leads/filters", new { name = "Mine", searchCriteria = Criteria(filter) });

        var read = (await GetAsync("/api/leads/filters")).AsArray().Single(item => item!["id"]!.ToString() == saved!["id"]!.ToString())!;

        read["name"]!.GetValue<string>().Should().Be("Mine");
        var found = await SendAsync(First.Member, HttpMethod.Post, "/api/leads/search", read["searchCriteria"]);
        Names(found!["leads"]!).Should().Equal(Split(expected));
    }

    [Fact]
    public async Task ASavedFilter_IsChanged_Used_AndDeleted_ByItsOwner()
    {
        var id = (await SendAsync(First.Member, HttpMethod.Post, "/api/leads/filters", new { name = "Mine", searchCriteria = Criteria("statuses=Won") }))!["id"]!.GetValue<Guid>();
        (await FiltersAsync(First.Member)).Should().Contain("Mine:False:0");
        (await FiltersAsync(First.Admin)).Should().NotContain(name => name.StartsWith("Mine"));

        await SendAsync(First.Member, HttpMethod.Put, $"/api/leads/filters/{id}", new { name = "Mine, for all", isShared = true, searchCriteria = Criteria("statuses=Lost") });
        await SendAsync(First.Member, HttpMethod.Post, $"/api/leads/filters/{id}/use");

        (await FiltersAsync(First.Admin)).Should().Contain("Mine, for all:True:1");
        using (var admin = Fixture.CreateClient(First.Admin)) // Shared to use, not to change
        {
            (await admin.DeleteAsync($"/api/leads/filters/{id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await admin.PutAsJsonAsync($"/api/leads/filters/{id}", new { name = "Taken", searchCriteria = new { } })).StatusCode.Should().Be(HttpStatusCode.NotFound);
        }

        await SendAsync(First.Member, HttpMethod.Delete, $"/api/leads/filters/{id}");
        (await FiltersAsync(First.Member)).Should().NotContain(name => name.StartsWith("Mine"));
    }

    private async Task<IEnumerable<string>> FiltersAsync(SeededUser user) =>
        (await SendAsync(user, HttpMethod.Get, "/api/leads/filters"))!.AsArray().Select(filter => $"{filter!["name"]}:{filter["isShared"]!.GetValue<bool>()}:{filter["usageCount"]}");

    private Dictionary<string, object> Criteria(string filter) => filter.Split(';', StringSplitOptions.RemoveEmptyEntries).Select(part => part.Split('=')).ToDictionary(
        part => part[0] switch { "stages" => "stageIds", "owners" => "ownerIds", "from" => "createdFrom", "to" => "createdTo", "search" => "searchQuery", _ => part[0] },
        part => part[0] switch
        {
            "stages" => part[1].Split(',').Select(name => (object)Stages[name]).ToArray(),
            "owners" => part[1].Split(',').Select(name => (object)(name == "admin" ? First.Admin : First.Member).BusinessUser.Id).ToArray(),
            "statuses" or "companies" => part[1].Split(',').Cast<object>().ToArray(),
            // Without a time zone, as a date typed in the page
            "from" or "to" => DateTime.UtcNow.AddDays(double.Parse(part[1], System.Globalization.CultureInfo.InvariantCulture)).ToString("yyyy-MM-ddTHH:mm:ss"),
            "search" => part[1],
            _ => (object)decimal.Parse(part[1], System.Globalization.CultureInfo.InvariantCulture)
        });

    private static string[] Split(string names) => names.Split(',', StringSplitOptions.RemoveEmptyEntries);

    private IEnumerable<string> Names(JsonNode leads) => NamesOf(leads.AsArray().Select(lead => lead!["id"]!.GetValue<Guid>()));
}
