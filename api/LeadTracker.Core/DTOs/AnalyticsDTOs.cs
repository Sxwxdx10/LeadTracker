using System.ComponentModel.DataAnnotations;

namespace LeadTracker.Core.DTOs;

/// <summary>
/// What a report covers. The days are those of the organization's time zone, and both ends are included.
/// </summary>
public class AnalyticsQueryDto : IValidatableObject
{
    /// <summary>7d, 30d, 90d, 1y or custom. All but custom end today, or on EndDate.</summary>
    [RegularExpression("7d|30d|90d|1y|custom", ErrorMessage = "The period must be 7d, 30d, 90d, 1y or custom")]
    public string Period { get; set; } = "30d";

    /// <summary>First day of a custom period</summary>
    public DateTime? StartDate { get; set; }

    /// <summary>Last day. Today when it is left out.</summary>
    public DateTime? EndDate { get; set; }

    /// <summary>Only the leads assigned to this user. Everyone's when it is left out.</summary>
    public Guid? UserId { get; set; }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Period == "custom" && StartDate == null)
        {
            yield return new ValidationResult("A custom period needs a start date", new[] { nameof(StartDate) });
        }

        if (Period == "custom" && StartDate > (EndDate ?? DateTime.MaxValue))
        {
            yield return new ValidationResult("The start date must not be after the end date", new[] { nameof(StartDate) });
        }

        if (StartDate is { Year: < 2000 or > 2100 } || EndDate is { Year: < 2000 or > 2100 })
        {
            yield return new ValidationResult("The dates must be between 2000 and 2100", new[] { nameof(StartDate), nameof(EndDate) });
        }
    }
}

/// <summary>
/// A stage, for the leads created in the period.
/// </summary>
public class ConversionFunnelDataDto
{
    public string Stage { get; set; } = string.Empty;
    public string StageId { get; set; } = string.Empty;

    /// <summary>open, won, lost, or unassigned for the leads whose stage was deleted</summary>
    public string Kind { get; set; } = "open";

    /// <summary>Leads that are in this stage now</summary>
    public int Value { get; set; }

    /// <summary>Value as a percentage of the leads of the period</summary>
    public double Percentage { get; set; }

    /// <summary>
    /// Leads that got to this stage or further. Null for lost and unassigned, which are not steps. A lost lead is only
    /// counted in the first step, because the stage it was lost from is not kept.
    /// </summary>
    public int? Reached { get; set; }
    public string Color { get; set; } = "#3B82F6";
    public int Order { get; set; }
}

/// <summary>
/// The same figures for the whole period, a source, a user or a moment. Leads count on the day they were created,
/// conversions and revenue on the day of the sale.
/// </summary>
public abstract class SalesFiguresDto
{
    public int Leads { get; set; }
    public int Conversions { get; set; }
    public decimal Revenue { get; set; }

    /// <summary>Percentage of these leads that are won by now. It is not Conversions / Leads: a sale can come from an older lead.</summary>
    public double ConversionRate { get; set; }
}

public class SourceAnalysisDataDto : SalesFiguresDto
{
    /// <summary>Empty for the leads without a source</summary>
    public string Source { get; set; } = string.Empty;
}

public class UserPerformanceDataDto : SalesFiguresDto
{
    /// <summary>Empty for the leads assigned to nobody</summary>
    public string UserId { get; set; } = string.Empty;
    public string UserName { get; set; } = string.Empty;
    public decimal AvgDealSize { get; set; }

    /// <summary>Average days from the creation of a lead to its sale</summary>
    public double AvgSalesCycle { get; set; }
}

public class TemporalTrendDataDto : SalesFiguresDto
{
    /// <summary>First day, as yyyy-MM-dd</summary>
    public string Period { get; set; } = string.Empty;

    /// <summary>How long it lasts: day, week or month</summary>
    public string Unit { get; set; } = "day";
    public decimal AvgDealSize { get; set; }
}

public class GlobalMetricsDto
{
    public int TotalLeads { get; set; }
    public int TotalConversions { get; set; }
    public decimal TotalRevenue { get; set; }
    public double AvgConversionRate { get; set; }
}

public class AnalyticsUserDto
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
}

/// <summary>
/// The complete report
/// </summary>
public class AnalyticsResponseDto
{
    /// <summary>First and last day covered, as yyyy-MM-dd</summary>
    public string StartDate { get; set; } = string.Empty;
    public string EndDate { get; set; } = string.Empty;

    /// <summary>Everyone the report can be limited to, whatever it is limited to now</summary>
    public List<AnalyticsUserDto> Users { get; set; } = new();
    public GlobalMetricsDto GlobalMetrics { get; set; } = new();
    public List<ConversionFunnelDataDto> ConversionFunnel { get; set; } = new();
    public List<SourceAnalysisDataDto> SourceAnalysis { get; set; } = new();
    public List<UserPerformanceDataDto> UserPerformance { get; set; } = new();
    public List<TemporalTrendDataDto> TemporalTrends { get; set; } = new();
}
