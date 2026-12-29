using LeadTracker.Api.Attributes;
using LeadTracker.Core.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LeadTracker.Api.Controllers;

/// <summary>
/// Controller for seeding test data
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
[RequireAdmin]
public class SeedController : ControllerBase
{
    private readonly ILeadSeederService _seederService;
    private readonly ILogger<SeedController> _logger;
    private readonly IHostEnvironment _environment;

    public SeedController(ILeadSeederService seederService, ILogger<SeedController> logger, IHostEnvironment environment)
    {
        _seederService = seederService;
        _logger = logger;
        _environment = environment;
    }

    private IActionResult? RejectIfProduction()
    {
        if (_environment.IsProduction())
        {
            return NotFound();
        }

        return null;
    }

    /// <summary>
    /// Seeds test leads for the current organization
    /// </summary>
    /// <param name="count">Number of leads to create (default: 20)</param>
    /// <param name="trade">"painting" for a house painter, else a landscaper</param>
    /// <returns>Result of the seeding operation</returns>
    [HttpPost("leads")]
    public async Task<IActionResult> SeedLeads([FromQuery] int count = 20, [FromQuery] string? trade = null)
    {
        var blocked = RejectIfProduction();
        if (blocked != null) return blocked;

        try
        {
            // Get organization ID from current user context
            var organizationId = GetCurrentOrganizationId();
            if (!organizationId.HasValue)
            {
                return BadRequest("Unable to determine organization context");
            }

            _logger.LogInformation("Starting to seed {Count} leads for organization {OrganizationId}", count, organizationId.Value);

            var leadsCreated = await _seederService.SeedTestLeadsAsync(organizationId.Value, count, GetCurrentUserId(), trade);

            return Ok(new
            {
                message = $"Successfully seeded {leadsCreated} test leads",
                leadsCreated,
                organizationId = organizationId.Value
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while seeding leads");
            return StatusCode(500, new { message = "An error occurred while seeding leads" });
        }
    }

    /// <summary>
    /// Seeds default stages for the current organization
    /// </summary>
    /// <returns>Result of the seeding operation</returns>
    [HttpPost("stages")]
    public async Task<IActionResult> SeedStages()
    {
        var blocked = RejectIfProduction();
        if (blocked != null) return blocked;

        try
        {
            var organizationId = GetCurrentOrganizationId();
            if (!organizationId.HasValue)
            {
                return BadRequest("Unable to determine organization context");
            }

            _logger.LogInformation("Starting to seed default stages for organization {OrganizationId}", organizationId.Value);

            var stagesCreated = await _seederService.SeedDefaultStagesAsync(organizationId.Value);

            return Ok(new
            {
                message = $"Successfully seeded {stagesCreated} default stages",
                stagesCreated,
                organizationId = organizationId.Value
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while seeding stages");
            return StatusCode(500, new { message = "An error occurred while seeding stages" });
        }
    }

    /// <summary>
    /// Seeds test users for the current organization
    /// </summary>
    /// <returns>Result of the seeding operation</returns>
    [HttpPost("users")]
    public async Task<IActionResult> SeedUsers()
    {
        var blocked = RejectIfProduction();
        if (blocked != null) return blocked;

        try
        {
            var organizationId = GetCurrentOrganizationId();
            if (!organizationId.HasValue)
            {
                return BadRequest("Unable to determine organization context");
            }

            _logger.LogInformation("Starting to seed test users for organization {OrganizationId}", organizationId.Value);

            var usersCreated = await _seederService.SeedTestUsersAsync(organizationId.Value);

            return Ok(new
            {
                message = $"Successfully seeded {usersCreated} test users",
                usersCreated,
                organizationId = organizationId.Value
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while seeding users");
            return StatusCode(500, new { message = "An error occurred while seeding users" });
        }
    }

    /// <summary>
    /// Seeds all test data (stages, users, and leads) for the current organization
    /// </summary>
    /// <param name="leadCount">Number of leads to create (default: 20)</param>
    /// <param name="trade">"painting" for a house painter, else a landscaper</param>
    /// <returns>Result of the seeding operation</returns>
    [HttpPost("all")]
    public async Task<IActionResult> SeedAll([FromQuery] int leadCount = 20, [FromQuery] string? trade = null)
    {
        var blocked = RejectIfProduction();
        if (blocked != null) return blocked;

        try
        {
            var organizationId = GetCurrentOrganizationId();
            if (!organizationId.HasValue)
            {
                return BadRequest("Unable to determine organization context");
            }

            _logger.LogInformation("Starting to seed all test data for organization {OrganizationId}", organizationId.Value);

            // Seed stages first
            var stagesCreated = await _seederService.SeedDefaultStagesAsync(organizationId.Value);
            
            // Seed users
            var usersCreated = await _seederService.SeedTestUsersAsync(organizationId.Value);
            
            // Seed leads
            var leadsCreated = await _seederService.SeedTestLeadsAsync(organizationId.Value, leadCount, GetCurrentUserId(), trade);

            return Ok(new
            {
                message = "Successfully seeded all test data",
                stagesCreated,
                usersCreated,
                leadsCreated,
                organizationId = organizationId.Value
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while seeding all data");
            return StatusCode(500, new { message = "An error occurred while seeding all data" });
        }
    }

    private Guid? GetCurrentUserId() => Guid.TryParse(User.FindFirst("user_id")?.Value, out var userId) ? userId : null;

    /// <summary>
    /// Gets the current organization ID from the user context
    /// </summary>
    /// <returns>Organization ID or null if not found</returns>
    private Guid? GetCurrentOrganizationId()
    {
        // Try to get from claims first
        var organizationIdClaim = User.FindFirst("org_id") ?? User.FindFirst("organization_id");
        if (organizationIdClaim != null && Guid.TryParse(organizationIdClaim.Value, out var orgId))
        {
            return orgId;
        }

        // Fallback: try to get from user ID and look up in database
        var userIdClaim = User.FindFirst("sub") ?? User.FindFirst("user_id");
        if (userIdClaim != null && Guid.TryParse(userIdClaim.Value, out var userId))
        {
            // This would require database access, but for now we'll return null
            // In a real implementation, you'd inject a service to get the user's organization
            _logger.LogWarning("Could not determine organization ID from claims. User ID: {UserId}", userId);
        }

        return null;
    }
}
