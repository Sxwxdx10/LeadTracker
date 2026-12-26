using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using LeadTracker.Api.Attributes;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;

namespace LeadTracker.Api.Controllers;

/// <summary>
/// Controller for managing pipeline stages
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class StagesController : ControllerBase
{
    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly ILogger<StagesController> _logger;

    public StagesController(LeadTrackerDbContext context, ITenantContext tenantContext, ILogger<StagesController> logger)
    {
        _context = context;
        _tenantContext = tenantContext;
        _logger = logger;
    }

    /// <summary>
    /// Get all stages for the current organization
    /// </summary>
    /// <returns>List of stages</returns>
    [HttpGet]
    [ProducesResponseType(typeof(List<Stage>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetStages()
    {
        try
        {
            var stages = await _context.GetStagesForCurrentTenant()
                .Include(s => s.Organization)
                .OrderBy(s => s.Order)
                .ToListAsync();

            return Ok(stages);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving stages");
            return StatusCode(500, new { message = "An error occurred while retrieving stages" });
        }
    }

    /// <summary>
    /// Get a specific stage by ID
    /// </summary>
    /// <param name="id">Stage ID</param>
    /// <returns>Stage details</returns>
    [HttpGet("{id}")]
    [ProducesResponseType(typeof(Stage), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetStage(Guid id)
    {
        try
        {
            var stage = await _context.GetStagesForCurrentTenant()
                .Include(s => s.Organization)
                .FirstOrDefaultAsync(s => s.Id == id);

            if (stage == null)
            {
                return NotFound();
            }

            return Ok(stage);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving stage {StageId}", id);
            return StatusCode(500, new { message = "An error occurred while retrieving the stage" });
        }
    }

    [HttpPost]
    [RequireAdmin]
    public async Task<IActionResult> CreateStage([FromBody] StageWriteRequest request)
    {
        if (_tenantContext.OrganizationId is not { } organizationId)
        {
            return BadRequest(new { message = "Organization not found" });
        }

        var nextOrder = (await _context.GetStagesForCurrentTenant().MaxAsync(s => (int?)s.Order) ?? 0) + 1;
        var stage = new Stage
        {
            Id = Guid.NewGuid(),
            OrganizationId = organizationId,
            Name = request.Name,
            Description = request.Description,
            Color = string.IsNullOrWhiteSpace(request.Color) ? "#3B82F6" : request.Color,
            Order = nextOrder,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        _context.Stages.Add(stage);
        await _context.SaveChangesAsync();
        return Ok(stage);
    }

    [HttpPut("{id}")]
    [RequireAdmin]
    public async Task<IActionResult> UpdateStage(Guid id, [FromBody] StageWriteRequest request)
    {
        var stage = await _context.GetStagesForCurrentTenant().FirstOrDefaultAsync(s => s.Id == id);
        if (stage == null)
        {
            return NotFound();
        }

        stage.Name = request.Name;
        stage.Description = request.Description;
        if (!string.IsNullOrWhiteSpace(request.Color))
        {
            stage.Color = request.Color;
        }
        stage.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        return Ok(stage);
    }
}

public class StageWriteRequest
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Color { get; set; }
}
