using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using LeadTracker.Core.Entities;
using LeadTracker.Infrastructure.Services;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

public class AccountDeletionTests : TwoOrganizationsTest
{
    public AccountDeletionTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task AMember_LeavesNoPersonalDataAndNoSession()
    {
        var password = await Fixture.SetPasswordAsync(First.Member);
        await ChangeAsync(async context =>
        {
            var user = await context.BusinessUsers.SingleAsync(u => u.Id == First.Member.BusinessUser.Id);
            (user.PhoneNumber, user.JobTitle) = ("514 555-0100", "Sales");
            context.UserInvitations.Add(new UserInvitation
            {
                OrganizationId = First.Id, Email = user.Email, FirstName = user.FirstName, LastName = user.LastName, IsAccepted = true,
                InvitationToken = $"{Guid.NewGuid()}", InvitedByUserId = First.Admin.Account.Id, AcceptedUserId = First.Member.Account.Id
            });
            await context.SaveChangesAsync();
        });

        var answer = await DeleteAccountAsync(First.Member, password);

        answer.StatusCode.Should().Be(HttpStatusCode.NoContent);
        answer.Headers.GetValues("Set-Cookie").Should().ContainSingle().Which.Should().StartWith("refreshToken=;");
        await using var context = Fixture.CreateUnfilteredContext();
        var left = await context.BusinessUsers.SingleAsync(u => u.Id == First.Member.BusinessUser.Id);
        left.FullName.Should().Be("Compte supprimé");
        left.Email.Should().EndWith("@deleted.invalid");
        left.Should().BeEquivalentTo(new { PhoneNumber = (string?)null, JobTitle = (string?)null, IsActive = false, IdentityUserId = (Guid?)null });
        (await context.Users.AnyAsync(u => u.Id == First.Member.Account.Id)).Should().BeFalse();
        (await context.UserRoles.AnyAsync(r => r.UserId == First.Member.Account.Id)).Should().BeFalse();
        (await context.RefreshTokens.AnyAsync(t => t.UserId == First.Member.Account.Id)).Should().BeFalse();
        (await context.Notifications.AnyAsync(n => n.UserId == left.Id)).Should().BeFalse();
        (await context.AccessKeys.AnyAsync(k => k.UserId == left.Id)).Should().BeFalse();
        (await context.UserInvitations.AnyAsync(i => i.Email == First.Member.Account.Email)).Should().BeFalse();

        using var client = Fixture.CreateClient(First.Member);
        (await client.GetAsync("/api/leads")).StatusCode.Should().Be(HttpStatusCode.Unauthorized, "the access token outlives the account");
    }

