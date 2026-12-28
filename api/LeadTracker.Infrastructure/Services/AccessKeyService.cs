using System.Security.Cryptography;
using System.Text;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// The keys that let a user's AI assistants in. Each user sees and deletes their own only.
/// </summary>
public class AccessKeyService
{
    /// <summary>Tells what the key is for when it is found somewhere, in a file or a message.</summary>
    public const string Prefix = "rly_";

    private static readonly TimeSpan LastUsePrecision = TimeSpan.FromMinutes(1);

    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly TimeProvider _clock;

    public AccessKeyService(LeadTrackerDbContext context, ITenantContext tenantContext, TimeProvider clock)
    {
        _context = context;
        _tenantContext = tenantContext;
        _clock = clock;
    }

    public async Task<List<AccessKeyDto>> GetMineAsync() => await Mine()
        .OrderByDescending(key => key.CreatedAt)
        .Select(key => new AccessKeyDto { Id = key.Id, Name = key.Name, Hint = key.Hint, CreatedAt = key.CreatedAt, LastUsedAt = key.LastUsedAt })
        .ToListAsync();

    public async Task<CreatedAccessKeyDto> CreateAsync(string name)
    {
        var secret = Prefix + Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
        var key = new AccessKey
        {
            OrganizationId = _tenantContext.OrganizationId ?? throw new InvalidOperationException("Organization context is not available"),
            UserId = _tenantContext.UserId ?? throw new InvalidOperationException("User context is not available"),
            Name = name.Trim(),
            KeyHash = Hash(secret),
            Hint = secret[^4..]
        };
        _context.AccessKeys.Add(key);
        await _context.SaveChangesAsync();
        return new CreatedAccessKeyDto { Id = key.Id, Name = key.Name, Hint = key.Hint, CreatedAt = key.CreatedAt, Key = secret };
    }

    public async Task<bool> DeleteAsync(Guid id) => await Mine().Where(key => key.Id == id).ExecuteDeleteAsync() > 0;

    /// <summary>
    /// Whose key it is, or null. No organization is known yet, so every organization's keys are searched.
    /// </summary>
    public async Task<User?> FindOwnerAsync(string secret)
    {
        var hash = Hash(secret);
        var key = await _context.AccessKeys.IgnoreQueryFilters().AsNoTracking()
            .Include(key => key.User)
            .FirstOrDefaultAsync(key => key.KeyHash == hash && key.User.IsActive);
        if (key == null)
        {
            return null;
        }

        var now = _clock.GetUtcNow().UtcDateTime;
        if (key.LastUsedAt == null || now - key.LastUsedAt > LastUsePrecision)
        {
            await _context.AccessKeys.IgnoreQueryFilters().Where(used => used.Id == key.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(used => used.LastUsedAt, now));
        }
        return key.User;
    }

    private IQueryable<AccessKey> Mine() => _context.AccessKeys.Where(key => key.UserId == _tenantContext.UserId);

    /// <summary>The key is random and long, so it needs no slow password hash.</summary>
    private static string Hash(string secret) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));
}
