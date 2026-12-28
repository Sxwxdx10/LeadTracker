using System.Globalization;
using Microsoft.EntityFrameworkCore;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// The reports. Leads count on the day they were created, sales and revenue on the day of the sale.
/// </summary>
public class AnalyticsService : IAnalyticsService
{
    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly TimeProvider _clock;

    public AnalyticsService(LeadTrackerDbContext context, ITenantContext tenantContext, TimeProvider clock)
    {
        _context = context;
        _tenantContext = tenantContext;
        _clock = clock;
    }

    /// <summary>What the reports need of a lead. The days are those of the organization.</summary>
    private sealed record ReportLead(Guid StageId, bool IsWon, string Source, Guid? UserId, decimal Value, DateOnly CreatedOn, DateOnly? SoldOn, double DaysToSale);

    public async Task<AnalyticsResponseDto> GetAnalyticsAsync(AnalyticsQueryDto query)
    {
        var zone = DateTimeExtensions.FindTimeZone(await _context.Organizations
            .Where(organization => organization.Id == _tenantContext.OrganizationId)
            .Select(organization => organization.TimeZone)
            .FirstOrDefaultAsync()) ?? TimeZoneInfo.Utc;
        var (first, last) = GetDays(query, zone);
        var start = zone.ToUtc(first.ToDateTime(TimeOnly.MinValue));
        var end = zone.ToUtc(last.AddDays(1).ToDateTime(TimeOnly.MinValue));

        var rows = await _context.GetLeadsForCurrentTenant()
            .Where(l => query.UserId == null || l.AssignedUserId == query.UserId)
            .Where(l => (l.CreatedAt >= start && l.CreatedAt < end) || (l.Status == "Won" && l.ClosedAt >= start && l.ClosedAt < end))
            .Select(l => new { l.StageId, l.Status, l.Source, l.AssignedUserId, l.EstimatedValue, l.CreatedAt, l.ClosedAt })
            .ToListAsync();
        var leads = rows.Select(l =>
        {
            var soldAt = l.Status == "Won" ? l.ClosedAt : null;
            return new ReportLead(l.StageId, l.Status == "Won", l.Source?.Trim() ?? string.Empty, l.AssignedUserId, l.EstimatedValue ?? 0,
                DayOf(l.CreatedAt), soldAt.HasValue ? DayOf(soldAt.Value) : null, soldAt.HasValue ? Math.Max(0, (soldAt.Value - l.CreatedAt).TotalDays) : 0);
        }).ToList();
        var created = leads.Where(l => l.CreatedOn >= first && l.CreatedOn <= last).ToList();
        var sold = leads.Where(l => l.SoldOn >= first && l.SoldOn <= last).ToList();

        var stages = await _context.GetStagesForCurrentTenant().OrderBy(stage => stage.Order).ToListAsync();
        var users = await _context.BusinessUsers
            .Where(user => user.OrganizationId == _tenantContext.OrganizationId)
            .OrderBy(user => user.FirstName).ThenBy(user => user.LastName)
            .Select(user => new { user.Id, Name = (user.FirstName + " " + user.LastName).Trim(), Listed = user.IsActive || user.AssignedLeads.Any() })
            .ToListAsync();

        return new AnalyticsResponseDto
        {
            StartDate = ToText(first),
            EndDate = ToText(last),
            Users = users.Where(user => user.Listed).Select(user => new AnalyticsUserDto { Id = user.Id.ToString(), Name = user.Name }).ToList(),
            GlobalMetrics = new GlobalMetricsDto
            {
                TotalLeads = created.Count,
                TotalConversions = sold.Count,
                TotalRevenue = sold.Sum(l => l.Value),
                AvgConversionRate = WonRate(created)
            },
            ConversionFunnel = GetFunnel(created, stages),
            SourceAnalysis = GetSources(created, sold),
            UserPerformance = GetUsers(created, sold, users.ToDictionary(user => user.Id, user => user.Name)),
            TemporalTrends = GetTrends(created, sold, first, last)
        };

        DateOnly DayOf(DateTime moment) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(moment.AsUtc(), zone));
    }

    private static List<ConversionFunnelDataDto> GetFunnel(List<ReportLead> created, List<Stage> stages)
    {
        if (created.Count == 0)
        {
            return new List<ConversionFunnelDataDto>();
        }

        var countOf = created.GroupBy(l => l.StageId).ToDictionary(group => group.Key, group => group.Count());
        // The sale ends the path, wherever its column is on the board
        var path = stages.Where(stage => KindOf(stage) == "open").Concat(stages.Where(stage => KindOf(stage) == "won")).Select(stage => stage.Id).ToList();

        return stages.Where(stage => stage.IsActive || countOf.ContainsKey(stage.Id)).Select(stage =>
        {
            var step = path.IndexOf(stage.Id);
            var value = countOf.GetValueOrDefault(stage.Id);
            return new ConversionFunnelDataDto
            {
                Stage = stage.Name,
                StageId = stage.Id.ToString(),
                Kind = KindOf(stage),
                Value = value,
                Percentage = Percentage(value, created.Count),
                // Every lead went in; a won one got to the end, even if its stage was deleted since
                Reached = step < 0 ? null : step == 0 ? created.Count : created.Count(l => l.IsWon || path.IndexOf(l.StageId) >= step),
                Color = stage.Color,
                Order = stage.Order
            };
        }).ToList();
    }

    private static string KindOf(Stage stage) =>
        stage.IsWonStage || stage.Name is "Fermé - Gagné" or "Won" ? "won"
        : stage.IsLostStage || stage.Name is "Fermé - Perdu" or "Lost" ? "lost"
        : stage.Name == Stage.UnassignedName ? "unassigned"
        : "open";

    private static List<SourceAnalysisDataDto> GetSources(List<ReportLead> created, List<ReportLead> sold)
    {
        var createdBy = created.ToLookup(l => l.Source, StringComparer.OrdinalIgnoreCase);
        var soldBy = sold.ToLookup(l => l.Source, StringComparer.OrdinalIgnoreCase);

        return createdBy.Select(group => group.Key).Union(soldBy.Select(group => group.Key), StringComparer.OrdinalIgnoreCase)
            .Select(source => Fill(new SourceAnalysisDataDto { Source = source }, createdBy[source], soldBy[source]))
            .OrderByDescending(row => row.Revenue).ThenByDescending(row => row.Leads).ThenBy(row => row.Source, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static List<UserPerformanceDataDto> GetUsers(List<ReportLead> created, List<ReportLead> sold, Dictionary<Guid, string> names)
    {
        var createdBy = created.ToLookup(l => l.UserId);
        var soldBy = sold.ToLookup(l => l.UserId);

        return createdBy.Select(group => group.Key).Union(soldBy.Select(group => group.Key))
            .Select(user => Fill(new UserPerformanceDataDto
            {
                UserId = user?.ToString() ?? string.Empty,
                UserName = user.HasValue ? names.GetValueOrDefault(user.Value, string.Empty) : string.Empty,
                AvgDealSize = AverageSale(soldBy[user]),
                AvgSalesCycle = soldBy[user].Any() ? Math.Round(soldBy[user].Average(l => l.DaysToSale), 1) : 0
            }, createdBy[user], soldBy[user]))
            .OrderByDescending(row => row.Revenue).ThenByDescending(row => row.Leads).ThenBy(row => row.UserName)
            .ToList();
    }

    /// <summary>Every day, week or month of the period, also the ones when nothing happened.</summary>
    private static List<TemporalTrendDataDto> GetTrends(List<ReportLead> created, List<ReportLead> sold, DateOnly first, DateOnly last)
    {
        if (created.Count == 0 && sold.Count == 0)
        {
            return new List<TemporalTrendDataDto>();
        }

        var days = last.DayNumber - first.DayNumber + 1;
        var unit = days <= 31 ? "day" : days <= 183 ? "week" : "month";
        var createdIn = created.ToLookup(l => StartOf(l.CreatedOn));
        var soldIn = sold.ToLookup(l => StartOf(l.SoldOn!.Value));

        var trends = new List<TemporalTrendDataDto>();
        for (var start = StartOf(first); start <= last; start = unit == "day" ? start.AddDays(1) : unit == "week" ? start.AddDays(7) : start.AddMonths(1))
        {
            trends.Add(Fill(new TemporalTrendDataDto
            {
                Period = ToText(start < first ? first : start),
                Unit = unit,
                AvgDealSize = AverageSale(soldIn[start])
            }, createdIn[start], soldIn[start]));
        }

        return trends;

        DateOnly StartOf(DateOnly day) => unit switch
        {
            "day" => day,
            "week" => day.AddDays(-(((int)day.DayOfWeek + 6) % 7)), // Monday
            _ => new DateOnly(day.Year, day.Month, 1)
        };
    }

    private static T Fill<T>(T row, IEnumerable<ReportLead> created, IEnumerable<ReportLead> sold) where T : SalesFiguresDto
    {
        row.Leads = created.Count();
        row.Conversions = sold.Count();
        row.Revenue = sold.Sum(l => l.Value);
        row.ConversionRate = WonRate(created);
        return row;
    }

    private static double WonRate(IEnumerable<ReportLead> created) => Percentage(created.Count(l => l.IsWon), created.Count());

    private static double Percentage(int part, int total) => total == 0 ? 0 : Math.Round(part * 100.0 / total, 1);

    private static decimal AverageSale(IEnumerable<ReportLead> sold) => sold.Any() ? sold.Average(l => l.Value) : 0;

    private static string ToText(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private (DateOnly First, DateOnly Last) GetDays(AnalyticsQueryDto query, TimeZoneInfo zone)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(_clock.GetUtcNow(), zone).DateTime);
        var last = query.EndDate.HasValue ? DateOnly.FromDateTime(query.EndDate.Value) : today;
        var first = query.Period switch
        {
            "custom" => DateOnly.FromDateTime(query.StartDate!.Value),
            "7d" => last.AddDays(-6),
            "90d" => last.AddDays(-89),
            "1y" => last.AddYears(-1).AddDays(1),
            _ => last.AddDays(-29)
        };

        return (first > last ? last : first, last);
    }
}