    [Fact]
    public async Task AMember_LeavesTheirWorkToTheOrganization()
    {
        var password = await Fixture.SetPasswordAsync(First.Member);
        var member = First.Member.BusinessUser.Id;
        var admin = First.Admin.BusinessUser.Id;
        var inProgress = new[] { "Open", "Qualified", "InProgress" };
        Guid wonLead = Guid.NewGuid(), planned = Guid.NewGuid(), done = Guid.NewGuid(), doneTask = Guid.NewGuid(), repeatingTask = Guid.NewGuid(), privateFilter = Guid.NewGuid();
        await ChangeAsync(async context =>
        {
            context.Leads.Add(new Lead { Id = wonLead, OrganizationId = First.Id, Title = "Won", Status = "Won", StageId = First.Stage.Id, AssignedUserId = member });
            context.Leads.AddRange(inProgress.Select(status =>
                new Lead { OrganizationId = First.Id, Title = $"Lead {status}", Status = status, StageId = First.Stage.Id, AssignedUserId = member }));
            context.Activities.AddRange(
                new Activity { Id = planned, OrganizationId = First.Id, Type = "Call", Title = "Planned", Status = "Planned", LeadId = First.Lead.Id, UserId = member },
                new Activity { Id = done, OrganizationId = First.Id, Type = "Call", Title = "Done", Status = "Completed", LeadId = First.Lead.Id, UserId = member });
            context.Tasks.AddRange(
                new Core.Entities.Task { Id = doneTask, OrganizationId = First.Id, Title = "Done", Status = "Completed", DueDate = DateTime.UtcNow, AssignedUserId = member },
                new Core.Entities.Task { Id = repeatingTask, OrganizationId = First.Id, Title = "Repeats", Status = "Completed", IsRecurring = true, DueDate = DateTime.UtcNow, AssignedUserId = member });
            context.SavedSearchFilters.Add(new SavedSearchFilter
            {
                Id = privateFilter, OrganizationId = First.Id, Name = "Private", SearchCriteriaJson = "{}", LastUsedAt = DateTime.UtcNow, CreatedByUserId = First.Member.Account.Id
            });
            await context.SaveChangesAsync();
            await context.UserInvitations.Where(i => i.Id == First.Invitation.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(i => i.InvitedByUserId, First.Member.Account.Id));
        });

        (await DeleteAccountAsync(First.Member, password)).StatusCode.Should().Be(HttpStatusCode.NoContent);

        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Leads.SingleAsync(l => l.Id == First.Lead.Id)).AssignedUserId.Should().Be(admin, "it is still open");
        (await context.Leads.Where(l => l.OrganizationId == First.Id && l.Title.StartsWith("Lead ") && l.AssignedUserId == admin).Select(l => l.Status).ToListAsync())
            .Should().Contain(inProgress, "they are in progress");
        (await context.Activities.SingleAsync(a => a.Id == planned)).UserId.Should().Be(admin, "it is still to do");
        (await context.Activities.SingleAsync(a => a.Id == done)).UserId.Should().Be(member);
        (await context.Leads.SingleAsync(l => l.Id == wonLead)).AssignedUserId.Should().Be(member, "the reports count who won it");
        (await context.Tasks.SingleAsync(t => t.Id == First.Task.Id)).AssignedUserId.Should().Be(admin, "it is still to do");
        (await context.Tasks.SingleAsync(t => t.Id == repeatingTask)).AssignedUserId.Should().Be(admin, "it creates the next ones");
        (await context.Tasks.SingleAsync(t => t.Id == doneTask)).AssignedUserId.Should().Be(member);
        (await context.Comments.SingleAsync(c => c.Id == First.Comment.Id)).UserId.Should().Be(member);
        (await context.Attachments.AnyAsync(a => a.Id == First.Attachment.Id)).Should().BeTrue();
        (await context.SavedSearchFilters.SingleAsync(f => f.Id == First.SavedSearchFilter.Id)).CreatedByUserId.Should().Be(First.Admin.Account.Id, "it is shared");
        (await context.SavedSearchFilters.AnyAsync(f => f.Id == privateFilter)).Should().BeFalse();
        (await context.UserInvitations.SingleAsync(i => i.Id == First.Invitation.Id)).InvitedByUserId.Should().Be(First.Admin.Account.Id);
    }

    [Fact]
    public async Task ADeletedAccount_IsNoLongerInTheLists_AndItsEmailCanBeInvitedAgain()
    {
        var password = await Fixture.SetPasswordAsync(First.Member);
        (await DeleteAccountAsync(First.Member, password)).StatusCode.Should().Be(HttpStatusCode.NoContent);

        using var client = Fixture.CreateClient(First.Admin);
        var list = (await client.GetFromJsonAsync<JsonObject>("/api/users"))!;
        list["totalCount"]!.GetValue<int>().Should().Be(1);
        list["users"]!.AsArray().Should().ContainSingle().Which!["id"]!.GetValue<Guid>().Should().Be(First.Admin.BusinessUser.Id);
        (await client.GetFromJsonAsync<JsonArray>("/api/users/simple")).Should().ContainSingle();
        (await client.PutAsJsonAsync($"/api/users/{First.Member.BusinessUser.Id}/status", new { isActive = true })).StatusCode
            .Should().Be(HttpStatusCode.NotFound, "it can't be brought back");
        var invited = await client.PostAsJsonAsync("/api/users/invite", new { email = First.Member.Account.Email, firstName = "New", lastName = "Person", role = "User" });
        invited.StatusCode.Should().Be(HttpStatusCode.OK, await invited.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task AWrongPassword_ChangesNothing()
    {
        await Fixture.SetPasswordAsync(First.Member);
        await Fixture.SetPasswordAsync(First.Admin);

        await ShouldBeRefusedAsync(await DeleteAccountAsync(First.Member, "Wrong123!"), HttpStatusCode.BadRequest, "wrongPassword");
        await ShouldBeRefusedAsync(await DeleteAsync(First.Admin, "organization", new { password = "Wrong123!" }), HttpStatusCode.BadRequest, "wrongPassword");
        (await DeleteAsync(First.Admin, "organization", new { })).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Users.CountAsync(u => u.OrganizationId == First.Id)).Should().Be(2);
    }

    [Fact]
    public async Task WrongPasswords_LockTheAccountLikeTheSignInDoes()
    {
        var password = await Fixture.SetPasswordAsync(First.Member);
        for (var attempt = 1; attempt < 5; attempt++)
        {
            await ShouldBeRefusedAsync(await DeleteAccountAsync(First.Member, "Wrong123!"), HttpStatusCode.BadRequest, "wrongPassword");
        }

        await ShouldBeRefusedAsync(await DeleteAccountAsync(First.Member, "Wrong123!"), HttpStatusCode.BadRequest, "lockedOut");
        await ShouldBeRefusedAsync(await DeleteAccountAsync(First.Member, password), HttpStatusCode.BadRequest, "lockedOut");
    }

    [Fact]
    public async Task AMember_WithoutAnyAdminLeft_IsToldSo()
    {
        var password = await Fixture.SetPasswordAsync(First.Member);
        await ChangeAsync(context => context.BusinessUsers.Where(u => u.Id == First.Admin.BusinessUser.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.IsActive, false)));

        await ShouldBeRefusedAsync(await DeleteAccountAsync(First.Member, password), HttpStatusCode.Conflict, "hasNoAdmin");
    }

    [Fact]
    public async Task ALiveBoard_IsClosedWithTheAccount()
    {
        var password = await Fixture.SetPasswordAsync(First.Member);
        await using var board = new HubConnectionBuilder().WithUrl("http://localhost/kanbanhub", options =>
        {
            options.Transports = HttpTransportType.LongPolling;
            options.HttpMessageHandlerFactory = _ => Fixture.CreateHandler();
            options.AccessTokenProvider = () => Task.FromResult<string?>(First.Member.AccessToken);
        }).Build();
        var closed = new TaskCompletionSource();
        board.Closed += _ =>
        {
            closed.SetResult();
            return Task.CompletedTask;
        };
        await board.StartAsync();
        await board.InvokeAsync("JoinKanbanRoom", First.Id.ToString());

        (await DeleteAccountAsync(First.Member, password)).StatusCode.Should().Be(HttpStatusCode.NoContent);

        await closed.Task.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task TheOnlyAdmin_FirstNamesAnother()
    {
        var password = await Fixture.SetPasswordAsync(First.Admin);

        await ShouldBeRefusedAsync(await DeleteAccountAsync(First.Admin, password, deleteOrganization: true), HttpStatusCode.Conflict, "needsAnotherAdmin");

        using var client = Fixture.CreateClient(First.Admin);
        (await client.PutAsJsonAsync($"/api/users/{First.Member.BusinessUser.Id}/roles", new { roles = new[] { "Admin" } })).StatusCode.Should().Be(HttpStatusCode.OK);
        (await DeleteAccountAsync(First.Admin, password)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        await using var context = Fixture.CreateUnfilteredContext();
        (await context.Organizations.AnyAsync(o => o.Id == First.Id)).Should().BeTrue();
    }

    [Fact]
    public async Task TwoAdminsWhoLeaveAtOnce_DoNotLeaveTheOrganizationWithoutAny()
    {
        var passwords = new[] { await Fixture.SetPasswordAsync(First.Admin), await Fixture.SetPasswordAsync(First.Member) };
        using var client = Fixture.CreateClient(First.Admin);
        await client.PutAsJsonAsync($"/api/users/{First.Member.BusinessUser.Id}/roles", new { roles = new[] { "Admin" } });

        var answers = new HttpResponseMessage[2];
        await RunDuringAChangeAsync(
            context => context.LockOrganizationAsync(First.Id), // Both are under way before either one can finish
            async () => answers[0] = await DeleteAccountAsync(First.Admin, passwords[0]),
            async () => answers[1] = await DeleteAccountAsync(First.Member, passwords[1]));

        answers.Select(answer => answer.StatusCode).Should().BeEquivalentTo(new[] { HttpStatusCode.NoContent, HttpStatusCode.Conflict });
    }

    [Fact]
    public async Task AnAccount_DeletedTwiceAtOnce_IsDeletedOnce()
    {
        var password = await Fixture.SetPasswordAsync(First.Member);

        var answers = new HttpResponseMessage[2];
        await RunDuringAChangeAsync(
            context => context.LockOrganizationAsync(First.Id),
            async () => answers[0] = await DeleteAccountAsync(First.Member, password),
            async () => answers[1] = await DeleteAccountAsync(First.Member, password));

        answers.Select(answer => answer.StatusCode).Should().BeEquivalentTo(new[] { HttpStatusCode.NoContent, HttpStatusCode.BadRequest });
    }

    [Fact]
    public async Task TheLastPerson_TakesTheOrganizationWithThem_OnceTheyAccept()
    {
        var memberPassword = await Fixture.SetPasswordAsync(First.Member);
        var password = await Fixture.SetPasswordAsync(First.Admin);
        (await DeleteAccountAsync(First.Member, memberPassword)).StatusCode.Should().Be(HttpStatusCode.NoContent);

        await ShouldBeRefusedAsync(await DeleteAccountAsync(First.Admin, password), HttpStatusCode.Conflict, "deletesOrganization");
        (await RecordsAsync(First.Id)).Should().Contain(count => count.Value > 0, "they have not accepted yet");

        (await DeleteAccountAsync(First.Admin, password, deleteOrganization: true)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await RecordsAsync(First.Id)).Should().OnlyContain(count => count.Value == 0);
    }

    [Fact]
    public async Task AnOrganization_IsDeletedWithEveryRecordAndFile()
    {
        var password = await Fixture.SetPasswordAsync(First.Admin);
        using var client = Fixture.CreateClient(First.Admin);
        (await client.PostAsync("/api/attachments", FileForm("file", "note.txt", "text/plain", (First.Lead.Id.ToString(), "leadId")))).IsSuccessStatusCode.Should().BeTrue();
        (await client.PostAsync("/api/organization/logo", FileForm("logo", "logo.png", "image/png"))).IsSuccessStatusCode.Should().BeTrue();
        Fixture.AttachmentFiles(First).Should().ContainSingle();
        await ChangeAsync(async context =>
        {
            context.Comments.Add(new Comment { OrganizationId = First.Id, Content = "Reply", LeadId = First.Lead.Id, ParentCommentId = First.Comment.Id, UserId = First.Admin.BusinessUser.Id });
            await context.SaveChangesAsync();
        });
        var others = await RecordsAsync(Second.Id);
        (await RecordsAsync(First.Id)).Should().OnlyContain(count => count.Value > 0, "the test must cover every kind of record");

        (await DeleteAsync(First.Admin, "organization", new { password })).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await RecordsAsync(First.Id)).Should().OnlyContain(count => count.Value == 0);
        Fixture.AttachmentFiles(First).Should().BeEmpty();
        Directory.GetFiles(Path.Combine(Fixture.UploadFolder, "organizations", First.Id.ToString())).Should().BeEmpty();
        (await RecordsAsync(Second.Id)).Should().Equal(others);
        (await client.GetAsync("/api/leads")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task AMember_CannotDeleteTheOrganization()
    {
        var password = await Fixture.SetPasswordAsync(First.Member);

        (await DeleteAsync(First.Member, "organization", new { password })).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    private Task<HttpResponseMessage> DeleteAccountAsync(SeededUser user, string password, bool deleteOrganization = false) =>
        DeleteAsync(user, "users/me", new { password, deleteOrganization });

    private async Task<HttpResponseMessage> DeleteAsync(SeededUser user, string route, object body)
    {
        using var client = Fixture.CreateClient(user);
        return await client.SendAsync(new HttpRequestMessage(HttpMethod.Delete, $"/api/{route}") { Content = JsonContent.Create(body) });
    }

    private static async Task ShouldBeRefusedAsync(HttpResponseMessage answer, HttpStatusCode status, string code)
    {
        answer.StatusCode.Should().Be(status);
        (await answer.Content.ReadFromJsonAsync<JsonObject>())!["code"]!.GetValue<string>().Should().Be(code);
    }

    private static MultipartFormDataContent FileForm(string field, string name, string type, params (string Value, string Name)[] values)
    {
        var file = new ByteArrayContent("Content"u8.ToArray());
        file.Headers.ContentType = new MediaTypeHeaderValue(type);
        var form = new MultipartFormDataContent { { file, field, name } };
        foreach (var (value, key) in values)
        {
            form.Add(new StringContent(value), key);
        }
        return form;
    }

    /// <summary>How many records of each kind the organization has. A new kind is counted without a change here.</summary>
    private async Task<Dictionary<string, int>> RecordsAsync(Guid organizationId)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        var counts = new Dictionary<string, int>
        {
            ["Organization"] = await context.Organizations.CountAsync(o => o.Id == organizationId),
            ["Session"] = await context.RefreshTokens.CountAsync(t => t.User.OrganizationId == organizationId)
        };
        foreach (var table in context.Model.GetEntityTypes().Where(type => type.FindProperty("OrganizationId") != null).Select(type => type.GetTableName()!))
        {
            counts[table] = await context.Database
                .SqlQueryRaw<int>($"SELECT count(*)::int AS \"Value\" FROM \"{table}\" WHERE \"OrganizationId\" = {{0}}", organizationId).SingleAsync();
        }
        return counts;
    }
}
