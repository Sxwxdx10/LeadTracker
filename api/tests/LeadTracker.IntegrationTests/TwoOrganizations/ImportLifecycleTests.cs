using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// What an import answers, what its history says and what the database holds are the same thing.
/// </summary>
public class ImportLifecycleTests : TwoOrganizationsTest
{
    private const string SheetUrl = "https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=7";
    private const string SheetDownload = "https://docs.google.com/spreadsheets/d/sheet-1/export?format=csv&gid=7";

    public ImportLifecycleTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    // Row 4 passes every check but PostgreSQL refuses the null character.
    private string MixedRows => string.Join('\n',
        "Company,Email",
        "Before,before@example.test",
        "Unreadable,not-an-email",
        "Refused\0,refused@example.test",
        $"Known,{First.Lead.Email!.ToUpperInvariant()}",
        "Twice,BEFORE@example.test",
        "After,after@example.test");

    [Fact]
    public async Task Csv_OneBadRowFailsAlone_AndTheCountsMatchTheDatabase()
    {
        var result = await ImportAsync(MixedRows);

        result.Should().BeEquivalentTo(new { TotalProcessed = 6, SuccessCount = 2, DuplicateCount = 2, ErrorCount = 2 });
        result.Errors.Select(error => error.RowNumber).Should().Equal(3, 4);
        result.Errors[1].Error.Should().Contain("Ligne 4").And.NotContain("0x00", "the database's own message is for the logs");
        await ExpectStoredAsync(result, "Before", "After");
        await ExpectHistoryAsync(result, ImportSource.CSV, ImportStatus.PartiallyCompleted);
    }

    [Fact]
    public async Task CsvPreview_AnnouncesTheSameRows_AndStoresNothing()
    {
        var preview = await PreviewAsync(MixedRows.Replace("\0", string.Empty));

        preview.Should().BeEquivalentTo(new { TotalRows = 6, ValidRows = 5, DuplicateRows = 2 });
        preview.Warnings.Should().ContainSingle().Which.Should().StartWith("2 doublons");
        (await ImportedLeadsAsync()).Should().BeEmpty();
        (await HistoriesAsync()).Should().BeEmpty();
    }

    [Fact]
    public async Task Csv_WhenDuplicatesAreKept_EveryRowIsSaved()
    {
        var result = await ImportAsync($"Company,Email\nKnown,{First.Lead.Email}\nNew,new@example.test\nTwice,new@example.test", new { skipDuplicates = false });

        result.Should().BeEquivalentTo(new { SuccessCount = 3, DuplicateCount = 0, ErrorCount = 0 });
        await ExpectStoredAsync(result, "Known", "New", "Twice");
        await ExpectHistoryAsync(result, ImportSource.CSV, ImportStatus.Completed);
    }

    [Fact]
    public async Task Csv_WithoutAnyGoodRow_IsRecordedAsFailed()
    {
        var result = await ImportAsync("Company,Email\nAcme,not-an-email\n");

        result.Should().BeEquivalentTo(new { TotalProcessed = 1, SuccessCount = 0, ErrorCount = 1 });
        await ExpectStoredAsync(result);
        await ExpectHistoryAsync(result, ImportSource.CSV, ImportStatus.Failed);
    }

    [Theory]
    [InlineData("Titre", 101)]
    [InlineData("Source", 51)]
    [InlineData("Notes", 10001)]
    public async Task Csv_TextThatDoesNotFit_IsReported_NotCut(string column, int length)
    {
        var result = await ImportAsync($"Company;Email;{column}\nAcme;long@example.test;{new string('x', length)}");

        result.SuccessCount.Should().Be(0);
        result.Errors.Should().ContainSingle().Which.Error.Should().Contain("Ligne 2").And.Contain($"'{column}'").And.Contain($"{length - 1} caractères");
    }

    [Fact]
    public async Task Csv_WithAVeryLongFileName_IsImported()
    {
        var result = await ImportAsync("Company,Email\nAcme,new@example.test", fileName: new string('n', 300) + ".csv");

        await ExpectStoredAsync(result, "Acme");
        await ExpectHistoryAsync(result, ImportSource.CSV, ImportStatus.Completed);
    }

