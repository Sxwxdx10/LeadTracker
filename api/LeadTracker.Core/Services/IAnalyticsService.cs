using LeadTracker.Core.DTOs;

namespace LeadTracker.Core.Services;

/// <summary>
/// The reports of the current organization
/// </summary>
public interface IAnalyticsService
{
    Task<AnalyticsResponseDto> GetAnalyticsAsync(AnalyticsQueryDto query);
}
