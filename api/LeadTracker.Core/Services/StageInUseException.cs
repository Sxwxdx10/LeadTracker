namespace LeadTracker.Core.Services;

/// <summary>
/// The stage cannot be deleted: its leads have nowhere else to go.
/// </summary>
public class StageInUseException : InvalidOperationException
{
    public StageInUseException(string message) : base(message)
    {
    }
}
