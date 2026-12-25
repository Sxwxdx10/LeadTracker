using System.Globalization;
using System.Text;
using FluentAssertions;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure.Services;
using LeadTracker.UnitTests.Common;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;
using Task = System.Threading.Tasks.Task;

namespace LeadTracker.UnitTests.Services;

/// <summary>
/// Files written by a French or an English spreadsheet give the same leads.
/// </summary>
public class LeadImportFormatTests : TestBase
{
    private readonly CultureInfo _serverLanguage = CultureInfo.CurrentCulture;
    private readonly Mock<ILeadService> _leads = new();
    private readonly LeadImportService _import;

    public LeadImportFormatTests()
    {
        var tenant = Mock.Of<ITenantContext>(t => t.UserId == Guid.NewGuid() && t.OrganizationId == Guid.NewGuid());
        _import = new LeadImportService(Context, tenant, _leads.Object, NullLogger<LeadImportService>.Instance, new HttpClient());
    }

    public static TheoryData<string, string, string> Amounts()
    {
        (string Written, string Expected)[] amounts =
        [
            ("1234,56", "1234.56"),
            ("1234.56", "1234.56"),
            ("1 234,56 $", "1234.56"),
            ("1\u00A0234,56\u00A0$", "1234.56"),
            ("1\u202F234,56 €", "1234.56"),
            ("$1,234.56", "1234.56"),
            ("1.234,56", "1234.56"),
            ("CA$ 1,234.56", "1234.56"),
            ("1234,5", "1234.5"),
            ("1,234", "1234"),
            ("12 500", "12500"),
            ("1,234,567.89", "1234567.89"),
            ("1 234 567,89 CAD", "1234567.89"),
            ("0,125", "0.125"),
            ("5000", "5000"),
            ("0", "0"),
        ];
        var data = new TheoryData<string, string, string>();
        foreach (var language in new[] { "", "fr-CA", "en-US", "de-DE" })
        {
            foreach (var (written, expected) in amounts)
            {
                data.Add(language, written, expected);
            }
        }
        return data;
    }

    [Theory]
    [MemberData(nameof(Amounts))]
    public async Task Amount_IsReadTheSameWay_WhateverTheServerLanguage(string language, string written, string expected)
    {
        CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo(language);

        var row = await PreviewOneAsync($"Courriel;Entreprise;Montant\njean@example.test;Acme;\"{written}\"");

        row.ValidationErrors.Should().BeEmpty();
        row.EstimatedValue.Should().Be(decimal.Parse(expected, CultureInfo.InvariantCulture));
    }

    [Theory]
    [InlineData("beaucoup")]
    [InlineData("12 34")]
    [InlineData("1,23,456")]
    [InlineData("1234.56.78")]
    [InlineData("-500")]
    [InlineData("1.234")]
    [InlineData("12.500 €")]
    [InlineData("10k")]
    [InlineData("$")]
    [InlineData("99999999999999999999")]
    public async Task AmountThatCannotBeRead_IsReportedOnItsRow(string written)
    {
        var preview = await PreviewAsync($"Email;Company;Montant\nfirst@example.test;Acme;100\nsecond@example.test;Acme;{written}\nthird@example.test;Acme;");

        preview.PreviewRows.Select(row => row.IsValid).Should().Equal(true, false, true);
        preview.PreviewRows[1].ValidationErrors.Should().ContainSingle()
            .Which.Should().Contain("Ligne 3").And.Contain("'Montant'").And.Contain(written);
        preview.Errors.Should().Equal(preview.PreviewRows[1].ValidationErrors);
    }

    [Theory]
    [InlineData("75", 75)]
    [InlineData("75 %", 75)]
    [InlineData("75\u00A0%", 75)]
    [InlineData("75,0", 75)]
    [InlineData("", null)]
    public async Task Probability_IsRead(string written, int? expected)
    {
        var row = await PreviewOneAsync($"Email;Company;Probabilité\njean@example.test;Acme;{written}");

        row.ValidationErrors.Should().BeEmpty();
        row.Probability.Should().Be(expected);
    }

    [Theory]
    [InlineData("forte")]
    [InlineData("150")]
    [InlineData("0,75")]
    public async Task ProbabilityThatCannotBeRead_IsReportedOnItsRow(string written)
    {
        var row = await PreviewOneAsync($"Email;Company;Probabilité\njean@example.test;Acme;{written}");

        row.ValidationErrors.Should().ContainSingle().Which.Should().Contain("Ligne 2").And.Contain("'Probabilité'").And.Contain(written);
    }

