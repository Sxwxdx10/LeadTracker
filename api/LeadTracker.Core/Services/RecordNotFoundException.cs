namespace LeadTracker.Core.Services;

/// <summary>
/// A record named in a request does not exist in the current organization. Records of other
/// organizations get the same answer, so the caller cannot learn that they exist.
/// </summary>
public class RecordNotFoundException : InvalidOperationException
{
    public RecordNotFoundException(string recordType, Guid recordId) : base($"{recordType} not found")
    {
        RecordType = recordType;
        RecordId = recordId;
    }

    public string RecordType { get; }

    /// <summary>For the log only, not part of the message sent to the caller.</summary>
    public Guid RecordId { get; }
}
