using Hangfire;
using Hangfire.Common;
using Hangfire.States;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// A job the API asked Hangfire to run, with its latest state
/// (<see cref="ScheduledState"/> for a later run, <see cref="EnqueuedState"/> for an immediate one).
/// </summary>
public sealed record RecordedJob(string Id, Job Job, IState State);

/// <summary>
/// Stands in for Hangfire: keeps every job the API creates and runs none of them.
/// </summary>
public sealed class RecordingBackgroundJobClient : IBackgroundJobClient
{
    private readonly object _sync = new();
    private readonly List<RecordedJob> _jobs = new();

    public IReadOnlyList<RecordedJob> Jobs
    {
        get
        {
            lock (_sync)
            {
                return _jobs.ToList();
            }
        }
    }

    /// <summary>Hangfire's database can't be reached: no job can be added.</summary>
    public bool IsDown { get; set; }

    public string Create(Job job, IState state)
    {
        if (IsDown)
        {
            throw new BackgroundJobClientException("The job could not be stored", new TimeoutException());
        }

        lock (_sync)
        {
            var id = Guid.NewGuid().ToString("N");
            _jobs.Add(new RecordedJob(id, job, state));
            return id;
        }
    }

    public bool ChangeState(string jobId, IState state, string? expectedState)
    {
        lock (_sync)
        {
            var index = _jobs.FindIndex(recorded => recorded.Id == jobId);
            if (index < 0 || (expectedState != null && _jobs[index].State.Name != expectedState))
            {
                return false;
            }

            _jobs[index] = _jobs[index] with { State = state };
            return true;
        }
    }

    public void Clear()
    {
        lock (_sync)
        {
            _jobs.Clear();
            IsDown = false;
        }
    }
}