    [Theory]
    [InlineData("Prénom", nameof(ImportRowDto.FirstName))]
    [InlineData("PRÉNOM", nameof(ImportRowDto.FirstName))]
    [InlineData("Pre\u0301nom", nameof(ImportRowDto.FirstName))]
    [InlineData("FirstName", nameof(ImportRowDto.FirstName))]
    [InlineData("first_name", nameof(ImportRowDto.FirstName))]
    [InlineData("Nom", nameof(ImportRowDto.LastName))]
    [InlineData("Nom de famille", nameof(ImportRowDto.LastName))]
    [InlineData("Nom complet", nameof(ImportRowDto.LastName))]
    [InlineData("Last Name", nameof(ImportRowDto.LastName))]
    [InlineData("Nom de l'entreprise", nameof(ImportRowDto.Company))]
    [InlineData("Nom de l’entreprise", nameof(ImportRowDto.Company))]
    [InlineData("Nom de la société", nameof(ImportRowDto.Company))]
    [InlineData("Compagnie", nameof(ImportRowDto.Company))]
    [InlineData("Company Name", nameof(ImportRowDto.Company))]
    [InlineData("companyname", nameof(ImportRowDto.Company))]
    [InlineData("Courriel", nameof(ImportRowDto.Email))]
    [InlineData("Courriel de l’entreprise", nameof(ImportRowDto.Email))]
    [InlineData("Adresse e-mail", nameof(ImportRowDto.Email))]
    [InlineData("EmailAddress", nameof(ImportRowDto.Email))]
    [InlineData("Email1", nameof(ImportRowDto.Email))]
    [InlineData("Téléphone", nameof(ImportRowDto.PhoneNumber))]
    [InlineData("Tél.", nameof(ImportRowDto.PhoneNumber))]
    [InlineData("Numéro de téléphone", nameof(ImportRowDto.PhoneNumber))]
    [InlineData("PhoneNumber", nameof(ImportRowDto.PhoneNumber))]
    [InlineData("Titre", nameof(ImportRowDto.JobTitle))]
    [InlineData("Nom du poste", nameof(ImportRowDto.JobTitle))]
    [InlineData("Job Title", nameof(ImportRowDto.JobTitle))]
    [InlineData("Origine", nameof(ImportRowDto.Source))]
    [InlineData("Remarques", nameof(ImportRowDto.Notes))]
    [InlineData("Commentaires", nameof(ImportRowDto.Notes))]
    [InlineData("Comments", nameof(ImportRowDto.Notes))]
    [InlineData("Montant estimé", nameof(ImportRowDto.EstimatedValue))]
    [InlineData("Estimated value", nameof(ImportRowDto.EstimatedValue))]
    [InlineData("estimatedvalue", nameof(ImportRowDto.EstimatedValue))]
    [InlineData("Probabilité", nameof(ImportRowDto.Probability))]
    [InlineData("Mailing address", null)]
    public async Task Header_IsMappedToTheRightField(string header, string? field)
    {
        var row = await PreviewOneAsync($"{header};Statut\n42;Actif");

        var filled = new Dictionary<string, object?>
        {
            [nameof(row.FirstName)] = row.FirstName,
            [nameof(row.LastName)] = row.LastName,
            [nameof(row.Company)] = row.Company,
            [nameof(row.Email)] = row.Email,
            [nameof(row.PhoneNumber)] = row.PhoneNumber,
            [nameof(row.JobTitle)] = row.JobTitle,
            [nameof(row.Source)] = row.Source,
            [nameof(row.Notes)] = row.Notes,
            [nameof(row.EstimatedValue)] = row.EstimatedValue,
            [nameof(row.Probability)] = row.Probability,
        }.Where(entry => entry.Value != null).Select(entry => entry.Key);
        filled.Should().Equal(field == null ? [] : [field]);
    }

    [Fact]
    public async Task WhenTwoColumnsFitAField_TheClosestOneIsUsed()
    {
        var row = await PreviewOneAsync("Taille de l'entreprise,Entreprise,Email,Email 2,Téléphone,Mobile\n50,Acme,jean@example.test,,+15145551234,");

        row.Company.Should().Be("Acme");
        row.Email.Should().Be("jean@example.test");
        row.PhoneNumber.Should().Be("+15145551234");
    }

    [Fact]
    public async Task ColumnsThatDescribeAnother_AreNotRead()
    {
        var row = await PreviewOneAsync("Statut du courriel,E-mail 1 - Label,E-mail 1 - Value,Phone 1 - Type,Phone 1 - Value,Company\nValide,Work,jean@example.test,Mobile,+15145551234,Acme");

        row.Should().BeEquivalentTo(new { Email = "jean@example.test", PhoneNumber = "+15145551234", EstimatedValue = (decimal?)null, IsValid = true });
    }

    [Theory]
    [InlineData(",")]
    [InlineData(";")]
    [InlineData("\t")]
    public async Task Delimiter_IsFound(string delimiter)
    {
        var lines = new[]
        {
            new[] { "\"Nom; de famille, usuel\"", "Prénom", "Courriel", "Montant" },
            new[] { "Tremblay", "Zoé", "zoe@example.test", "\"1234,56\"" },
        };

        var row = await PreviewOneAsync("\n" + string.Join("\r\n", lines.Select(line => string.Join(delimiter, line))));

        row.Should().BeEquivalentTo(new
        {
            LastName = "Tremblay", FirstName = "Zoé", Email = "zoe@example.test", EstimatedValue = 1234.56m, IsValid = true
        });
    }

