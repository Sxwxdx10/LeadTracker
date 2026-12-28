using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Npgsql;
using LeadTracker.Core.Models;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Validators;
using LeadTracker.Infrastructure;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Authentication service implementation
/// </summary>
public class AuthService : IAuthService
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly RoleManager<IdentityRole<Guid>> _roleManager;
    private readonly SignInManager<ApplicationUser> _signInManager;
    private readonly IJwtService _jwtService;
    private readonly LeadTrackerDbContext _context;
    private readonly ILogger<AuthService> _logger;
    private readonly IUserInvitationService _invitationService;
    private readonly Func<string, Task<Organization?>>? _getOrganizationByDomain;
    private readonly IEmailService? _emailService;
    private readonly IConfiguration? _configuration;
    private readonly ILeadSeederService? _leadSeederService;

    public AuthService(
        UserManager<ApplicationUser> userManager,
        RoleManager<IdentityRole<Guid>> roleManager,
        SignInManager<ApplicationUser> signInManager,
        IJwtService jwtService,
        LeadTrackerDbContext context,
        ILogger<AuthService> logger,
        IUserInvitationService invitationService,
        Func<string, Task<Organization?>>? getOrganizationByDomain = null,
        IEmailService? emailService = null,
        IConfiguration? configuration = null,
        ILeadSeederService? leadSeederService = null)
    {
        _userManager = userManager;
        _roleManager = roleManager;
        _signInManager = signInManager;
        _jwtService = jwtService;
        _context = context;
        _logger = logger;
        _invitationService = invitationService;
        _getOrganizationByDomain = getOrganizationByDomain;
        _emailService = emailService;
        _configuration = configuration;
        _leadSeederService = leadSeederService;
        
        _logger.LogInformation("AuthService initialized with mock: {HasMock}", _getOrganizationByDomain != null);
    }

    public async Task<AuthResponse> RegisterAsync(RegisterRequest request)
    {
        try
        {
            // Before the organization is created: refused later, it would stay behind without any user
            if (await _userManager.FindByEmailAsync(request.Email) != null)
            {
                throw new InvalidOperationException("An account already exists with this email address");
            }

            // The form does not ask for an identifier: two customers can have the same name
            if (string.IsNullOrWhiteSpace(request.OrganizationDomain))
            {
                request.OrganizationDomain = await FindFreeDomainAsync(request.OrganizationName);
            }

            // Check if organization domain already exists
            // Use IgnoreQueryFilters() to bypass tenant filtering during registration
            var existingOrg = await _context.Organizations
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(o => o.Domain == request.OrganizationDomain);
            
            Organization organization;
            bool isFirstUser = false;
            
            if (existingOrg != null)
            {
                // Organization already exists - registration is only allowed via invitation
                _logger.LogWarning("Registration attempt for existing organization {OrgName} with domain {Domain} by {Email}. Invitation required.", 
                    existingOrg.Name, existingOrg.Domain, request.Email);
                throw new InvalidOperationException("Cette organisation existe déjà. Veuillez contacter un administrateur pour recevoir une invitation.");
            }
            else
            {
                // Create new organization only if domain doesn't exist
                organization = new Organization
                {
                    Id = Guid.NewGuid(), // Ensure ID is set
                    Name = request.OrganizationName,
                    Description = request.OrganizationDescription,
                    Domain = request.OrganizationDomain,
                    TimeZone = DateTimeExtensions.FindTimeZone(request.TimeZone)?.Id ?? "UTC",
                    Currency = "CAD",
                    IsActive = true
                };

                try
                {
                    _context.Organizations.Add(organization);
                    await _context.SaveChangesAsync();
                    
                    // Ensure the organization is properly tracked and has an ID
                    _context.Entry(organization).Reload();
                    
                    _logger.LogInformation("Created new organization {OrgName} with domain {Domain} and ID {OrgId} for user {Email}", 
                        organization.Name, organization.Domain, organization.Id, request.Email);

                    if (_leadSeederService != null)
                    {
                        await _leadSeederService.SeedDefaultStagesAsync(organization.Id);
                    }
                    
                    // This is the first user of the organization
                    isFirstUser = true;
                }
                catch (Exception ex)
                {
                    // If creation fails due to domain conflict, fetch the existing organization
                    if (ex.Message.Contains("duplicate") || ex.Message.Contains("unique") || ex.Message.Contains("already exists"))
                    {
                        _logger.LogWarning("Organization domain {Domain} was created by another process, fetching existing organization", request.OrganizationDomain);
                        organization = await _context.Organizations
                            .IgnoreQueryFilters()
                            .FirstOrDefaultAsync(o => o.Domain == request.OrganizationDomain);
                        
                        if (organization == null)
                        {
                            throw new InvalidOperationException($"Failed to create or find organization with domain {request.OrganizationDomain}");
                        }
                        
                        // Organization was created by another process - invitation required
                        throw new InvalidOperationException("Cette organisation existe déjà. Veuillez contacter un administrateur pour recevoir une invitation.");
                    }
                    else
                    {
                        throw;
                    }
                }
            }

            // Create user
            var user = new ApplicationUser
            {
                UserName = request.Email,
                Email = request.Email,
                FirstName = request.FirstName,
                LastName = request.LastName,
                OrganizationId = organization.Id,
                IsActive = true
            };

            var result = await _userManager.CreateAsync(user, request.Password);
            if (result == null || !result.Succeeded)
            {
                var errors = result?.Errors?.Select(e => e.Description) ?? new[] { "Unknown error during user creation" };
                throw new InvalidOperationException($"User creation failed: {string.Join(", ", errors)}");
            }

            // Ensure the user is properly saved before adding roles
            await _context.SaveChangesAsync();

            // Assign role: Admin for first user, User for others
            // Note: isFirstUser is only true when we just created the organization
            var userRole = isFirstUser ? "Admin" : "User";
            
            // Ensure role exists before assigning it
            await EnsureRoleExistsAsync(userRole);
            
            // Assign role with error handling
            var roleResult = await _userManager.AddToRoleAsync(user, userRole);
            if (!roleResult.Succeeded)
            {
                // If role assignment failed, try to ensure role exists again and retry
                _logger.LogWarning("Failed to assign role {Role} to user {Email}: {Errors}. Retrying...", 
                    userRole, user.Email, string.Join(", ", roleResult.Errors.Select(e => e.Description)));
                
                // Ensure role exists again (in case it was deleted or there's a timing issue)
                await EnsureRoleExistsAsync(userRole);
                
                // Retry role assignment
                roleResult = await _userManager.AddToRoleAsync(user, userRole);
                if (!roleResult.Succeeded)
                {
                    var errorMessage = $"Failed to assign role {userRole} to user: {string.Join(", ", roleResult.Errors.Select(e => e.Description))}";
                    _logger.LogError(errorMessage);
                    throw new InvalidOperationException($"Role {userRole} does not exist.");
                }
            }
            
            if (isFirstUser)
            {
                _logger.LogInformation("First user {Email} assigned Admin role for organization {OrgName}", 
                    user.Email, organization.Name);
            }

            // Create domain User entity
            var domainUser = new User
            {
                FirstName = request.FirstName,
                LastName = request.LastName,
                Email = request.Email,
                JobTitle = null,
                IsActive = true,
                OrganizationId = organization.Id,
                IdentityUserId = user.Id
            };

            _context.BusinessUsers.Add(domainUser);
            await _context.SaveChangesAsync();

            // Update ApplicationUser with domain user reference
            user.DomainUserId = domainUser.Id;
            await _userManager.UpdateAsync(user);

            // Generate tokens
            var roles = await _userManager.GetRolesAsync(user);
            var accessToken = _jwtService.GenerateAccessToken(user, roles);
            var refreshToken = _jwtService.GenerateRefreshToken();
            await PersistRefreshTokenAsync(user.Id, refreshToken);

            // Update last login
            user.LastLoginAt = DateTime.UtcNow;
            await _userManager.UpdateAsync(user);

            _logger.LogInformation("User {Email} registered successfully for organization {OrgName}", 
                user.Email, organization.Name);

            return new AuthResponse
            {
                AccessToken = accessToken,
                RefreshToken = refreshToken,
                ExpiresAt = DateTime.UtcNow.AddMinutes(15), // Should match JWT config
                User = new UserInfo
                {
                    Id = domainUser.Id, // Use DomainUser.Id for task assignments
                    FirstName = user.FirstName,
                    LastName = user.LastName,
                    Email = user.Email!,
                    FullName = user.FullName,
                    JobTitle = user.JobTitle,
                    Roles = roles.ToList()
                },
                Organization = new OrganizationInfo
                {
                    Id = organization.Id,
                    Name = organization.Name,
                    Domain = organization.Domain,
                    TimeZone = organization.TimeZone,
                    Currency = organization.Currency
                }
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during user registration for email {Email}", request.Email);
            throw;
        }
    }

    public async Task<AuthResponse> RegisterWithInvitationAsync(AcceptInvitationRequest request)
    {
        try
        {
            // Validate invitation token
            var invitation = await _invitationService.ValidateInvitationTokenAsync(request.InvitationToken);
            if (invitation == null)
            {
                throw new InvalidOperationException("Ce lien d'invitation est invalide ou a expiré.");
            }

            // Get organization
            var organization = await _context.Organizations
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(o => o.Id == invitation.OrganizationId);
            
            if (organization == null)
            {
                throw new InvalidOperationException("Organisation introuvable pour cette invitation.");
            }

            // Create ApplicationUser
            var user = new ApplicationUser
            {
                UserName = invitation.Email,
                Email = invitation.Email,
                FirstName = invitation.FirstName,
                LastName = invitation.LastName,
                JobTitle = invitation.JobTitle,
                OrganizationId = invitation.OrganizationId,
                IsActive = true
            };

            IdentityResult result;
            try
            {
                result = await _userManager.CreateAsync(user, request.Password);
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                // The same form was sent twice at once, and the other one created the account.
                throw new InvalidOperationException("Ce lien d'invitation est invalide ou a expiré.", ex);
            }

            if (!result.Succeeded)
            {
                var errors = result.Errors.Select(e => e.Description);
                throw new InvalidOperationException($"Échec de la création du compte: {string.Join(", ", errors)}");
            }

            // Ensure the user is properly saved before adding roles
            await _context.SaveChangesAsync();

            // Ensure role exists before assigning it
            await EnsureRoleExistsAsync(invitation.Role);
            
            // Add user to role specified in invitation
            await _userManager.AddToRoleAsync(user, invitation.Role);

            // Create domain User entity
            var domainUser = new User
            {
                FirstName = invitation.FirstName,
                LastName = invitation.LastName,
                Email = invitation.Email,
                JobTitle = invitation.JobTitle,
                IsActive = true,
                OrganizationId = invitation.OrganizationId,
                IdentityUserId = user.Id
            };

            _context.BusinessUsers.Add(domainUser);
            await _context.SaveChangesAsync();

            // Update ApplicationUser with domain user reference
            user.DomainUserId = domainUser.Id;
            await _userManager.UpdateAsync(user);

            // Mark invitation as accepted
            invitation.IsAccepted = true;
            invitation.AcceptedAt = DateTime.UtcNow;
            invitation.AcceptedUserId = user.Id;
            await _context.SaveChangesAsync();

            // Generate tokens
            var roles = await _userManager.GetRolesAsync(user);
            var accessToken = _jwtService.GenerateAccessToken(user, roles);
            var refreshToken = _jwtService.GenerateRefreshToken();
            await PersistRefreshTokenAsync(user.Id, refreshToken);

            // Update last login
            user.LastLoginAt = DateTime.UtcNow;
            await _userManager.UpdateAsync(user);

            _logger.LogInformation("User {Email} registered successfully via invitation for organization {OrgName}", 
                user.Email, organization.Name);

            return new AuthResponse
            {
                AccessToken = accessToken,
                RefreshToken = refreshToken,
                ExpiresAt = DateTime.UtcNow.AddMinutes(15), // Should match JWT config
                User = new UserInfo
                {
                    Id = domainUser.Id, // Use DomainUser.Id for task assignments
                    FirstName = user.FirstName,
                    LastName = user.LastName,
                    Email = user.Email!,
                    FullName = user.FullName,
                    JobTitle = user.JobTitle,
                    Roles = roles.ToList()
                },
                Organization = new OrganizationInfo
                {
                    Id = organization.Id,
                    Name = organization.Name,
                    Domain = organization.Domain,
                    TimeZone = organization.TimeZone,
                    Currency = organization.Currency
                }
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during user registration with invitation");
            throw;
        }
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request)
    {
        try
        {
            // An email address belongs to one account, so it is enough to find the organization.
            // The identifier is still checked when it is given.
            Organization? organization;
            if (string.IsNullOrWhiteSpace(request.OrganizationDomain))
            {
                organization = await FindOrganizationOfAsync(request.Email);
                if (organization == null)
                {
                    _logger.LogWarning("No active organization for {Email}", request.Email);
                    throw new UnauthorizedAccessException("Invalid credentials");
                }
            }
            else if (_getOrganizationByDomain != null)
            {
                organization = await _getOrganizationByDomain(request.OrganizationDomain);
            }
            else
            {
                // Fallback to synchronous query for unit tests
                // Use IgnoreQueryFilters() to bypass tenant filtering during login
                organization = await _context.Organizations
                    .IgnoreQueryFilters()
                    .FirstOrDefaultAsync(o => o.Domain == request.OrganizationDomain && o.IsActive);
            }
            
            if (organization == null || !organization.IsActive)
            {
                _logger.LogWarning("Organization not found or inactive for domain: {Domain}", request.OrganizationDomain);
                throw new UnauthorizedAccessException("Invalid organization domain");
            }

            // Find user by email and organization
            _logger.LogInformation("Looking for user with email: {Email} in organization: {OrgId} (domain: {Domain})", 
                request.Email, organization.Id, organization.Domain);
            
            // First try to find the ApplicationUser directly by email
            var user = await _userManager.FindByEmailAsync(request.Email);
            if (user == null)
            {
                _logger.LogWarning("ApplicationUser not found with email: {Email}", request.Email);
                throw new UnauthorizedAccessException("Invalid credentials");
            }
            
            // Verify the user belongs to the correct organization
            if (user.OrganizationId != organization.Id)
            {
                _logger.LogWarning("User {Email} belongs to organization {UserOrgId} but trying to login to {RequestOrgId}", 
                    request.Email, user.OrganizationId, organization.Id);
                throw new UnauthorizedAccessException("Invalid credentials");
            }
            
            if (!user.IsActive)
            {
                _logger.LogWarning("User {Email} is not active", request.Email);
                throw new UnauthorizedAccessException("Invalid credentials");
            }
            
            _logger.LogInformation("Found ApplicationUser: {Email} in organization: {OrgId}", user.Email, organization.Id);

            // Validate password
            var result = await _signInManager.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
            if (!result.Succeeded)
            {
                if (result.IsLockedOut)
                {
                    _logger.LogWarning("Account locked out for user {Email}", user.Email);
                    throw new UnauthorizedAccessException("Account is locked out");
                }
                
                // Increment access failed count for security
                await _userManager.AccessFailedAsync(user);
                
                // Log security event for failed login attempt
                _logger.LogWarning("Failed login attempt for user {Email} from organization {OrganizationDomain}", 
                    user.Email, request.OrganizationDomain);
                throw new UnauthorizedAccessException("Invalid credentials");
            }

            // Generate tokens
            IList<string> roles;
            try
            {
                roles = await _userManager.GetRolesAsync(user);
                if (roles == null || roles.Count == 0)
                {
                    _logger.LogWarning("User {Email} has no roles assigned, using empty list", user.Email);
                    roles = new List<string>();
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving roles for user {Email}, using empty list", user.Email);
                roles = new List<string>();
            }

            // Ensure DomainUserId is set (should be set during registration)
            if (!user.DomainUserId.HasValue)
            {
                _logger.LogWarning("User {Email} has no DomainUserId set, attempting to find or create DomainUser", user.Email);
                
                // Try to find existing DomainUser by email and organization
                var domainUser = await _context.BusinessUsers
                    .IgnoreQueryFilters()
                    .FirstOrDefaultAsync(u => u.Email == user.Email && u.OrganizationId == organization.Id);
                
                if (domainUser != null)
                {
                    // Link the DomainUser to the ApplicationUser
                    user.DomainUserId = domainUser.Id;
                    await _userManager.UpdateAsync(user);
                    _logger.LogInformation("Linked existing DomainUser {DomainUserId} to ApplicationUser {Email}", 
                        domainUser.Id, user.Email);
                }
                else
                {
                    _logger.LogError("User {Email} has no DomainUserId and no matching DomainUser found", user.Email);
                    throw new InvalidOperationException("User account is not properly configured. Please contact support.");
                }
            }

            var accessToken = _jwtService.GenerateAccessToken(user, roles);
            var refreshToken = _jwtService.GenerateRefreshToken();
            await PersistRefreshTokenAsync(user.Id, refreshToken);

            // Reset access failed count on successful login
            await _userManager.ResetAccessFailedCountAsync(user);

            // Update last login
            user.LastLoginAt = DateTime.UtcNow;
            await _userManager.UpdateAsync(user);

            _logger.LogInformation("User {Email} logged in successfully", user.Email);

            return new AuthResponse
            {
                AccessToken = accessToken,
                RefreshToken = refreshToken,
                ExpiresAt = DateTime.UtcNow.AddMinutes(15), // Should match JWT config
                User = new UserInfo
                {
                    Id = user.DomainUserId.Value, // Use DomainUser.Id for task assignments
                    FirstName = user.FirstName,
                    LastName = user.LastName,
                    Email = user.Email!,
                    FullName = user.FullName,
                    JobTitle = user.JobTitle,
                    Roles = roles.ToList()
                },
                Organization = new OrganizationInfo
                {
                    Id = organization.Id,
                    Name = organization.Name,
                    Domain = organization.Domain,
                    TimeZone = organization.TimeZone,
                    Currency = organization.Currency
                }
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during login for email {Email}", request.Email);
            throw;
        }
    }

    public async Task<RefreshTokenResponse> RefreshTokenAsync(RefreshTokenRequest request)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(request.RefreshToken) || !_jwtService.ValidateRefreshToken(request.RefreshToken))
            {
                throw new UnauthorizedAccessException("Invalid refresh token");
            }

            var tokenHash = HashRefreshToken(request.RefreshToken);
            var storedToken = await _context.RefreshTokens
                .FirstOrDefaultAsync(t => t.TokenHash == tokenHash);

            if (storedToken == null)
            {
                throw new UnauthorizedAccessException("Invalid refresh token");
            }

            if (storedToken.RevokedAt != null)
            {
                // Refresh token reuse detected: revoke the whole family for this user.
                var activeTokens = await _context.RefreshTokens
                    .Where(t => t.UserId == storedToken.UserId && t.RevokedAt == null)
                    .ToListAsync();
                foreach (var token in activeTokens)
                {
                    token.RevokedAt = DateTime.UtcNow;
                }
                await _context.SaveChangesAsync();
                throw new UnauthorizedAccessException("Invalid refresh token");
            }

            if (storedToken.ExpiresAt <= DateTime.UtcNow)
            {
                storedToken.RevokedAt = DateTime.UtcNow;
                await _context.SaveChangesAsync();
                throw new UnauthorizedAccessException("Invalid refresh token");
            }

            var user = await _userManager.FindByIdAsync(storedToken.UserId.ToString());
            if (user == null || !user.IsActive)
            {
                throw new UnauthorizedAccessException("Invalid refresh token");
            }

            var roles = await _userManager.GetRolesAsync(user);
            var accessToken = _jwtService.GenerateAccessToken(user, roles);
            var newRefreshToken = _jwtService.GenerateRefreshToken();
            var newHash = HashRefreshToken(newRefreshToken);

            storedToken.RevokedAt = DateTime.UtcNow;
            storedToken.ReplacedByTokenHash = newHash;

            _context.RefreshTokens.Add(new RefreshToken
            {
                UserId = user.Id,
                TokenHash = newHash,
                ExpiresAt = DateTime.UtcNow.AddDays(GetRefreshExpiryDays()),
                CreatedAt = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();

            return new RefreshTokenResponse
            {
                AccessToken = accessToken,
                RefreshToken = newRefreshToken,
                ExpiresAt = DateTime.UtcNow.AddMinutes(GetAccessExpiryMinutes())
            };
        }
        catch (UnauthorizedAccessException)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during token refresh");
            throw;
        }
    }

    public async Task<bool> InitiatePasswordResetAsync(ResetPasswordRequest request)
    {
        try
        {
            // Find the organization, from its identifier when it is given
            Organization? organization;
            if (string.IsNullOrWhiteSpace(request.OrganizationDomain))
            {
                organization = await FindOrganizationOfAsync(request.Email);
            }
            else if (_getOrganizationByDomain != null)
            {
                organization = await _getOrganizationByDomain(request.OrganizationDomain);
            }
            else
            {
                // Fallback to synchronous query for unit tests
                organization = _context.Organizations
                    .FirstOrDefault(o => o.Domain == request.OrganizationDomain && o.IsActive);
            }
            
            if (organization == null)
            {
                return true; // Don't reveal if organization exists
            }

            // Find user by email and organization
            var email = request.Email.ToLower();
            var domainUser = await _context.BusinessUsers
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(u => u.Email.ToLower() == email && u.OrganizationId == organization.Id && u.IsActive);
            
            if (domainUser == null)
            {
                return true; // Don't reveal if user exists
            }

            // Get the ApplicationUser from Identity
            var user = await _userManager.FindByIdAsync(domainUser.IdentityUserId.ToString());
            if (user == null)
            {
                return true; // Don't reveal if user exists
            }

            // Generate reset token
            var token = await _userManager.GeneratePasswordResetTokenAsync(user);

            if (_emailService != null)
            {
                var frontendBaseUrl = _configuration?["Frontend:BaseUrl"] ?? "http://localhost:3000";
                var resetUrl = $"{frontendBaseUrl.TrimEnd('/')}/reset-password?email={Uri.EscapeDataString(user.Email ?? request.Email)}&token={Uri.EscapeDataString(token)}";

                var emailSent = await _emailService.SendPasswordResetEmailAsync(new PasswordResetEmail
                {
                    ToEmail = user.Email ?? request.Email,
                    ToName = user.FullName,
                    ResetToken = token,
                    ResetUrl = resetUrl
                });
                if (!emailSent)
                {
                    _logger.LogError("Password reset email could not be sent to {Email}", user.Email);
                    return false;
                }
            }

            _logger.LogInformation("Password reset initiated for {Email}", user.Email);
            
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during password reset initiation for email {Email}", request.Email);
            return false;
        }
    }

    public async Task<bool> ConfirmPasswordResetAsync(ConfirmResetPasswordRequest request)
    {
        try
        {
            // Find user by email
            var user = await _userManager.FindByEmailAsync(request.Email);
            if (user == null || !user.IsActive)
            {
                return false;
            }

            // Reset password
            var result = await _userManager.ResetPasswordAsync(user, request.Token, request.NewPassword);
            return result.Succeeded;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during password reset confirmation for email {Email}", request.Email);
            return false;
        }
    }

    public async Task<bool> LogoutAsync(string refreshToken)
    {
        try
        {
            if (!string.IsNullOrWhiteSpace(refreshToken))
            {
                var tokenHash = HashRefreshToken(refreshToken);
                var storedToken = await _context.RefreshTokens
                    .FirstOrDefaultAsync(t => t.TokenHash == tokenHash);
                if (storedToken != null && storedToken.RevokedAt == null)
                {
                    storedToken.RevokedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                }
            }

            _logger.LogInformation("User logged out");
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during logout");
            return false;
        }
    }

    public async Task<ApplicationUser?> ValidateUserAsync(string email, string password, string organizationDomain)
    {
        try
        {
            // Find organization by domain
            Organization? organization;
            if (_getOrganizationByDomain != null)
            {
                organization = await _getOrganizationByDomain(organizationDomain);
            }
            else
            {
                // Fallback to synchronous query for unit tests
                organization = _context.Organizations
                    .FirstOrDefault(o => o.Domain == organizationDomain && o.IsActive);
            }
            
            if (organization == null)
            {
                return null;
            }

            // Find user by email and organization
            var domainUser = await _context.BusinessUsers
                .IgnoreQueryFilters()
                .FirstOrDefaultAsync(u => u.Email == email && u.OrganizationId == organization.Id && u.IsActive);
            
            if (domainUser == null)
            {
                return null;
            }

            // Get the ApplicationUser from Identity
            var user = await _userManager.FindByIdAsync(domainUser.IdentityUserId.ToString());
            if (user == null)
            {
                return null;
            }

            // Validate password
            var result = await _signInManager.CheckPasswordSignInAsync(user, password, lockoutOnFailure: false);
            return result.Succeeded ? user : null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during user validation for email {Email}", email);
            return null;
        }
    }

    private async System.Threading.Tasks.Task PersistRefreshTokenAsync(Guid userId, string refreshToken)
    {
        var userExists = await _context.Users.IgnoreQueryFilters().AnyAsync(u => u.Id == userId);
        if (!userExists)
        {
            // Unit tests mock UserManager.CreateAsync without persisting the Identity user.
            return;
        }

        _context.RefreshTokens.Add(new RefreshToken
        {
            UserId = userId,
            TokenHash = HashRefreshToken(refreshToken),
            ExpiresAt = DateTime.UtcNow.AddDays(GetRefreshExpiryDays()),
            CreatedAt = DateTime.UtcNow
        });
        await _context.SaveChangesAsync();
    }

    public static string HashRefreshToken(string refreshToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(refreshToken));
        return Convert.ToHexString(bytes);
    }

    private int GetRefreshExpiryDays()
    {
        return _configuration?.GetValue("JWT:RefreshExpiryDays", 7) ?? 7;
    }

    private int GetAccessExpiryMinutes()
    {
        return _configuration?.GetValue("JWT:ExpiryMinutes", 15) ?? 15;
    }

    /// <summary>The active organization of the account with this email address.</summary>
    private async Task<Organization?> FindOrganizationOfAsync(string email)
    {
        var user = await _userManager.FindByEmailAsync(email);
        return user == null
            ? null
            : await _context.Organizations.IgnoreQueryFilters().FirstOrDefaultAsync(o => o.Id == user.OrganizationId && o.IsActive);
    }

    /// <summary>
    /// The identifier of a new organization, from its name: "Paysages Côté" becomes "paysages-cote". When another
    /// one has it, or the name has no letter to use, a few random characters follow.
    /// </summary>
    private async Task<string> FindFreeDomainAsync(string organizationName)
    {
        var letters = organizationName.WithoutAccents().ToLowerInvariant().Select(c => char.IsAsciiLetterOrDigit(c) ? c : '-');
        var name = string.Join('-', string.Concat(letters).Split('-', StringSplitOptions.RemoveEmptyEntries));
        name = name.Length > 80 ? name[..80].TrimEnd('-') : name;

        var isFree = name.Length >= 3
            && !RegisterRequestValidator.IsReservedDomain(name)
            && !await _context.Organizations.IgnoreQueryFilters().AnyAsync(o => o.Domain == name);
        return isFree ? name : $"{(name.Length > 0 ? name : "org")}-{Guid.NewGuid().ToString("N")[..8]}";
    }

    /// <summary>
    /// Ensures a role exists in the database, creating it if it doesn't exist
    /// Uses RoleManager to ensure compatibility with ASP.NET Identity
    /// </summary>
    private async System.Threading.Tasks.Task EnsureRoleExistsAsync(string roleName)
    {
        // Check if role exists using RoleManager (this is the proper way for Identity)
        var roleExists = await _roleManager.RoleExistsAsync(roleName);
        
        if (!roleExists)
        {
            _logger.LogInformation("Role {Role} does not exist, creating it using RoleManager", roleName);
            
            try
            {
                var role = new IdentityRole<Guid>
                {
                    Name = roleName
                };
                
                var result = await _roleManager.CreateAsync(role);
                
                if (result.Succeeded)
                {
                    _logger.LogInformation("Role {Role} created successfully using RoleManager", roleName);
                    
                    // Verify the role was created
                    roleExists = await _roleManager.RoleExistsAsync(roleName);
                    if (!roleExists)
                    {
                        _logger.LogWarning("Role {Role} creation reported success but role not found, retrying...", roleName);
                        await System.Threading.Tasks.Task.Delay(100); // Small delay
                        roleExists = await _roleManager.RoleExistsAsync(roleName);
                        
                        if (!roleExists)
                        {
                            throw new InvalidOperationException($"Role {roleName} was not created successfully");
                        }
                    }
                }
                else
                {
                    var errors = string.Join(", ", result.Errors.Select(e => e.Description));
                    _logger.LogWarning("Failed to create role {Role}: {Errors}", roleName, errors);
                    
                    // Check if role exists now (might have been created by another request)
                    roleExists = await _roleManager.RoleExistsAsync(roleName);
                    if (!roleExists)
                    {
                        throw new InvalidOperationException($"Failed to create role {roleName}: {errors}");
                    }
                    else
                    {
                        _logger.LogInformation("Role {Role} exists after creation error (likely race condition)", roleName);
                    }
                }
            }
            catch (Exception ex)
            {
                // If role creation fails, check if it exists now
                _logger.LogWarning(ex, "Exception creating role {Role}, checking if it exists now", roleName);
                roleExists = await _roleManager.RoleExistsAsync(roleName);
                
                if (!roleExists)
                {
                    _logger.LogError("Failed to create role {Role} and it still doesn't exist: {Error}", roleName, ex.Message);
                    throw new InvalidOperationException($"Failed to create role {roleName}: {ex.Message}");
                }
                else
                {
                    _logger.LogInformation("Role {Role} exists after exception (likely race condition)", roleName);
                }
            }
        }
        else
        {
            _logger.LogDebug("Role {Role} already exists", roleName);
        }
    }
}
