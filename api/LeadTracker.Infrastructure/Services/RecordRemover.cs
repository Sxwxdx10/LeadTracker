using LeadTracker.Core.Entities;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Deletes a record together with the uploaded files of every attachment that goes with it.
/// </summary>
public class RecordRemover
{
    private readonly LeadTrackerDbContext _context;
    private readonly UploadStorage _storage;

    public RecordRemover(LeadTrackerDbContext context, UploadStorage storage)
    {
        _context = context;
        _storage = storage;
    }

    /// <summary>
    /// The database deletes what hangs below the record (a lead's tasks, their comments and so on),
    /// so the attachments that went with it are the ones missing afterwards. Files are deleted last:
    /// when the database refuses, none is lost.
    /// </summary>
    public async System.Threading.Tasks.Task RemoveAsync<T>(T record) where T : TenantEntity
    {
        var attachments = _context.Attachments.Where(attachment => attachment.OrganizationId == record.OrganizationId);
        var before = await attachments.Select(attachment => new { attachment.Id, attachment.FilePath }).ToListAsync();

        _context.Remove(record);
        await _context.SaveChangesAsync();

        if (before.Count == 0)
        {
            return;
        }

        var remaining = (await attachments.Select(attachment => attachment.Id).ToListAsync()).ToHashSet();
        foreach (var attachment in before.Where(attachment => !remaining.Contains(attachment.Id)))
        {
            _storage.Delete(attachment.FilePath);
        }
    }
}