    [Fact]
    public async Task Csv_ThatCannotBeRead_IsRecordedAsFailed()
    {
        (await PostCsvAsync("/api/lead-import/csv", "<!DOCTYPE html>\n<html></html>")).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        (await ImportedLeadsAsync()).Should().BeEmpty();
        (await HistoriesAsync()).Should().ContainSingle().Which.Should().BeEquivalentTo(new { Status = ImportStatus.Failed, SuccessCount = 0 });
    }

    [Fact]
    public async Task Csv_WhenTheDatabaseConnectionIsLostHalfway_NothingIsSaved_AndTheHistorySaysSo()
    {
        await using var database = Fixture.CreateUnfilteredContext();
        await database.Database.ExecuteSqlRawAsync("""
            CREATE FUNCTION lose_connection() RETURNS trigger AS $$ BEGIN PERFORM pg_terminate_backend(pg_backend_pid()); RETURN NEW; END $$ LANGUAGE plpgsql;
            CREATE TRIGGER lose_connection BEFORE INSERT ON "Leads" FOR EACH ROW WHEN (NEW."Company" = 'Outage') EXECUTE FUNCTION lose_connection();
            """);
        try
        {
            var answer = await PostCsvAsync("/api/lead-import/csv", "Company,Email\nBefore,before@example.test\nOutage,outage@example.test\nAfter,after@example.test",
                new { nextStep = new { title = "Call {lead}", type = "Call", dueDate = "2027-05-04T14:00:00Z", assignedUserId = First.Admin.BusinessUser.Id } });
            answer.StatusCode.Should().Be(HttpStatusCode.InternalServerError);
        }
        finally
        {
            await database.Database.ExecuteSqlRawAsync("""DROP TRIGGER lose_connection ON "Leads"; DROP FUNCTION lose_connection();""");
        }

        (await ImportedLeadsAsync()).Should().BeEmpty("the user can import the same file again");
        Fixture.Jobs.Jobs.Should().BeEmpty("a reminder would have no task");
        (await TaskNotificationsAsync()).Should().BeEmpty();
        (await HistoriesAsync()).Should().ContainSingle().Which.Should().BeEquivalentTo(
            new { Status = ImportStatus.Failed, TotalRows = 3, SuccessCount = 0, DuplicateCount = 0, ErrorCount = 3 });
    }

    [Fact]
    public async Task Batch_OneBadLeadFailsAlone_AndTheCountsMatchTheDatabase()
    {
        var result = await PostAsync<ImportResultDto>("/api/lead-import/batch", new
        {
            leads = new[]
            {
                new { title = "Before", email = "before@example.test", company = "Before" },
                new { title = "Refused\0", email = "refused@example.test", company = "Refused" },
                new { title = "Known", email = First.Lead.Email!.ToUpperInvariant(), company = "Known" },
                new { title = "After", email = "after@example.test", company = "After" },
            }
        });

        result.Should().BeEquivalentTo(new { TotalProcessed = 4, SuccessCount = 2, DuplicateCount = 1, ErrorCount = 1 });
        result.Errors.Should().ContainSingle().Which.RowNumber.Should().Be(2);
        await ExpectStoredAsync(result, "Before", "After");
        await ExpectHistoryAsync(result, ImportSource.Manual, ImportStatus.PartiallyCompleted);
    }

    [Theory]
    [InlineData("2027-03-10")]
    [InlineData("2027-03-09T19:00:00-05:00")]
    public async Task Batch_ReadsADateWithOrWithoutATimeZone(string expectedCloseDate)
    {
        var result = await PostAsync<ImportResultDto>("/api/lead-import/batch", new { leads = new[] { new { title = "Dated", company = "Dated", expectedCloseDate } } });

        await ExpectStoredAsync(result, "Dated");
        (await ImportedLeadsAsync()).Single().ExpectedCloseDate.Should().Be(new DateTime(2027, 3, 10, 0, 0, 0, DateTimeKind.Utc));
    }

