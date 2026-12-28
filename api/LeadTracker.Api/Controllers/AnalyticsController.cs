using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Services;

namespace LeadTracker.Api.Controllers;

/// <summary>
/// The reports, whole or one part at a time
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AnalyticsController : ControllerBase
{
    private readonly IAnalyticsService _analyticsService;
    private readonly ILogger<AnalyticsController> _logger;

    public AnalyticsController(IAnalyticsService analyticsService, ILogger<AnalyticsController> logger)
    {
        _analyticsService = analyticsService;
        _logger = logger;
    }

    /// <summary>The complete report</summary>
    [HttpGet]
    [ProducesResponseType(typeof(AnalyticsResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public Task<IActionResult> GetAnalytics([FromQuery] AnalyticsQueryDto query) => ReportAsync(query, report => report);

    /// <summary>The stages, and how many leads got to each</summary>
    [HttpGet("funnel")]
    [ProducesResponseType(typeof(List<ConversionFunnelDataDto>), StatusCodes.Status200OK)]
    public Task<IActionResult> GetConversionFunnel([FromQuery] AnalyticsQueryDto query) => ReportAsync(query, report => report.ConversionFunnel);

    /// <summary>The figures of each lead source</summary>
    [HttpGet("sources")]
    [ProducesResponseType(typeof(List<SourceAnalysisDataDto>), StatusCodes.Status200OK)]
    public Task<IActionResult> GetSourceAnalysis([FromQuery] AnalyticsQueryDto query) => ReportAsync(query, report => report.SourceAnalysis);

    /// <summary>The figures of each user</summary>
    [HttpGet("users")]
    [ProducesResponseType(typeof(List<UserPerformanceDataDto>), StatusCodes.Status200OK)]
    public Task<IActionResult> GetUserPerformance([FromQuery] AnalyticsQueryDto query) => ReportAsync(query, report => report.UserPerformance);

    /// <summary>The figures of each day, week or month</summary>
    [HttpGet("trends")]
    [ProducesResponseType(typeof(List<TemporalTrendDataDto>), StatusCodes.Status200OK)]
    public Task<IActionResult> GetTemporalTrends([FromQuery] AnalyticsQueryDto query) => ReportAsync(query, report => report.TemporalTrends);

    /// <summary>The totals</summary>
    [HttpGet("metrics")]
    [ProducesResponseType(typeof(GlobalMetricsDto), StatusCodes.Status200OK)]
    public Task<IActionResult> GetGlobalMetrics([FromQuery] AnalyticsQueryDto query) => ReportAsync(query, report => report.GlobalMetrics);

    private async Task<IActionResult> ReportAsync(AnalyticsQueryDto query, Func<AnalyticsResponseDto, object> part)
    {
        try
        {
            return Ok(part(await _analyticsService.GetAnalyticsAsync(query)));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving analytics");
            return StatusCode(500, new { message = "An error occurred while retrieving analytics" });
        }
    }
}
