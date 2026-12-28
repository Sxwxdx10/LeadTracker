using System.Data.Common;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.Infrastructure.Data;

/// <summary>
/// The board, the forms, the import, the tasks and the assistants all change what a board shows, so its changes are
/// announced here. A change is announced once it is committed: a board that reloads sooner would not see it.
/// One instance belongs to one context.
/// </summary>
public class BoardChangeInterceptor : ISaveChangesInterceptor, IDbTransactionInterceptor
{
    private readonly IBoardNotifier _notifier;
    private readonly HashSet<Guid> _changed = new();

    public BoardChangeInterceptor(IBoardNotifier notifier)
    {
        _notifier = notifier;
    }

    public InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Collect(eventData.Context);
        return result;
    }

    public ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Collect(eventData.Context);
        return new(result);
    }

    public int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        AnnounceUnlessInTransaction(eventData.Context);
        return result;
    }

    public ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result, CancellationToken cancellationToken = default)
    {
        AnnounceUnlessInTransaction(eventData.Context);
        return new(result);
    }

    public void TransactionCommitted(DbTransaction transaction, TransactionEndEventData eventData) => Announce();

    public Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
    {
        Announce();
        return Task.CompletedTask;
    }

    public void TransactionRolledBack(DbTransaction transaction, TransactionEndEventData eventData) => _changed.Clear();

    public Task TransactionRolledBackAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
    {
        _changed.Clear();
        return Task.CompletedTask;
    }

    private void Collect(DbContext? context)
    {
        if (context == null)
        {
            return;
        }

        foreach (var entry in context.ChangeTracker.Entries<TenantEntity>())
        {
            // A card also shows the tasks of its lead
            if (entry.Entity is Lead or Stage or Core.Entities.Task &&
                entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            {
                _changed.Add(entry.Entity.OrganizationId);
            }
        }
    }

    private void AnnounceUnlessInTransaction(DbContext? context)
    {
        if (context?.Database.CurrentTransaction == null)
        {
            Announce();
        }
    }

    private void Announce()
    {
        foreach (var organizationId in _changed)
        {
            _notifier.BoardChanged(organizationId);
        }
        _changed.Clear();
    }
}
