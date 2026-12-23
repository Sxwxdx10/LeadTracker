using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Services;
using LeadTracker.Api.Attributes;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.Api.Controllers;

/// <summary>
/// Controller for managing organization settings
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class OrganizationController : ControllerBase
{
    private readonly IOrganizationService _organizationService;
    private readonly ILogger<OrganizationController> _logger;
    private readonly LeadTracker.Infrastructure.LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;

    public OrganizationController(
        IOrganizationService organizationService,
        ILogger<OrganizationController> logger,
        LeadTracker.Infrastructure.LeadTrackerDbContext context,
        ITenantContext tenantContext)
    {
        _organizationService = organizationService;
        _logger = logger;
        _context = context;
        _tenantContext = tenantContext;
    }

    /// <summary>
    /// Get current organization
    /// </summary>
    [HttpGet]
    [ProducesResponseType(typeof(OrganizationResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetOrganization()
    {
        try
        {
            var organization = await _organizationService.GetCurrentOrganizationAsync();
            return Ok(organization);
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogWarning(ex, "Organization not found or context unavailable");
            return NotFound(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving organization");
            return StatusCode(500, new { message = "An error occurred while retrieving organization" });
        }
    }

    /// <summary>
    /// Update organization
    /// </summary>
    [HttpPut]
    [RequireAdmin]
    [ProducesResponseType(typeof(OrganizationResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> UpdateOrganization([FromBody] UpdateOrganizationDto updateDto)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var organization = await _organizationService.UpdateOrganizationAsync(updateDto);
            return Ok(organization);
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogWarning(ex, "Organization not found or context unavailable");
            return NotFound(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error updating organization");
            return StatusCode(500, new { message = "An error occurred while updating organization" });
        }
    }

    /// <summary>
    /// Upload organization logo
    /// </summary>
    [HttpPost("logo")]
    [RequireAdmin]
    [ProducesResponseType(typeof(OrganizationLogoResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> UploadLogo(IFormFile logo)
    {
        try
        {
            if (logo == null || logo.Length == 0)
            {
                return BadRequest(new { message = "No file provided" });
            }

            if (logo.Length > 2 * 1024 * 1024) // 2MB max
            {
                return BadRequest(new { message = "File size exceeds 2MB limit" });
            }

            using (var stream = logo.OpenReadStream())
            {
                var result = await _organizationService.UploadLogoAsync(stream, logo.FileName, logo.ContentType);
                return Ok(result);
            }
        }
        catch (ArgumentException ex)
        {
            _logger.LogWarning(ex, "Invalid file provided for logo upload");
            return BadRequest(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogWarning(ex, "Organization not found or context unavailable");
            return NotFound(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error uploading logo");
            return StatusCode(500, new { message = "An error occurred while uploading logo" });
        }
    }

    [HttpGet("logo")]
    public async Task<IActionResult> DownloadLogo()
    {
        var organization = await _organizationService.GetCurrentOrganizationAsync();
        if (string.IsNullOrWhiteSpace(organization?.LogoUrl))
        {
            return NotFound();
        }

        var relative = organization.LogoUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        var fullPath = Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), relative));
        var uploadsRoot = Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "uploads"));
        if (!fullPath.StartsWith(uploadsRoot, StringComparison.Ordinal) || !System.IO.File.Exists(fullPath))
        {
            return NotFound();
        }

        return PhysicalFile(fullPath, "application/octet-stream", Path.GetFileName(fullPath));
    }

    [HttpGet("export")]
    [RequireAdmin]
    public async Task<IActionResult> ExportOrganization()
    {
        var organizationId = _tenantContext.OrganizationId;
        if (organizationId == null) return BadRequest(new { message = "Organization not found" });

        var leads = await _context.Leads
            .Where(l => l.OrganizationId == organizationId)
            .Select(l => new { l.Id, l.Title, l.Email, l.PhoneNumber, l.Company, l.Status, l.StageId })
            .ToListAsync();
        var users = await _context.BusinessUsers
            .Where(u => u.OrganizationId == organizationId)
            .Select(u => new { u.Id, u.Email, u.FirstName, u.LastName, u.IsActive })
            .ToListAsync();
        return Ok(new { organizationId, leads, users });
    }

    [HttpDelete]
    [RequireAdmin]
    public async Task<IActionResult> DeleteOrganization()
    {
        var organizationId = _tenantContext.OrganizationId;
        if (organizationId == null) return BadRequest(new { message = "Organization not found" });

        var organization = await _context.Organizations.FirstOrDefaultAsync(o => o.Id == organizationId);
        if (organization == null) return NotFound();

        organization.IsActive = false;
        organization.UpdatedAt = DateTime.UtcNow;
        var users = await _context.BusinessUsers.Where(u => u.OrganizationId == organizationId).ToListAsync();
        foreach (var user in users)
        {
            user.IsActive = false;
            if (user.IdentityUserId.HasValue)
            {
                var tokens = await _context.RefreshTokens
                    .Where(t => t.UserId == user.IdentityUserId.Value && t.RevokedAt == null)
                    .ToListAsync();
                foreach (var token in tokens) token.RevokedAt = DateTime.UtcNow;
            }
        }
        await _context.SaveChangesAsync();
        return Ok(new { message = "Organization deactivated and sessions revoked" });
    }
}

