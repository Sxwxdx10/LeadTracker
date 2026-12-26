using System.Text;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Allowlist and content validation for uploaded attachments.
/// </summary>
public static class AttachmentFileValidator
{
    public const long MaxFileSizeBytes = 10 * 1024 * 1024;

    private static readonly Dictionary<string, string[]> AllowedTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = new[] { "application/pdf" },
        [".png"] = new[] { "image/png" },
        [".jpg"] = new[] { "image/jpeg" },
        [".jpeg"] = new[] { "image/jpeg" },
        [".gif"] = new[] { "image/gif" },
        [".webp"] = new[] { "image/webp" },
        [".txt"] = new[] { "text/plain" },
        [".csv"] = new[] { "text/csv", "application/csv", "text/plain" },
        [".doc"] = new[] { "application/msword" },
        [".docx"] = new[] { "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
        [".xls"] = new[] { "application/vnd.ms-excel" },
        [".xlsx"] = new[] { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        [".ppt"] = new[] { "application/vnd.ms-powerpoint" },
        [".pptx"] = new[] { "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
        [".webm"] = new[] { "audio/webm", "video/webm" }, // A browser does not know that a .webm file has no image
        [".m4a"] = new[] { "audio/mp4", "audio/m4a", "audio/x-m4a" },
        [".ogg"] = new[] { "audio/ogg", "video/ogg" },
        [".mp3"] = new[] { "audio/mpeg", "audio/mp3" },
        [".wav"] = new[] { "audio/wav", "audio/x-wav", "audio/wave" }
    };

    public static string SanitizeFileName(string? fileName)
    {
        var rawName = (fileName ?? string.Empty).Replace('\\', '/');
        var name = Path.GetFileName(rawName).Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            throw new ArgumentException("File name is required");
        }

        foreach (var invalid in Path.GetInvalidFileNameChars())
        {
            name = name.Replace(invalid, '_');
        }

        // "Acme Inc..png" keeps its extension, and so does a name that is too long: without it, the type is refused.
        name = string.Join('.', name.Replace("/", "_").Replace("\\", "_").Split('.', StringSplitOptions.RemoveEmptyEntries));
        if (name.Length == 0)
        {
            throw new ArgumentException("File name is required");
        }

        var extension = Path.GetExtension(name);
        return name.Length <= 200 ? name : extension.Length < 20 ? name[..(200 - extension.Length)] + extension : name[..200];
    }

    public static string ValidateAndGetContentType(string fileName, string? declaredContentType, ReadOnlySpan<byte> content)
    {
        var extension = Path.GetExtension(fileName);
        if (string.IsNullOrEmpty(extension) || !AllowedTypes.TryGetValue(extension, out var allowedMimes))
        {
            throw new ArgumentException("File type is not allowed");
        }

        var contentType = string.IsNullOrWhiteSpace(declaredContentType)
            ? allowedMimes[0]
            : declaredContentType.Split(';')[0].Trim();

        if (!allowedMimes.Contains(contentType, StringComparer.OrdinalIgnoreCase)
            && !string.Equals(contentType, "application/octet-stream", StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("File content type is not allowed");
        }

        if (!MatchesMagicBytes(extension, content))
        {
            throw new ArgumentException("File content does not match the declared file type");
        }

        return allowedMimes[0];
    }

    public static string GetSafeDownloadContentType(string? storedContentType, string fileName)
    {
        var extension = Path.GetExtension(fileName);
        if (!string.IsNullOrEmpty(extension) && AllowedTypes.TryGetValue(extension, out var allowedMimes))
        {
            return allowedMimes[0];
        }

        if (!string.IsNullOrWhiteSpace(storedContentType)
            && AllowedTypes.Values.SelectMany(v => v).Contains(storedContentType, StringComparer.OrdinalIgnoreCase))
        {
            return storedContentType;
        }

        return "application/octet-stream";
    }

    private static bool MatchesMagicBytes(string extension, ReadOnlySpan<byte> content)
    {
        if (content.Length == 0)
        {
            return false;
        }

        return extension.ToLowerInvariant() switch
        {
            ".pdf" => StartsWith(content, "%PDF"u8),
            ".png" => content.Length >= 8 && content[0] == 0x89 && content[1] == 0x50 && content[2] == 0x4E && content[3] == 0x47,
            ".jpg" or ".jpeg" => content.Length >= 3 && content[0] == 0xFF && content[1] == 0xD8 && content[2] == 0xFF,
            ".gif" => StartsWith(content, "GIF8"u8),
            ".webp" => content.Length >= 12 && StartsWith(content, "RIFF"u8) && content[8] == (byte)'W' && content[9] == (byte)'E' && content[10] == (byte)'B' && content[11] == (byte)'P',
            ".docx" or ".xlsx" or ".pptx" => content.Length >= 2 && content[0] == (byte)'P' && content[1] == (byte)'K',
            ".doc" or ".xls" or ".ppt" => content.Length >= 8 && content[0] == 0xD0 && content[1] == 0xCF && content[2] == 0x11 && content[3] == 0xE0,
            ".txt" or ".csv" => LooksLikeText(content),
            ".webm" => content.Length >= 4 && content[0] == 0x1A && content[1] == 0x45 && content[2] == 0xDF && content[3] == 0xA3,
            ".m4a" => content.Length >= 8 && StartsWith(content[4..], "ftyp"u8),
            ".ogg" => StartsWith(content, "OggS"u8),
            ".mp3" => StartsWith(content, "ID3"u8) || (content.Length >= 2 && content[0] == 0xFF && (content[1] & 0xE0) == 0xE0),
            ".wav" => content.Length >= 12 && StartsWith(content, "RIFF"u8) && StartsWith(content[8..], "WAVE"u8),
            _ => false
        };
    }

    private static bool StartsWith(ReadOnlySpan<byte> content, ReadOnlySpan<byte> prefix)
    {
        return content.Length >= prefix.Length && content[..prefix.Length].SequenceEqual(prefix);
    }

    private static bool LooksLikeText(ReadOnlySpan<byte> content)
    {
        var sample = content.Length > 512 ? content[..512] : content;
        foreach (var b in sample)
        {
            if (b == 0)
            {
                return false;
            }
        }

        // Reject obvious binary payloads while allowing UTF-8 text.
        try
        {
            _ = Encoding.UTF8.GetString(sample);
            return true;
        }
        catch
        {
            return false;
        }
    }
}
