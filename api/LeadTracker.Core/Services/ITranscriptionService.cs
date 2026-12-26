namespace LeadTracker.Core.Services;

/// <summary>
/// Turns a voice note into text
/// </summary>
public interface ITranscriptionService
{
    /// <returns>What was said, or an empty text when nobody speaks</returns>
    /// <exception cref="ArgumentException">The file is not an accepted audio file</exception>
    /// <exception cref="TranscriptionException">The service is not set up, refused the file, or did not answer</exception>
    Task<string> TranscribeAsync(byte[] audio, string fileName, string? contentType, CancellationToken cancellationToken = default);
}

public class TranscriptionException : Exception
{
    public TranscriptionException(string message, Exception? innerException = null) : base(message, innerException)
    {
    }
}