    [Fact]
    public async Task GoogleSheets_IsPreviewedThenImported()
    {
        Fixture.Google.Sheet = "Nom de l'entreprise,Courriel,Montant\nAcme,acme@example.test,\"1234,56\"\nBad,not-an-email,1\n";
        var request = new { sheetUrl = SheetUrl, mapping = new { sheetUrl = SheetUrl } };

        var preview = await PostAsync<ImportPreviewDto>("/api/lead-import/google-sheets/preview", request);
        preview.Should().BeEquivalentTo(new { TotalRows = 2, ValidRows = 1 });
        (await ImportedLeadsAsync()).Should().BeEmpty();

        var result = await PostAsync<ImportResultDto>("/api/lead-import/google-sheets", request);
        result.Should().BeEquivalentTo(new { TotalProcessed = 2, SuccessCount = 1, ErrorCount = 1 });
        await ExpectStoredAsync(result, "Acme");
        (await ImportedLeadsAsync()).Single().Should().BeEquivalentTo(new { Title = "Acme", EstimatedValue = 1234.56m, Source = "Google Sheets" });
        await ExpectHistoryAsync(result, ImportSource.GoogleSheets, ImportStatus.PartiallyCompleted);
        Fixture.Google.Requests.Should().Equal(SheetDownload, SheetDownload);
    }

    [Theory]
    [InlineData(HttpStatusCode.OK, "<!DOCTYPE html>\n<html>Sign in</html>")]
    [InlineData(HttpStatusCode.Unauthorized, "")]
    [InlineData(HttpStatusCode.NotFound, "")]
    public async Task GoogleSheets_ThatIsPrivateOrMissing_IsExplainedInThePreview(HttpStatusCode statusCode, string body)
    {
        Fixture.Google.StatusCode = statusCode;
        Fixture.Google.Sheet = body;

        var preview = await PostAsync<ImportPreviewDto>("/api/lead-import/google-sheets/preview", new { sheetUrl = SheetUrl, mapping = new { sheetUrl = SheetUrl } });

        preview.ValidRows.Should().Be(0);
        preview.Errors.Should().ContainSingle().Which.Should().Contain("accessible à toute personne disposant du lien");
    }

    [Fact]
    public async Task Import_WithoutANextStep_CreatesNoTask()
    {
        var result = await ImportAsync("Company,Email\nAcme,acme@example.test");

        result.Should().BeEquivalentTo(new { SuccessCount = 1, NextStepCount = 0 });
        (await ImportedTasksAsync(result)).Should().BeEmpty();
    }

    [Fact]
    public async Task Import_GivesEachLeadTheDateOfItsRow_ElseTheOneChosen()
    {
        var due = new DateTime(2027, 5, 4, 14, 0, 0, DateTimeKind.Utc);
        var csv = $"Prénom,Nom,Company,Email,Date de relance\nAda,Lovelace,Engines,ada@example.test,2027-07-01\n,,Acme,acme@example.test,\n,,Known,{First.Lead.Email},2027-07-01\n,,Bad,bad,2027-07-01";

        var result = await ImportAsync(csv, new { nextStep = new { title = "Call {lead}", type = "Call", dueDate = due, timeZone = "America/Toronto" } });

        result.Should().BeEquivalentTo(new { SuccessCount = 2, DuplicateCount = 1, ErrorCount = 1, NextStepCount = 2 });
        var tasks = await ImportedTasksAsync(result);
        tasks.Should().BeEquivalentTo(new[]
        {
            new { Title = "Call Ada Lovelace", Type = "Call", DueDate = new DateTime(2027, 7, 2, 3, 59, 59, 999, DateTimeKind.Utc), AssignedUserId = First.Member.BusinessUser.Id },
            new { Title = "Call Acme", Type = "Call", DueDate = due, AssignedUserId = First.Member.BusinessUser.Id }
        });
        Fixture.Jobs.Jobs.Should().HaveCount(2, "each task has its reminder");
        (await TaskNotificationsAsync()).Should().BeEmpty("nobody is told about their own import");
    }

