using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Diagnostics;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Service de monitoring implémenté
/// </summary>
public class MonitoringService : IMonitoringService
{
    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly ILogger<MonitoringService> _logger;
    private static readonly List<ErrorLog> _recentErrors = new();
    private static readonly List<PerformanceMetric> _performanceMetrics = new();
    private static readonly object _lock = new();

    public MonitoringService(LeadTrackerDbContext context, ITenantContext tenantContext, ILogger<MonitoringService> logger)
    {
        _context = context;
        _tenantContext = tenantContext;
        _logger = logger;
    }

    public async Task<ApplicationMetrics> GetApplicationMetricsAsync()
    {
        try
        {
            var totalLeads = await _context.Leads.CountAsync();
            var totalUsers = await _context.BusinessUsers.CountAsync(u => u.IdentityUserId != null);
            var tenantId = _context.BusinessUsers.Select(u => (Guid?)u.OrganizationId).FirstOrDefault();
            var totalOrganizations = tenantId == null
                ? 0
                : await _context.Organizations.CountAsync(o => o.Id == tenantId);

            lock (_lock)
            {
                var requests = MetricsForCurrentTenant().ToList();
                var totalRequests = requests.Count;
                var successfulRequests = requests.Count(m => m.StatusCode is >= 200 and < 300);
                var failedRequests = requests.Count(m => m.StatusCode >= 400);
                var averageResponseTime = requests.Count > 0 ? requests.Average(m => m.ResponseTime) : 0;

                return new ApplicationMetrics
                {
                    Timestamp = DateTime.UtcNow,
                    TotalRequests = totalRequests,
                    SuccessfulRequests = successfulRequests,
                    FailedRequests = failedRequests,
                    AverageResponseTime = averageResponseTime,
                    ActiveUsers = totalUsers, // Simplified - in real app, track active sessions
                    TotalLeads = totalLeads,
                    TotalUsers = totalUsers,
                    TotalOrganizations = totalOrganizations
                };
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting application metrics");
            return new ApplicationMetrics { Timestamp = DateTime.UtcNow };
        }
    }

    public async Task<LogStatistics> GetLogStatisticsAsync()
    {
        try
        {
            // In a real implementation, you would parse log files or query a log database
            // For now, we'll return mock data based on recent errors
            lock (_lock)
            {
                var errors = ErrorsForCurrentTenant().ToList();
                var totalLogs = errors.Count;
                var errorLogs = errors.Count(e => e.Level == "Error");
                var warningLogs = errors.Count(e => e.Level == "Warning");
                var infoLogs = totalLogs - errorLogs - warningLogs;

                var logsByOrg = errors
                    .Where(e => !string.IsNullOrEmpty(e.OrganizationId))
                    .GroupBy(e => e.OrganizationId!)
                    .ToDictionary(g => g.Key, g => (long)g.Count());

                var logsByUser = errors
                    .Where(e => !string.IsNullOrEmpty(e.UserId))
                    .GroupBy(e => e.UserId!)
                    .ToDictionary(g => g.Key, g => (long)g.Count());

                return new LogStatistics
                {
                    Timestamp = DateTime.UtcNow,
                    TotalLogs = totalLogs,
                    InfoLogs = infoLogs,
                    WarningLogs = warningLogs,
                    ErrorLogs = errorLogs,
                    DebugLogs = 0, // Not tracked in our simple implementation
                    LogsByOrganization = logsByOrg,
                    LogsByUser = logsByUser
                };
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting log statistics");
            return new LogStatistics { Timestamp = DateTime.UtcNow };
        }
    }

    public async Task<List<ErrorLog>> GetRecentErrorsAsync(int count = 10)
    {
        await Task.CompletedTask; // Placeholder for async pattern
        
        lock (_lock)
        {
            return ErrorsForCurrentTenant()
                .OrderByDescending(e => e.Timestamp)
                .Take(count)
                .ToList();
        }
    }

    public async Task<List<PerformanceMetric>> GetPerformanceMetricsAsync()
    {
        await Task.CompletedTask; // Placeholder for async pattern
        
        lock (_lock)
        {
            return MetricsForCurrentTenant()
                .OrderByDescending(m => m.Timestamp)
                .Take(50) // Last 50 requests
                .ToList();
        }
    }

    // Both lists hold every organization's entries. Read them only through these, inside the lock.
    private IEnumerable<ErrorLog> ErrorsForCurrentTenant()
    {
        var organizationId = _tenantContext.OrganizationId?.ToString();
        return _recentErrors.Where(e => organizationId != null && e.OrganizationId == organizationId);
    }

    private IEnumerable<PerformanceMetric> MetricsForCurrentTenant()
    {
        var organizationId = _tenantContext.OrganizationId?.ToString();
        return _performanceMetrics.Where(m => organizationId != null && m.OrganizationId == organizationId);
    }

    /// <summary>
    /// Enregistre une métrique de performance (appelé par le middleware)
    /// </summary>
    public static void RecordPerformanceMetric(string endpoint, string method, long responseTime, int statusCode, string? organizationId = null, string? userId = null)
    {
        lock (_lock)
        {
            // Add performance metric
            _performanceMetrics.Add(new PerformanceMetric
            {
                Timestamp = DateTime.UtcNow,
                Endpoint = endpoint,
                Method = method,
                ResponseTime = responseTime,
                StatusCode = statusCode,
                OrganizationId = organizationId,
                UserId = userId
            });

            // Keep only last 1000 metrics
            if (_performanceMetrics.Count > 1000)
            {
                _performanceMetrics.RemoveRange(0, _performanceMetrics.Count - 1000);
            }
        }
    }

    /// <summary>
    /// Enregistre une erreur (appelé par le middleware)
    /// </summary>
    public static void RecordError(string level, string message, string? exception = null, string? organizationId = null, string? userId = null, string? requestPath = null, string? correlationId = null)
    {
        lock (_lock)
        {
            _recentErrors.Add(new ErrorLog
            {
                Timestamp = DateTime.UtcNow,
                Level = level,
                Message = message,
                Exception = exception ?? string.Empty,
                OrganizationId = organizationId,
                UserId = userId,
                RequestPath = requestPath,
                CorrelationId = correlationId
            });

            // Keep only last 100 errors
            if (_recentErrors.Count > 100)
            {
                _recentErrors.RemoveRange(0, _recentErrors.Count - 100);
            }
        }
    }
}
