using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;

namespace LeadTracker.Infrastructure;

/// <summary>
/// Ensures EF Core does not reuse a cached model across tenant-filter configurations.
/// Query filters are compiled into the model, so filtered and unfiltered contexts
/// must not share a cache entry.
/// </summary>
public sealed class LeadTrackerModelCacheKeyFactory : IModelCacheKeyFactory
{
    public object Create(DbContext context, bool designTime)
    {
        if (context is LeadTrackerDbContext leadTrackerContext)
        {
            return (context.GetType(), leadTrackerContext.IsTenantFilteringDisabled, designTime);
        }

        return (context.GetType(), designTime);
    }
}