    [Fact]
    public async Task Import_WithDatesOnly_GivesNoNextStepToTheOtherRows()
    {
        var result = await ImportAsync("Company,Email,Date de relance\nAcme,acme@example.test,2027-07-01\nOther,other@example.test,");

        result.Should().BeEquivalentTo(new { SuccessCount = 2, NextStepCount = 1 });
        (await ImportedTasksAsync(result)).Should().ContainSingle().Which.Should().BeEquivalentTo(new { Title = "Relancer Acme", Type = "Follow-up" });
    }

    [Fact]
    public async Task Import_TellsTheAssignedUserOnce_HoweverManyLeads()
    {
        var result = await ImportAsync("Company,Email\nAcme,acme@example.test\nOther,other@example.test",
            new { nextStep = new { title = "Call {lead}", type = "Call", dueDate = "2027-05-04T14:00:00Z", assignedUserId = First.Admin.BusinessUser.Id } });

        (await ImportedTasksAsync(result)).Should().HaveCount(2).And.OnlyContain(task => task.AssignedUserId == First.Admin.BusinessUser.Id);
        (await TaskNotificationsAsync()).Should().ContainSingle().Which.Should().BeEquivalentTo(new { UserId = First.Admin.BusinessUser.Id, Title = "2 nouvelles tâches" });
    }

    [Fact]
    public async Task RefusedRow_LeavesNoTask_AndTheRestIsImported()
    {
        var result = await ImportAsync(MixedRows, new { nextStep = new { title = "Call {lead}", type = "Call", dueDate = "2027-05-04T14:00:00Z" } });

        result.Should().BeEquivalentTo(new { SuccessCount = 2, ErrorCount = 2, NextStepCount = 2 });
        (await ImportedTasksAsync(result)).Select(task => task.Title).Should().BeEquivalentTo("Call Before", "Call After");
        Fixture.Jobs.Jobs.Should().HaveCount(2);
    }

