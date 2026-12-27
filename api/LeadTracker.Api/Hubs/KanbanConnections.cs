using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;

namespace LeadTracker.Api.Hubs;

/// <summary>
/// The open live boards of each account. Access is only checked when a board connects, so the boards of someone who
/// loses it are closed here.
/// </summary>
public class KanbanConnections
{
    private readonly ConcurrentDictionary<string, HubCallerContext> _open = new();

    public void Add(HubCallerContext connection) => _open[connection.ConnectionId] = connection;

    public void Remove(HubCallerContext connection) => _open.TryRemove(connection.ConnectionId, out _);

    public void Close(Guid accountId)
    {
        foreach (var connection in _open.Values.Where(connection => connection.UserIdentifier == accountId.ToString()))
        {
            connection.Abort();
        }
    }
}
