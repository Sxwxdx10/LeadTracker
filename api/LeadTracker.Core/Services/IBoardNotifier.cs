namespace LeadTracker.Core.Services;

/// <summary>Tells the open boards of an organization that something on them has changed.</summary>
public interface IBoardNotifier
{
    /// <summary>Never waits for the boards, and never fails the change that was just saved.</summary>
    void BoardChanged(Guid organizationId);
}
