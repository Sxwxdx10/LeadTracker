using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using LeadTracker.Api.Attributes;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Services;
using LeadTracker.Core.Entities;
using LeadTracker.Infrastructure;
using LeadTracker.Infrastructure.Services;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.Api.Controllers;

/// <summary>
/// Controller for managing leads
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class LeadsController : ControllerBase
{
    private readonly ILeadService _leadService;
    private readonly ILogger<LeadsController> _logger;
    private readonly LeadTrackerDbContext _context;
    private readonly IHostEnvironment _environment;

    public LeadsController(ILeadService leadService, ILogger<LeadsController> logger, LeadTrackerDbContext context, IHostEnvironment environment)
    {
        _leadService = leadService;
        _logger = logger;
        _context = context;
        _environment = environment;
    }


    /// <summary>
    /// Get search suggestions for full-text search
    /// </summary>
    /// <param name="query">Search query</param>
    /// <param name="limit">Maximum number of suggestions</param>
    /// <returns>List of search suggestions</returns>
    [HttpGet("search-suggestions")]
    [ProducesResponseType(typeof(List<SearchSuggestionDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetSearchSuggestions([FromQuery] string query, [FromQuery] int limit = 10)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(query) || query.Length < 2)
            {
                return Ok(new List<SearchSuggestionDto>());
            }

            if (limit < 1 || limit > 50) limit = 10;

            var suggestions = await _leadService.GetSearchSuggestionsAsync(query, limit);
            return Ok(suggestions);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting search suggestions for query: {Query}", query);
            return StatusCode(500, "An error occurred while getting search suggestions");
        }
    }

    /// <summary>
    /// Get leads with pagination, filtering, and sorting
    /// </summary>
    /// <param name="query">Query parameters for filtering and pagination</param>
    /// <returns>Paginated list of leads</returns>
    [HttpGet]
    [ProducesResponseType(typeof(LeadListResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetLeads([FromQuery] LeadQueryDto query)
    {
        try
        {
            // Validate pagination parameters
            if (query.PageNumber < 1) query.PageNumber = 1;
            if (query.PageSize < 1 || query.PageSize > 1000) query.PageSize = 10;

            var result = await _leadService.GetLeadsAsync(query);
            return Ok(result);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving leads");
            return StatusCode(500, new { message = "An error occurred while retrieving leads" });
        }
    }

    /// <summary>
    /// Get a specific lead by ID
    /// </summary>
    /// <param name="id">Lead ID</param>
    /// <returns>Lead details</returns>
    [HttpGet("{id}")]
    [ProducesResponseType(typeof(LeadResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetLead(Guid id)
    {
        try
        {
            var lead = await _leadService.GetLeadByIdAsync(id);
            if (lead == null)
            {
                return NotFound();
            }

            return Ok(lead);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving lead {LeadId}", id);
            return StatusCode(500, new { message = "An error occurred while retrieving the lead" });
        }
    }

    /// <summary>
    /// Create a new lead
    /// </summary>
    /// <param name="createDto">Lead creation data</param>
    /// <returns>Created lead</returns>
    [HttpPost]
    [ProducesResponseType(typeof(LeadResponseDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> CreateLead([FromBody] CreateLeadDto createDto)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var lead = await _leadService.CreateLeadAsync(createDto);
            return CreatedAtAction(nameof(GetLead), new { id = lead.Id }, lead);
        }
        catch (RecordNotFoundException ex)
        {
            _logger.LogWarning(ex, "{RecordType} {RecordId} is missing or belongs to another organization", ex.RecordType, ex.RecordId);
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error creating lead");
            return StatusCode(500, new { message = "An error occurred while creating the lead" });
        }
    }

    /// <summary>
    /// Save a captured lead and its next step, once a user reviewed them
    /// </summary>
    /// <param name="request">The lead and its next step</param>
    /// <returns>The created lead and task</returns>
    [HttpPost("capture")]
    [ProducesResponseType(typeof(CaptureLeadResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> CaptureLead([FromBody] CaptureLeadRequest request)
    {
        try
        {
            var captured = await _leadService.CaptureLeadAsync(request);
            return CreatedAtAction(nameof(GetLead), new { id = captured.Lead.Id }, captured);
        }
        catch (RecordNotFoundException ex)
        {
            _logger.LogWarning(ex, "{RecordType} {RecordId} is missing or belongs to another organization", ex.RecordType, ex.RecordId);
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error saving a captured lead");
            return StatusCode(500, new { message = "An error occurred while saving the captured lead" });
        }
    }

    /// <summary>
    /// Turn a voice note into text, to review it before anything is saved. The audio is not stored.
    /// </summary>
    /// <param name="file">The voice note</param>
    /// <returns>What was said, empty when nobody speaks</returns>
    [HttpPost("capture/transcript")]
    [EnableRateLimiting("transcription")]
    [RequestSizeLimit(AttachmentFileValidator.MaxFileSizeBytes + 1024 * 1024)]
    [ProducesResponseType(typeof(TranscriptDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> TranscribeVoiceNote(IFormFile file, [FromServices] ITranscriptionService transcription, CancellationToken cancellationToken)
    {
        if (file.Length is 0 or > AttachmentFileValidator.MaxFileSizeBytes)
        {
            return BadRequest(new { message = "The voice note is empty or over 10 MB" });
        }

        try
        {
            using var audio = new MemoryStream();
            await file.CopyToAsync(audio, cancellationToken);
            var text = await transcription.TranscribeAsync(audio.ToArray(), file.FileName, file.ContentType, cancellationToken);
            return Ok(new TranscriptDto { Text = text });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (TranscriptionException ex)
        {
            _logger.LogError(ex, "A voice note could not be transcribed");
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "The voice note could not be turned into text" });
        }
    }

    /// <summary>
    /// Update an existing lead
    /// </summary>
    /// <param name="id">Lead ID</param>
    /// <param name="updateDto">Lead update data</param>
    /// <returns>Updated lead</returns>
    [HttpPut("{id}")]
    [ProducesResponseType(typeof(LeadResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> UpdateLead(Guid id, [FromBody] UpdateLeadDto updateDto)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var lead = await _leadService.UpdateLeadAsync(id, updateDto);
            if (lead == null)
            {
                return NotFound();
            }

            return Ok(lead);
        }
        catch (RecordNotFoundException ex)
        {
            _logger.LogWarning(ex, "{RecordType} {RecordId} is missing or belongs to another organization", ex.RecordType, ex.RecordId);
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error updating lead {LeadId}", id);
            return StatusCode(500, new { message = "An error occurred while updating the lead" });
        }
    }

    /// <summary>
    /// Delete a lead
    /// </summary>
    /// <param name="id">Lead ID</param>
    /// <returns>No content</returns>
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(LeadDeletionToConfirmDto), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteLead(Guid id, [FromBody] DeleteLeadDto? confirmation = null)
    {
        try
        {
            var tasksToConfirm = await _leadService.DeleteLeadAsync(id, confirmation);
            if (tasksToConfirm == null)
            {
                return NotFound();
            }

            if (tasksToConfirm.Count > 0)
            {
                return Conflict(new LeadDeletionToConfirmDto
                {
                    Message = "This lead has tasks. Confirm twice to delete them with it.",
                    Tasks = tasksToConfirm
                });
            }

            return NoContent();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error deleting lead {LeadId}", id);
            return StatusCode(500, new { message = "An error occurred while deleting the lead" });
        }
    }

    /// <summary>
    /// Get lead statistics for the current organization
    /// </summary>
    /// <returns>Lead statistics</returns>
    [HttpGet("stats")]
    [ProducesResponseType(typeof(LeadStatsDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetLeadStats()
    {
        try
        {
            var stats = await _leadService.GetLeadStatsAsync();
            return Ok(stats);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error retrieving lead statistics");
            return StatusCode(500, new { message = "An error occurred while retrieving lead statistics" });
        }
    }

    /// <summary>
    /// Search leads with advanced filtering and full-text search
    /// </summary>
    /// <param name="request">Search criteria</param>
    /// <returns>Search results with pagination</returns>
    [HttpPost("search")]
    [ProducesResponseType(typeof(LeadSearchResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> SearchLeads([FromBody] LeadSearchRequest request)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            // Validate pagination parameters
            if (request.Page < 1) request.Page = 1;
            if (request.PageSize < 1 || request.PageSize > 100) request.PageSize = 20;

            var result = await _leadService.SearchLeadsAsync(request);
            return Ok(result);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error searching leads");
            return StatusCode(500, new { message = "An error occurred while searching leads" });
        }
    }

    /// <summary>
    /// Get autocomplete suggestions for search
    /// </summary>
    /// <param name="request">Autocomplete request</param>
    /// <returns>Autocomplete suggestions</returns>
    [HttpPost("autocomplete")]
    [ProducesResponseType(typeof(AutocompleteResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetAutocompleteSuggestions([FromBody] AutocompleteRequest request)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var result = await _leadService.GetAutocompleteSuggestionsAsync(request);
            return Ok(result);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting autocomplete suggestions");
            return StatusCode(500, new { message = "An error occurred while getting autocomplete suggestions" });
        }
    }

    /// <summary>
    /// Get available filter options for search
    /// </summary>
    /// <param name="baseRequest">Optional base search criteria to filter options</param>
    /// <returns>Available filter options</returns>
    [HttpPost("filter-options")]
    [ProducesResponseType(typeof(SearchFilterOptions), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetFilterOptions([FromBody] LeadSearchRequest? baseRequest = null)
    {
        try
        {
            var result = await _leadService.GetFilterOptionsAsync(baseRequest);
            return Ok(result);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting filter options");
            return StatusCode(500, new { message = "An error occurred while getting filter options" });
        }
    }

    /// <summary>
    /// Save a search filter for future use
    /// </summary>
    /// <param name="request">Filter save request</param>
    /// <returns>Saved filter</returns>
    [HttpPost("filters")]
    [ProducesResponseType(typeof(LeadTracker.Core.DTOs.SavedSearchFilter), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> SaveSearchFilter([FromBody] SaveSearchFilterRequest request)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var result = await _leadService.SaveSearchFilterAsync(request);
            return CreatedAtAction(nameof(GetSavedSearchFilters), new { }, result);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error saving search filter");
            return StatusCode(500, new { message = "An error occurred while saving the search filter" });
        }
    }

    /// <summary>
    /// Get saved search filters for the current user
    /// </summary>
    /// <returns>List of saved filters</returns>
    [HttpGet("filters")]
    [ProducesResponseType(typeof(List<LeadTracker.Core.DTOs.SavedSearchFilter>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GetSavedSearchFilters()
    {
        try
        {
            var result = await _leadService.GetSavedSearchFiltersAsync();
            return Ok(result);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error getting saved search filters");
            return StatusCode(500, new { message = "An error occurred while getting saved search filters" });
        }
    }

    /// <summary>
    /// Update usage count for a saved filter
    /// </summary>
    /// <param name="filterId">Filter ID</param>
    /// <returns>No content</returns>
    [HttpPost("filters/{filterId}/use")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> UpdateFilterUsage(Guid filterId)
    {
        try
        {
            var found = await _leadService.UpdateFilterUsageAsync(filterId);
            return found ? NoContent() : NotFound();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error updating filter usage for {FilterId}", filterId);
            return StatusCode(500, new { message = "An error occurred while updating filter usage" });
        }
    }

    /// <summary>
    /// Delete a saved search filter
    /// </summary>
    /// <param name="filterId">Filter ID</param>
    /// <returns>No content</returns>
    [HttpPut("filters/{filterId}")]
    public async Task<IActionResult> UpdateSavedSearchFilter(Guid filterId, [FromBody] SaveSearchFilterRequest request)
    {
        var updated = await _leadService.UpdateSavedSearchFilterAsync(filterId, request);
        return updated == null ? NotFound() : Ok(updated);
    }

    [HttpDelete("filters/{filterId}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> DeleteSavedSearchFilter(Guid filterId)
    {
        try
        {
            var deleted = await _leadService.DeleteSavedSearchFilterAsync(filterId);
            if (!deleted)
            {
                return NotFound();
            }

            return NoContent();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error deleting saved search filter {FilterId}", filterId);
            return StatusCode(500, new { message = "An error occurred while deleting the search filter" });
        }
    }

    /// <summary>
    /// Seed test leads for the current organization
    /// </summary>
    /// <param name="count">Number of leads to create (default: 20)</param>
    /// <returns>Result of the seeding operation</returns>
    [HttpPost("seed")]
    [RequireAdmin]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> SeedLeads([FromServices] ILeadSeederService seeder, [FromQuery] int count = 20)
    {
        if (_environment.IsProduction())
        {
            return NotFound();
        }

        try
        {
            // Get organization ID from current user context
            var organizationIdClaim = User.FindFirst("org_id");
            if (organizationIdClaim == null || !Guid.TryParse(organizationIdClaim.Value, out var organizationId))
            {
                return BadRequest("Unable to determine organization context");
            }

            Guid? userId = Guid.TryParse(User.FindFirst("user_id")?.Value, out var id) ? id : null;
            var leadsCreated = await seeder.SeedTestLeadsAsync(organizationId, count, userId);

            return Ok(new
            {
                message = $"Successfully seeded {leadsCreated} test leads",
                leadsCreated,
                organizationId = organizationId
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while seeding leads");
            return StatusCode(500, new { message = "An error occurred while seeding leads" });
        }
    }
}
