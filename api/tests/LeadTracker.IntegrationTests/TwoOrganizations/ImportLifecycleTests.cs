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
    [InlineData("Notes", 2001)]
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
            var answer = await PostCsvAsync("/api/lead-import/csv", "Company,Email\nBefore,before@example.test\nOutage,outage@example.test\nAfter,after@example.test");
            answer.StatusCode.Should().Be(HttpStatusCode.InternalServerError);
        }
        finally
        {
            await database.Database.ExecuteSqlRawAsync("""DROP TRIGGER lose_connection ON "Leads"; DROP FUNCTION lose_connection();""");
        }

        (await ImportedLeadsAsync()).Should().BeEmpty("the user can import the same file again");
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
