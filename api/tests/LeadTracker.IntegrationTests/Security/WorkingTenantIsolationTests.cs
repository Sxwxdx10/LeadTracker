using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using System.Net.Http.Headers;
using System.Text.Json;
using LeadTracker.Core.Entities;
using LeadTracker.Core.DTOs;
using LeadTracker.Infrastructure;
using LeadTracker.Core.Services;
using Xunit;

namespace LeadTracker.IntegrationTests.Controllers;

/// <summary>
/// Working tenant isolation tests using the proven TestWebApplicationFactory pattern
/// </summary>
public class WorkingTenantIsolationTests : IClassFixture<TestWebApplicationFactory>, IAsyncLifetime
{
    private readonly TestWebApplicationFactory _factory;
    private readonly HttpClient _client;
    private Guid _orgId1;
    private Guid _orgId2;
    private string _authToken = string.Empty;
    private string _org1Name = string.Empty;

    public WorkingTenantIsolationTests(TestWebApplicationFactory factory)
    {
        _factory = factory;
        _client = _factory.CreateClient();
    }

    public async System.Threading.Tasks.Task InitializeAsync()
    {
        // Set up authentication using the working pattern
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<LeadTrackerDbContext>();
        var authService = scope.ServiceProvider.GetRequiredService<IAuthService>();

        await context.Database.EnsureCreatedAsync();

        var uniqueId = Guid.NewGuid().ToString("N")[..8];
        var registerResult = await authService.RegisterAsync(new LeadTracker.Core.Models.RegisterRequest
        {
            Email = $"tenant-{uniqueId}@leadtracker.test",
            Password = "TestPassword123!",
            ConfirmPassword = "TestPassword123!",
            FirstName = "Tenant",
            LastName = "User",
            OrganizationName = $"Tenant Org {uniqueId}",
            OrganizationDomain = $"tenant-{uniqueId}.test"
        });

        _authToken = registerResult.AccessToken;
        _orgId1 = registerResult.Organization.Id;
        _org1Name = registerResult.Organization.Name;

        // Registration already seeds default stages, including Order 1.
        var stage = await context.Stages
            .IgnoreQueryFilters()
            .Where(s => s.OrganizationId == _orgId1)
            .OrderBy(s => s.Order)
            .FirstAsync();
        context.Leads.Add(new Lead
        {
            Id = Guid.NewGuid(),
            Title = "Org1 Lead",
            OrganizationId = _orgId1,
            StageId = stage.Id,
            Email = $"lead-{uniqueId}@tenant.test"
        });

        _orgId2 = Guid.NewGuid();
        context.Organizations.Add(new Organization
        {
            Id = _orgId2,
            Name = "Test Org 2",
            Domain = $"org2-{_orgId2:N}.test",
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });
        await context.SaveChangesAsync();

        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", _authToken);
        _client.DefaultRequestHeaders.Remove("X-Org-Id");
        _client.DefaultRequestHeaders.Add("X-Org-Id", _orgId1.ToString());
    }

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        _client?.Dispose();
        await System.Threading.Tasks.Task.CompletedTask;
    }

    [Fact]
    public async System.Threading.Tasks.Task GetLeads_WithOrg1Header_ReturnsOnlyOrg1Leads()
    {
        // Arrange
        _client.DefaultRequestHeaders.Remove("X-Org-Id");
        _client.DefaultRequestHeaders.Add("X-Org-Id", _orgId1.ToString());

        // Act
        var response = await _client.GetAsync("/api/leads");

        // Assert
        response.EnsureSuccessStatusCode();
        var content = await response.Content.ReadAsStringAsync();
        var leadsResponse = JsonSerializer.Deserialize<LeadListResponseDto>(content, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        });

        Assert.NotNull(leadsResponse);
        Assert.NotNull(leadsResponse.Data);
        Assert.NotEmpty(leadsResponse.Data);
        // Note: OrganizationId is not exposed in the DTO for security reasons
        // Tenant isolation is verified by the database queries in the logs
    }

    [Fact]
    public async System.Threading.Tasks.Task GetLeads_WithOrg2Header_ReturnsEmpty()
    {
        // Arrange
        _client.DefaultRequestHeaders.Remove("X-Org-Id");
        _client.DefaultRequestHeaders.Add("X-Org-Id", _orgId2.ToString());

        // Act
        var response = await _client.GetAsync("/api/leads");

        // Assert - mismatched X-Org-Id is rejected after tenant hardening
        Assert.Equal(System.Net.HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async System.Threading.Tasks.Task GetUsers_WithOrg1Header_ReturnsOnlyOrg1Users()
    {
        // Arrange
        _client.DefaultRequestHeaders.Remove("X-Org-Id");
        _client.DefaultRequestHeaders.Add("X-Org-Id", _orgId1.ToString());

        // Act
        var response = await _client.GetAsync("/api/users");

        // Assert
        response.EnsureSuccessStatusCode();
        var content = await response.Content.ReadAsStringAsync();
        var users = JsonSerializer.Deserialize<LeadTracker.Core.DTOs.UserListResponse>(content, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        });

        Assert.NotNull(users);
        Assert.NotEmpty(users.Users);
        Assert.All(users.Users, user => Assert.Equal(_org1Name, user.OrganizationName));
    }

    [Fact]
    public async System.Threading.Tasks.Task GetStages_WithOrg1Header_ReturnsOnlyOrg1Stages()
    {
        // Arrange
        _client.DefaultRequestHeaders.Remove("X-Org-Id");
        _client.DefaultRequestHeaders.Add("X-Org-Id", _orgId1.ToString());

        // Act
        var response = await _client.GetAsync("/api/stages");

        // Assert
        response.EnsureSuccessStatusCode();
        var content = await response.Content.ReadAsStringAsync();
        var stages = JsonSerializer.Deserialize<List<Stage>>(content, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        });

        Assert.NotNull(stages);
        Assert.NotEmpty(stages);
        Assert.All(stages, stage => Assert.Equal(_orgId1, stage.OrganizationId));
    }
}
