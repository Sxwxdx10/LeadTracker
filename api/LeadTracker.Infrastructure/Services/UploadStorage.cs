using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// The folder that holds every uploaded file, set by <c>FileStorage:LocalPath</c>. The database
/// keeps paths relative to it, so the folder can move without changing the stored records.
/// </summary>
public class UploadStorage
{
    /// <summary>Logos are stored in the database as an address that starts with this.</summary>
    public const string UrlPrefix = "/uploads/";

    private readonly ILogger<UploadStorage> _logger;

    public UploadStorage(IConfiguration configuration, ILogger<UploadStorage> logger)
    {
        var folder = configuration["FileStorage:LocalPath"];
        Root = Path.GetFullPath(string.IsNullOrWhiteSpace(folder) ? "uploads" : folder);
        _logger = logger;
    }

    public string Root { get; }

    /// <summary>Attachments stored before the folder was a setting have a full path, which is kept.</summary>
    public string GetFullPath(string storedPath) => Path.GetFullPath(Path.Combine(Root,
        storedPath.StartsWith(UrlPrefix, StringComparison.Ordinal) ? storedPath[UrlPrefix.Length..] : storedPath));

    public async Task SaveAsync(string storedPath, Stream content)
    {
        var path = GetFullPath(storedPath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await using var file = new FileStream(path, FileMode.Create);
        await content.CopyToAsync(file);
    }

    /// <summary>
    /// The record is already gone when its file is deleted, so a failure is logged and not thrown.
    /// </summary>
    public void Delete(string storedPath)
    {
        try
        {
            File.Delete(GetFullPath(storedPath));
        }
        catch (DirectoryNotFoundException)
        {
            // Nothing to delete.
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to delete uploaded file {StoredPath}", storedPath);
        }
    }
}
