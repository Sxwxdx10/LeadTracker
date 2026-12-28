using LeadTracker.Api.Hubs;
using LeadTracker.Core.Services;
using Microsoft.AspNetCore.SignalR;

namespace LeadTracker.Api.Services;

public class BoardNotifier : IBoardNotifier
{
    private readonly IHubContext<KanbanHub, IKanbanClient> _hub;
    private readonly ILogger<BoardNotifier> _logger;

    public BoardNotifier(IHubContext<KanbanHub, IKanbanClient> hub, ILogger<BoardNotifier> logger)
    {
        _hub = hub;
        _logger = logger;
    }

    public void BoardChanged(Guid organizationId) => _ = SendAsync(organizationId);

    private async Task SendAsync(Guid organizationId)
    {
        try
        {
            await _hub.Clients.Group(organizationId.ToString()).BoardChanged();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not tell the boards of organization {OrganizationId} about a change", organizationId);
        }
    }
}
