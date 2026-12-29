using FluentAssertions;
using LeadTracker.Core.Entities;
using LeadTracker.Infrastructure.Services;
using Xunit;

namespace LeadTracker.UnitTests.Services;

public class DemoLeadsTests
{
    private static readonly DateTime Now = new(2027, 1, 6, 2, 0, 0, DateTimeKind.Utc); // Still January 5 in Montréal
    private static readonly TimeZoneInfo Montreal = TimeZoneInfo.FindSystemTimeZoneById("America/Toronto");
    private static readonly Guid UserId = Guid.NewGuid();

    private static List<Stage> Stages(bool withClosed = true)
    {
        var stages = new[] { "Nouveau", "Qualifié", "Proposition", "Négociation" }.Select(name => new Stage { Id = Guid.NewGuid(), Name = name }).ToList();
        if (withClosed)
        {
            stages.Add(new Stage { Id = Guid.NewGuid(), Name = "Gagné", IsWonStage = true });
            stages.Add(new Stage { Id = Guid.NewGuid(), Name = "Perdu", IsLostStage = true });
        }
        return stages;
    }

    private static List<Lead> Create(int count = 20, List<Stage>? stages = null, Guid? userId = null, string? trade = null) =>
        DemoLeads.Create(Guid.NewGuid(), count, stages ?? Stages(), userId, trade, Montreal, Now);

    [Fact]
    public void TheDayHasSomethingLateSomethingTodayAndSomethingLater()
    {
        var days = Create(userId: UserId).SelectMany(lead => lead.Tasks)
            .Select(task => (TimeZoneInfo.ConvertTimeFromUtc(task.DueDate, Montreal).Date - new DateTime(2027, 1, 5)).Days).ToList();

        days.Count(day => day < 0).Should().Be(2);
        days.Count(day => day == 0).Should().Be(3);
        days.Count(day => day is > 0 and < 7).Should().Be(days.Count - 5).And.BeGreaterThan(3);
    }

    [Fact]
    public void AStageAndAStatusAlwaysAgree()
    {
        var stages = Stages();
        foreach (var lead in Create(60, stages))
        {
            var stage = stages.Single(s => s.Id == lead.StageId);
            lead.Status.Should().Be(stage.Name switch { "Gagné" => "Won", "Perdu" => "Lost", "Nouveau" => "Open", "Qualifié" => "Qualified", _ => "InProgress" });
            lead.CreatedAt.Should().BeBefore(Now);
            if (lead.IsClosed) lead.ClosedAt.Should().BeAfter(lead.CreatedAt).And.BeBefore(Now);
        }
    }

    [Fact]
    public void NobodyRealCanBeReached_AndNobodyIsThereTwice()
    {
        var leads = Create(100);
        leads.Should().OnlyContain(lead => lead.PhoneNumber!.Substring(5, 5) == "55501" && lead.PhoneNumber.Length == 12);
        leads.Select(lead => lead.PhoneNumber).Should().OnlyHaveUniqueItems();
        leads.Select(lead => lead.Email).Should().OnlyHaveUniqueItems().And.OnlyContain(email => email!.EndsWith("@example.com") && email.All(char.IsAscii));
        leads.Select(lead => lead.FullName).Should().OnlyHaveUniqueItems();
    }

    [Fact]
    public void APainterGetsPaintingJobs()
    {
        Create(trade: "painting").Should().Contain(lead => lead.Title == "Armoires de cuisine");
        Create().Should().Contain(lead => lead.Title == "Entrée en pavé uni");
    }

    [Fact]
    public void WithoutAUser_NothingIsPlanned() => Create().Should().OnlyContain(lead => lead.AssignedUserId == null && lead.Tasks.Count == 0);

    [Fact]
    public void WithoutWonAndLostStages_NoLeadIsClosed() => Create(stages: Stages(withClosed: false)).Should().OnlyContain(lead => !lead.IsClosed);
}
