using LeadTracker.Core.DTOs;
using LeadTracker.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LeadTracker.Api.Controllers;

/// <summary>
/// The signed-in user's keys for their AI assistants
/// </summary>
[ApiController]
[Route("api/access-keys")]
[Authorize]
public class AccessKeysController : ControllerBase
{
    private readonly AccessKeyService _keys;

    public AccessKeysController(AccessKeyService keys)
    {
        _keys = keys;
    }

    /// <summary>
    /// List the user's own keys, without their secret
    /// </summary>
    [HttpGet]
    [ProducesResponseType(typeof(List<AccessKeyDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMine() => Ok(await _keys.GetMineAsync());

    /// <summary>
    /// Create a key. The answer is the only one that holds its secret.
    /// </summary>
    [HttpPost]
    [ProducesResponseType(typeof(CreatedAccessKeyDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Create([FromBody] CreateAccessKeyDto request) =>
        StatusCode(StatusCodes.Status201Created, await _keys.CreateAsync(request.Name));

    /// <summary>
    /// Delete one of the user's own keys: the assistant that has it loses its access at once
    /// </summary>
    [HttpDelete("{id}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(Guid id) =>
        await _keys.DeleteAsync(id) ? NoContent() : NotFound(new { message = "Access key not found" });
}
