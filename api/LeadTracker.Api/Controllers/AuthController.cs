using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using LeadTracker.Core.Models;
using LeadTracker.Core.Services;
using LeadTracker.Core.DTOs;
using LeadTracker.Api.Security;
using FluentValidation;
using System.Security.Claims;
using Microsoft.Extensions.DependencyInjection;

namespace LeadTracker.Api.Controllers;

/// <summary>
/// Authentication controller for user registration, login, and password management
/// </summary>
[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly IUserInvitationService _invitationService;
    private readonly ILogger<AuthController> _logger;
    private readonly IHostEnvironment _environment;
    private readonly IConfiguration _configuration;
    private readonly IValidator<RegisterRequest> _registerValidator;
    private readonly IValidator<LoginRequest> _loginValidator;

    public AuthController(
        IAuthService authService, 
        IUserInvitationService invitationService,
        ILogger<AuthController> logger,
        IHostEnvironment environment,
        IConfiguration configuration,
        IValidator<RegisterRequest> registerValidator,
        IValidator<LoginRequest> loginValidator)
    {
        _authService = authService;
        _invitationService = invitationService;
        _logger = logger;
        _environment = environment;
        _configuration = configuration;
        _registerValidator = registerValidator;
        _loginValidator = loginValidator;
    }

    /// <summary>
    /// Register a new user and organization
    /// </summary>
    /// <param name="request">Registration request</param>
    /// <returns>Authentication response with tokens</returns>
    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> Register([FromBody] RegisterRequest request)
    {
        // LOG EVERYTHING for debugging
        _logger.LogInformation("===== Register endpoint REACHED =====");
        _logger.LogInformation("Request object is null: {IsNull}", request == null);
        
        if (request != null)
        {
            _logger.LogInformation("Email: {Email}", request.Email);
            _logger.LogInformation("FirstName: {FirstName}", request.FirstName);
            _logger.LogInformation("OrganizationDomain: {Domain}", request.OrganizationDomain);
        }
        
        _logger.LogInformation("ModelState.IsValid: {IsValid}", ModelState.IsValid);
        if (!ModelState.IsValid)
        {
            _logger.LogWarning("ModelState errors: {Errors}", 
                string.Join("; ", ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage)));
            return BadRequest(ModelState);
        }

        var registrationValidation = await _registerValidator.ValidateAsync(request!);
        if (!registrationValidation.IsValid)
        {
            return BadRequest(new { message = string.Join("; ", registrationValidation.Errors.Select(e => e.ErrorMessage)) });
        }
        
        try
        {
            _logger.LogInformation("===== Register endpoint called for email {Email} =====", request?.Email ?? "null");

            _logger.LogInformation("Calling AuthService.RegisterAsync for {Email}", request?.Email);
            var response = await _authService.RegisterAsync(request!);
            SetRefreshCookie(response.RefreshToken);
            response.RefreshToken = string.Empty;
            _logger.LogInformation("Registration successful for {Email}", request?.Email);
            return Ok(response);
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogWarning(ex, "Registration failed for email {Email}: {Message}", request?.Email, ex.Message);
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during registration for email {Email}: {Message}. StackTrace: {StackTrace}", 
                request?.Email, ex.Message, ex.StackTrace);
            return StatusCode(500, new { message = "An unexpected error occurred during registration" });
        }
    }

    /// <summary>
    /// Register a new user via invitation token
    /// </summary>
    /// <param name="request">Registration with invitation request</param>
    /// <returns>Authentication response with tokens</returns>
    [HttpPost("register-with-invitation")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> RegisterWithInvitation([FromBody] LeadTracker.Core.DTOs.AcceptInvitationRequest request)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            _logger.LogInformation("Register with invitation endpoint called");
            var response = await _authService.RegisterWithInvitationAsync(request!);
            SetRefreshCookie(response.RefreshToken);
            response.RefreshToken = string.Empty;
            _logger.LogInformation("Registration with invitation successful");
            return Ok(response);
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogWarning(ex, "Registration with invitation failed: {Message}", ex.Message);
            return BadRequest(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during registration with invitation: {Message}", ex.Message);
            return StatusCode(500, new { message = "An unexpected error occurred during registration" });
        }
    }

    /// <summary>
    /// Login user and return authentication tokens
    /// </summary>
    /// <param name="request">Login request</param>
    /// <returns>Authentication response with tokens</returns>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(AuthResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var loginValidation = await _loginValidator.ValidateAsync(request);
            if (!loginValidation.IsValid)
            {
                return BadRequest(new { message = string.Join("; ", loginValidation.Errors.Select(e => e.ErrorMessage)) });
            }

            var response = await _authService.LoginAsync(request);
            SetRefreshCookie(response.RefreshToken);
            response.RefreshToken = string.Empty;
            return Ok(response);
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogWarning(ex, "Login failed for email {Email}", request.Email);
            return Unauthorized(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during login for email {Email}", request.Email);
            return StatusCode(500, new { message = "An unexpected error occurred during login" });
        }
    }

    /// <summary>
    /// Refresh access token using refresh token
    /// </summary>
    /// <param name="request">Refresh token request</param>
    /// <returns>New authentication tokens</returns>
    [HttpPost("refresh")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(typeof(RefreshTokenResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> RefreshToken([FromBody] RefreshTokenRequest? request)
    {
        try
        {
            var refreshToken = request?.RefreshToken;
            if (string.IsNullOrWhiteSpace(refreshToken))
            {
                refreshToken = RefreshTokenCookie.Read(Request);
            }

            if (string.IsNullOrWhiteSpace(refreshToken))
            {
                return Unauthorized(new { message = "Invalid refresh token" });
            }

            var response = await _authService.RefreshTokenAsync(new RefreshTokenRequest { RefreshToken = refreshToken });
            SetRefreshCookie(response.RefreshToken);
            response.RefreshToken = string.Empty;
            return Ok(response);
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogWarning(ex, "Token refresh failed");
            RefreshTokenCookie.Clear(Response, _environment);
            return Unauthorized(new { message = "Invalid refresh token" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during token refresh");
            return StatusCode(500, new { message = "An unexpected error occurred during token refresh" });
        }
    }

    /// <summary>
    /// Initiate password reset process
    /// </summary>
    /// <param name="request">Password reset request</param>
    /// <returns>Success status</returns>
    [HttpPost("reset-password")]
    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            await _authService.InitiatePasswordResetAsync(request);
            return Ok(new { success = true, message = "If the email exists, a password reset link has been sent" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during password reset for email {Email}", request.Email);
            return StatusCode(500, new { message = "An unexpected error occurred during password reset" });
        }
    }

    /// <summary>
    /// Confirm password reset with token
    /// </summary>
    /// <param name="request">Password reset confirmation request</param>
    /// <returns>Success status</returns>
    [HttpPost("confirm-reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> ConfirmResetPassword([FromBody] ConfirmResetPasswordRequest request)
    {
        try
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            var success = await _authService.ConfirmPasswordResetAsync(request);
            return Ok(new { success, message = success ? "Password reset successfully" : "Invalid or expired token" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during password reset confirmation for email {Email}", request.Email);
            return StatusCode(500, new { message = "An unexpected error occurred during password reset confirmation" });
        }
    }

    /// <summary>
    /// Logout user and invalidate refresh token
    /// </summary>
    /// <param name="request">Logout request with refresh token</param>
    /// <returns>Success status</returns>
    [HttpPost("logout")]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> Logout([FromBody] RefreshTokenRequest? request)
    {
        try
        {
            var refreshToken = request?.RefreshToken;
            if (string.IsNullOrWhiteSpace(refreshToken))
            {
                refreshToken = RefreshTokenCookie.Read(Request) ?? string.Empty;
            }

            var success = await _authService.LogoutAsync(refreshToken);
            RefreshTokenCookie.Clear(Response, _environment);
            return Ok(new { success, message = "Logged out successfully" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error during logout");
            return StatusCode(500, new { message = "An unexpected error occurred during logout" });
        }
    }

    /// <summary>
    /// Validate an invitation token
    /// </summary>
    /// <param name="token">Invitation token</param>
    /// <returns>Invitation validation response</returns>
    [HttpGet("validate-invitation")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ValidateInvitation([FromQuery] string token)
    {
        try
        {
            if (string.IsNullOrEmpty(token))
            {
                return BadRequest(new { valid = false, message = "Token is required" });
            }

            var invitation = await _invitationService.ValidateInvitationTokenAsync(token);
            if (invitation == null)
            {
                return Ok(new { 
                    valid = false, 
                    message = "Ce lien d'invitation est invalide ou a expiré." 
                });
            }

            return Ok(new
            {
                valid = true,
                invitation = new
                {
                    email = invitation.Email,
                    firstName = invitation.FirstName,
                    lastName = invitation.LastName,
                    jobTitle = invitation.JobTitle,
                    role = invitation.Role,
                    organization = new
                    {
                        id = invitation.OrganizationId.ToString(),
                        name = invitation.Organization.Name,
                        domain = invitation.Organization.Domain
                    }
                }
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error validating invitation token");
            return StatusCode(500, new { valid = false, message = "An error occurred while validating the invitation" });
        }
    }

    /// <summary>
    /// Get current user information
    /// </summary>
    /// <returns>Current user information</returns>
    [HttpGet("me")]
    [Authorize]
    [ProducesResponseType(typeof(UserInfo), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public IActionResult GetCurrentUser()
    {
        try
        {
            var userId = User.FindFirst("user_id")?.Value;
            var userEmail = User.FindFirst(ClaimTypes.Email)?.Value;
            var firstName = User.FindFirst("first_name")?.Value;
            var lastName = User.FindFirst("last_name")?.Value;
            var jobTitle = User.FindFirst("job_title")?.Value;
            var roles = User.FindAll(ClaimTypes.Role).Select(c => c.Value).ToList();

            if (userId == null || !Guid.TryParse(userId, out var userIdGuid))
            {
                return Unauthorized(new { message = "Invalid user information" });
            }

            var userInfo = new UserInfo
            {
                Id = userIdGuid,
                FirstName = firstName ?? string.Empty,
                LastName = lastName ?? string.Empty,
                Email = userEmail ?? string.Empty,
                FullName = $"{firstName} {lastName}".Trim(),
                JobTitle = jobTitle,
                Roles = roles
            };

            return Ok(userInfo);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error getting current user information");
            return StatusCode(500, new { message = "An unexpected error occurred" });
        }
    }

    private void SetRefreshCookie(string refreshToken)
    {
        var expiryDays = _configuration.GetValue("JWT:RefreshExpiryDays", 7);
        RefreshTokenCookie.Set(Response, _environment, refreshToken, expiryDays);
    }
}
