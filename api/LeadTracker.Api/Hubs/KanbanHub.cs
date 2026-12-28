using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using LeadTracker.Core.DTOs;

namespace LeadTracker.Api.Hubs;

public interface IKanbanClient
{
    /// <summary>A lead, a stage or a task has changed: the board loads its data again.</summary>
    Task BoardChanged();
    Task LeadMoved(KanbanLeadDto lead);
    Task LeadUpdated(KanbanLeadDto lead);
    Task StageCreated(KanbanColumnDto stage);
    Task StageUpdated(KanbanColumnDto stage);
    Task StageDeleted(string stageId);
    Task StagesReordered(List<KanbanColumnDto> stages);
    Task MetricsUpdated(KanbanMetricsDto metrics);
}

[Authorize]
public class KanbanHub : Hub<IKanbanClient>
{
    private readonly ILogger<KanbanHub> _logger;
    private readonly KanbanConnections _connections;

    public KanbanHub(ILogger<KanbanHub> logger, KanbanConnections connections)
    {
        _connections = connections;
        _logger = logger;
    }

    public async Task JoinKanbanRoom(string? tenantId = null)
    {
        var orgId = GetAuthenticatedOrganizationId();
        if (orgId == null)
        {
            throw new HubException("Organization context is required");
        }

        if (!string.IsNullOrEmpty(tenantId) && !string.Equals(tenantId, orgId, StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogWarning("Rejected Kanban room join for mismatched tenant. User {UserId}", Context.UserIdentifier);
            throw new HubException("Cannot join another organization's Kanban room");
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, orgId);
        _logger.LogInformation("User {UserId} joined Kanban room for their organization", Context.UserIdentifier);
    }

    public async Task LeaveKanbanRoom(string? tenantId = null)
    {
        var orgId = GetAuthenticatedOrganizationId();
        if (orgId == null)
        {
            return;
        }

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, orgId);
        _logger.LogInformation("User {UserId} left Kanban room for their organization", Context.UserIdentifier);
    }

    public override async Task OnConnectedAsync()
    {
        _connections.Add(Context);
        var orgId = GetAuthenticatedOrganizationId();
        if (orgId != null)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, orgId);
        }

        _logger.LogInformation("User {UserId} connected to Kanban hub", Context.UserIdentifier);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        _connections.Remove(Context);
        _logger.LogInformation("User {UserId} disconnected from Kanban hub", Context.UserIdentifier);
        await base.OnDisconnectedAsync(exception);
    }

    private string? GetAuthenticatedOrganizationId()
    {
        return Context.User?.FindFirst("org_id")?.Value;
    }
}