    [Theory]
    [InlineData("", "Call")]
    [InlineData("Call", "")]
    [InlineData("Call", "A type that is much too long")]
    public async Task WrongNextStep_IsRefused_AndStoresNothing(string title, string type)
    {
        var answer = await PostCsvAsync("/api/lead-import/csv", "Company,Email\nAcme,acme@example.test", new { nextStep = new { title, type, dueDate = "2027-05-04T14:00:00Z" } });

        answer.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ImportedLeadsAsync()).Should().BeEmpty();
    }

    [Fact]
    public async Task PastDates_AreCountedInThePreview_AndSendNoReminder()
    {
        const string csv = "Company,Email,Date de relance\nOld,old@example.test,2020-07-01\nNew,new@example.test,2099-07-01";

        (await PreviewAsync(csv)).PastDates.Should().Be(1);
        var result = await ImportAsync(csv);

        (await ImportedTasksAsync(result)).Should().HaveCount(2);
        Fixture.Jobs.Jobs.Should().ContainSingle("only the task that is not late has a reminder");
    }

    [Fact]
    public async Task GoogleSheets_GivesTheNextStepsChosen()
    {
        Fixture.Google.Sheet = "Company,Email,Date de relance\nAcme,acme@example.test,03/04/2099\nOther,other@example.test,\n";
        var nextStep = new { title = "Call {lead}", type = "Call", dueDate = "2099-05-04T14:00:00Z", timeZone = "America/Toronto" };

        var result = await PostAsync<ImportResultDto>("/api/lead-import/google-sheets", new { sheetUrl = SheetUrl, mapping = new { sheetUrl = SheetUrl, dayFirst = false, nextStep } });

        result.NextStepCount.Should().Be(2);
        (await ImportedTasksAsync(result)).Select(task => (task.Title, task.DueDate)).Should().BeEquivalentTo(new[]
        {
            ("Call Acme", new DateTime(2099, 3, 5, 4, 59, 59, 999, DateTimeKind.Utc)),
            ("Call Other", new DateTime(2099, 5, 4, 14, 0, 0, DateTimeKind.Utc))
        });
    }

    [Fact]
    public async Task LongName_IsCutWithoutBreakingAnEmoji()
    {
        var company = new string('a', 187) + string.Concat(Enumerable.Repeat("😀", 6));

        var result = await ImportAsync($"Company,Email\n{company},acme@example.test", new { nextStep = new { title = "Relancer {lead}", type = "Call", dueDate = "2099-05-04T14:00:00Z" } });

        result.SuccessCount.Should().Be(1);
        (await ImportedTasksAsync(result)).Single().Title.Should().Be("Relancer " + new string('a', 187) + "...");
    }

    [Fact]
    public async Task Preview_SaysWhatADuplicateRepeats()
    {
        var preview = await PreviewAsync(MixedRows.Replace("\0", string.Empty));

        preview.PreviewRows.Where(row => row.IsDuplicate).Select(row => (row.RowNumber, row.DuplicateOfRow)).Should().Equal((5, null), (6, 2));
    }

    private async Task<List<Core.Entities.Task>> ImportedTasksAsync(ImportResultDto result)
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Tasks.Where(task => result.CreatedLeadIds.Contains(task.LeadId!.Value)).ToListAsync();
    }

    private async Task<List<Notification>> TaskNotificationsAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Notifications.Where(notification => notification.OrganizationId == First.Id && notification.Id != First.Notification.Id && notification.Type == "TaskAssigned").ToListAsync();
    }

    private Task<ImportPreviewDto> PreviewAsync(string csv) => ReadAsync<ImportPreviewDto>(PostCsvAsync("/api/lead-import/csv/preview", csv));

    private Task<ImportResultDto> ImportAsync(string csv, object? mapping = null, string fileName = "leads.csv") =>
        ReadAsync<ImportResultDto>(PostCsvAsync("/api/lead-import/csv", csv, mapping, fileName));

    private async Task<HttpResponseMessage> PostCsvAsync(string url, string csv, object? mapping = null, string fileName = "leads.csv")
    {
        using var client = Fixture.CreateClient(First.Member);
        using var form = new MultipartFormDataContent { { new ByteArrayContent(Encoding.UTF8.GetBytes(csv)), "file", fileName } };
        if (mapping != null)
        {
            form.Add(new StringContent(JsonSerializer.Serialize(mapping)), "mappingJson");
        }

        return await client.PostAsync(url, form);
    }

    private async Task<T> PostAsync<T>(string url, object body)
    {
        using var client = Fixture.CreateClient(First.Member);
        return await ReadAsync<T>(client.PostAsJsonAsync(url, body));
    }

    private static async Task<T> ReadAsync<T>(Task<HttpResponseMessage> sending)
    {
        var answer = await sending;
        answer.StatusCode.Should().Be(HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
        return (await answer.Content.ReadFromJsonAsync<T>())!;
    }

    private async Task ExpectStoredAsync(ImportResultDto result, params string[] companies)
    {
        var stored = await ImportedLeadsAsync();
        stored.Select(lead => lead.Company).Should().BeEquivalentTo(companies);
        stored.Select(lead => lead.Id).Should().BeEquivalentTo(result.CreatedLeadIds);
        result.SuccessCount.Should().Be(stored.Count);
    }

    private async Task ExpectHistoryAsync(ImportResultDto result, ImportSource source, ImportStatus status)
    {
        (await HistoriesAsync()).Should().ContainSingle();
        using var client = Fixture.CreateClient(First.Member);
        var history = (await client.GetFromJsonAsync<JsonElement>($"/api/lead-import/history/{result.ImportId}"));
        history.GetProperty("status").GetString().Should().Be(status.ToString());
        history.GetProperty("source").GetString().Should().Be(source.ToString());
        history.GetProperty("totalRows").GetInt32().Should().Be(result.TotalProcessed);
        history.GetProperty("successCount").GetInt32().Should().Be(result.SuccessCount);
        history.GetProperty("duplicateCount").GetInt32().Should().Be(result.DuplicateCount);
        history.GetProperty("errorCount").GetInt32().Should().Be(result.ErrorCount);
    }

    private async Task<List<Lead>> ImportedLeadsAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Leads.Where(lead => lead.OrganizationId == First.Id && lead.Id != First.Lead.Id).ToListAsync();
    }

    private async Task<List<ImportHistory>> HistoriesAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.ImportHistories.Where(history => history.OrganizationId == First.Id && history.Id != First.ImportHistory.Id).ToListAsync();
    }
}