    [Fact]
    public async Task Delimiter_ThatWasChosen_IsKept()
    {
        var mapping = new CsvMappingDto { Delimiter = "|" };

        var preview = await PreviewAsync("Email|Company, Inc\njean@example.test|Acme; Fils", mapping);

        preview.PreviewRows.Should().ContainSingle().Which.Company.Should().Be("Acme; Fils");
    }

    public static TheoryData<string> Encodings => new() { "utf-8", "utf-8 with BOM", "windows-1252", "utf-16" };

    [Theory]
    [MemberData(nameof(Encodings))]
    public async Task Accents_AreKept_HoweverTheFileWasSaved(string name)
    {
        Encoding encoding = name switch
        {
            "utf-8" => new UTF8Encoding(false),
            "utf-8 with BOM" => new UTF8Encoding(true),
            "utf-16" => Encoding.Unicode,
            _ => CodePagesEncodingProvider.Instance.GetEncoding(name)!,
        };
        var text = "Prénom;Nom de l’entreprise;Courriel\nZoé;Épicerie Noël & Fils à Montréal;zoe@example.test";
        var file = new MemoryStream([.. encoding.GetPreamble(), .. encoding.GetBytes(text)]);

        var preview = await _import.PreviewCsvImportAsync(file, "leads.csv", new CsvMappingDto());

        preview.Errors.Should().BeEmpty();
        preview.PreviewRows.Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            FirstName = "Zoé", Company = "Épicerie Noël & Fils à Montréal", Email = "zoe@example.test"
        });
    }

    [Fact]
    public async Task SpacesAroundHeadersAndValues_AreIgnored()
    {
        var row = await PreviewOneAsync("Email ; Entreprise\n jean@example.test ; Acme ");

        row.Should().BeEquivalentTo(new { Email = "jean@example.test", Company = "Acme", IsValid = true });
    }

    [Fact]
    public async Task WebPage_IsReportedOnce_NotReadAsRows()
    {
        var preview = await PreviewAsync("<!DOCTYPE html>\n<html>\n<head>\n<title>Sign in</title>\n</head>\n</html>");

        preview.PreviewRows.Should().BeEmpty();
        preview.Errors.Should().ContainSingle().Which.Should().Contain("page web");
    }

    [Fact]
    public async Task ChosenColumns_AreUsedAsGiven()
    {
        var mapping = new CsvMappingDto { ColumnMapping = new() { ["Contact"] = "email", ["Client"] = "company" } };

        var preview = await PreviewAsync("Client;Contact;Courriel\nAcme;jean@example.test;autre@example.test", mapping);

        preview.PreviewRows.Should().ContainSingle().Which.Should().BeEquivalentTo(new { Email = "jean@example.test", Company = "Acme" });
    }

    [Fact]
    public async Task Import_CreatesTheLeadsThePreviewShowed()
    {
        Context.Stages.Add(new Stage { Id = Guid.NewGuid(), Name = "Nouveau", Order = 1, OrganizationId = Guid.NewGuid() });
        await Context.SaveChangesAsync();
        var created = new List<CreateLeadDto>();
        _leads.Setup(leads => leads.CreateLeadAsync(It.IsAny<CreateLeadDto>()))
            .Callback<CreateLeadDto>(created.Add)
            .ReturnsAsync(() => new LeadResponseDto { Id = Guid.NewGuid() });
        const string csv = "Prénom;Nom;Nom de l’entreprise;Courriel;Montant;Probabilité\n"
            + "Zoé;Tremblay;Épicerie;zoe@example.test;1 234,56 $;75 %\n"
            + "Luc;Roy;Garage;luc@example.test;à discuter;50";

        var result = await _import.ImportFromCsvAsync(File(csv), "leads.csv", new CsvMappingDto());

        created.Should().ContainSingle().Which.Should().BeEquivalentTo(new
        {
            FirstName = "Zoé", LastName = "Tremblay", Company = "Épicerie", Email = "zoe@example.test", EstimatedValue = 1234.56m, Probability = 75
        });
        result.Errors.Should().ContainSingle().Which.Should().Match<ImportErrorDto>(error => error.RowNumber == 3 && error.Error.Contains("à discuter"));
        Context.ImportHistories.Should().ContainSingle().Which.MappingConfiguration.Should().Contain("Courriel", "the history keeps the columns that were used");
    }

    public override void Dispose()
    {
        CultureInfo.CurrentCulture = _serverLanguage;
        base.Dispose();
    }

    private static MemoryStream File(string csv) => new(Encoding.UTF8.GetBytes(csv));

    private Task<ImportPreviewDto> PreviewAsync(string csv, CsvMappingDto? mapping = null) =>
        _import.PreviewCsvImportAsync(File(csv), "leads.csv", mapping ?? new CsvMappingDto());

    private async Task<ImportRowDto> PreviewOneAsync(string csv) =>
        (await PreviewAsync(csv)).PreviewRows.Should().ContainSingle().Subject;
}
