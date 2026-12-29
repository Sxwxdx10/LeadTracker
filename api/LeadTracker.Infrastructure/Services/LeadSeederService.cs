using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Service for seeding test data for leads
/// </summary>
public class LeadSeederService : ILeadSeederService
{
    private readonly LeadTrackerDbContext _context;
    private readonly ILogger<LeadSeederService> _logger;

    public LeadSeederService(LeadTrackerDbContext context, ILogger<LeadSeederService> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<int> SeedTestLeadsAsync(Guid organizationId, int count = 20, Guid? userId = null, string? trade = null)
    {
        _logger.LogInformation("Starting to seed {Count} test leads for organization {OrganizationId}", count, organizationId);

        // Get existing stages for the organization
        var stages = await _context.Stages
            .Where(s => s.OrganizationId == organizationId)
            .OrderBy(s => s.Order)
            .ToListAsync();

        if (!stages.Any())
        {
            _logger.LogWarning("No stages found for organization {OrganizationId}. Creating default stages first.", organizationId);
            await SeedDefaultStagesAsync(organizationId);
            stages = await _context.Stages
                .Where(s => s.OrganizationId == organizationId)
                .OrderBy(s => s.Order)
                .ToListAsync();
        }

        var timeZone = DateTimeExtensions.FindTimeZone(await _context.Organizations
            .Where(o => o.Id == organizationId)
            .Select(o => o.TimeZone)
            .FirstOrDefaultAsync()) ?? TimeZoneInfo.Utc;

        // Without a user to give them to, the leads have nobody and no next step
        var isMember = userId != null && await _context.BusinessUsers.AnyAsync(u => u.Id == userId && u.OrganizationId == organizationId);
        var leads = DemoLeads.Create(organizationId, count, stages, isMember ? userId : null, trade, timeZone, DateTime.UtcNow);

        _context.Leads.AddRange(leads);
        await _context.SaveChangesAsync();

        _logger.LogInformation("Successfully seeded {Count} test leads for organization {OrganizationId}", leads.Count, organizationId);
        return leads.Count;
    }

    public async Task<int> SeedDefaultStagesAsync(Guid organizationId)
    {
        _logger.LogInformation("Seeding default stages for organization {OrganizationId}", organizationId);

        var existingCount = await _context.Stages
            .IgnoreQueryFilters()
            .CountAsync(s => s.OrganizationId == organizationId);
        if (existingCount > 0)
        {
            _logger.LogInformation("Organization {OrganizationId} already has {Count} stages", organizationId, existingCount);
            return existingCount;
        }

        var defaultStages = new[]
        {
            new Stage
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                Name = "Nouveau",
                Description = "Lead nouvellement créé",
                Color = "#3B82F6",
                Order = 1,
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new Stage
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                Name = "Qualifié",
                Description = "Lead qualifié et intéressé",
                Color = "#10B981",
                Order = 2,
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new Stage
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                Name = "Proposition",
                Description = "Proposition envoyée",
                Color = "#F59E0B",
                Order = 3,
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new Stage
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                Name = "Négociation",
                Description = "En cours de négociation",
                Color = "#8B5CF6",
                Order = 4,
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new Stage
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                Name = "Fermé - Gagné",
                Description = "Deal conclu avec succès",
                Color = "#059669",
                Order = 5,
                IsActive = true,
                IsWonStage = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new Stage
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                Name = "Fermé - Perdu",
                Description = "Deal perdu",
                Color = "#DC2626",
                Order = 6,
                IsActive = true,
                IsLostStage = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            }
        };

        _context.Stages.AddRange(defaultStages);
        await _context.SaveChangesAsync();

        _logger.LogInformation("Successfully seeded {Count} default stages for organization {OrganizationId}", defaultStages.Length, organizationId);
        return defaultStages.Length;
    }

    public async Task<int> SeedTestUsersAsync(Guid organizationId)
    {
        _logger.LogInformation("Seeding test users for organization {OrganizationId}", organizationId);

        var testUsers = new[]
        {
            new User
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                FirstName = "Marie-Ève",
                LastName = "Gagnon",
                Email = "marie-eve.gagnon@example.com",
                PhoneNumber = "+15145550181",
                JobTitle = "Estimatrice",
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new User
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                FirstName = "Patrick",
                LastName = "Bouchard",
                Email = "patrick.bouchard@example.com",
                PhoneNumber = "+14505550182",
                JobTitle = "Chef d'équipe",
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new User
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                FirstName = "Sonia",
                LastName = "Lavoie",
                Email = "sonia.lavoie@example.com",
                PhoneNumber = "+14385550183",
                JobTitle = "Adjointe administrative",
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            }
        };

        var existingEmails = await _context.BusinessUsers
            .IgnoreQueryFilters()
            .Where(u => u.OrganizationId == organizationId)
            .Select(u => u.Email)
            .ToListAsync();
        var newUsers = testUsers.Where(u => !existingEmails.Contains(u.Email)).ToArray();
        if (newUsers.Length == 0)
        {
            return 0;
        }

        _context.BusinessUsers.AddRange(newUsers);
        await _context.SaveChangesAsync();

        _logger.LogInformation("Successfully seeded {Count} test users for organization {OrganizationId}", newUsers.Length, organizationId);
        return newUsers.Length;
    }
}
