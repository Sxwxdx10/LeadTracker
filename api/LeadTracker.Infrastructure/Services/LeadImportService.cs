using System.Text.Json;
using System.Text.RegularExpressions;
using LeadTracker.Core;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace LeadTracker.Infrastructure.Services;

public class LeadImportService : ILeadImportService
{
    private const int FirstRowsShown = 10;
    private const int SkippedRowsShown = 200;

    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly ILeadService _leadService;
    private readonly ITaskService _taskService;
    private readonly ILogger<LeadImportService> _logger;
    private readonly HttpClient _googleSheets;

    public LeadImportService(
        LeadTrackerDbContext context,
        ITenantContext tenantContext,
        ILeadService leadService,
        ITaskService taskService,
        ILogger<LeadImportService> logger,
        HttpClient googleSheets)
    {
        _context = context;
        _tenantContext = tenantContext;
        _leadService = leadService;
        _taskService = taskService;
        _logger = logger;
        _googleSheets = googleSheets;
    }

    public async Task<ImportPreviewDto> PreviewCsvImportAsync(Stream fileStream, string fileName, CsvMappingDto mapping)
    {
        var preview = new ImportPreviewDto();
        var dayFirstWasChosen = mapping.DayFirst != null;
        
        try
        {
            var file = await ReadFileAsync(fileStream, mapping);
            var rows = file.Rows.Select(row => MapToImportRow(row.Values, row.Number, mapping)).ToList();
            var valid = rows.Where(row => row.IsValid).ToList();
            await FindDuplicatesAsync(valid);

            preview.TotalRows = rows.Count;
            preview.ValidRows = valid.Count;
            preview.DuplicateRows = valid.Count(row => row.IsDuplicate);
            preview.Errors.AddRange(rows.SelectMany(row => row.ValidationErrors));
            var skipped = rows.Where(row => !row.IsValid || (row.IsDuplicate && mapping.SkipDuplicates)).Take(SkippedRowsShown);
            preview.PreviewRows = rows.Take(FirstRowsShown).Union(skipped).OrderBy(row => row.RowNumber).ToList();
            preview.Columns = file.Headers.Select(header => new ImportColumnDto
            {
                Name = header,
                Field = mapping.ColumnMapping.TryGetValue(header, out var field) && field.Length > 0 ? field.ToLowerInvariant() : null,
                Sample = file.Rows.Select(row => row.Values[header]).FirstOrDefault(value => value.Length > 0)
            }).Where(column => column.Sample != null || !column.Name.StartsWith('#')).ToList();

            var numericDates = NextStepDates(file, mapping).Where(ImportedDate.IsNumeric).ToList();
            if (numericDates.Count > 0)
            {
                preview.DayFirst = mapping.DayFirst;
                var found = ImportedDate.FindDayFirst(numericDates, out var disagree);
                preview.DatesDisagree = disagree;
                preview.DayFirstIsAGuess = !dayFirstWasChosen && !disagree && found == null;
            }

            var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, await FindTimeZoneAsync(mapping.NextStep?.TimeZone)));
            preview.PastDates = valid.Count(row => row.NextStepDate < today && !(row.IsDuplicate && mapping.SkipDuplicates));

            if (preview.DuplicateRows > 0)
            {
                var plural = preview.DuplicateRows > 1 ? "s" : "";
                preview.Warnings.Add($"{preview.DuplicateRows} doublon{plural} : déjà dans vos leads ou plus haut dans le fichier"
                    + (mapping.SkipDuplicates ? $", ligne{plural} ignorée{plural} à l'import" : ""));
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error previewing CSV import");
            preview.Errors.Add($"Fichier illisible : {ex.Message}");
        }
        
        return preview;
    }

    public Task<ImportResultDto> ImportFromCsvAsync(Stream fileStream, string fileName, CsvMappingDto mapping) =>
        ImportFileAsync(fileStream, fileName, ImportSource.CSV, mapping);

    private async Task<ImportResultDto> ImportFileAsync(Stream fileStream, string fileName, ImportSource source, CsvMappingDto mapping)
    {
        await _context.EnsureInCurrentTenantAsync<Stage>(mapping.DefaultStageId);
        await _context.EnsureCanBeAssignedAsync(mapping.NextStep?.AssignedUserId);

        var history = NewHistory(fileName, source);
        var timeZone = await FindTimeZoneAsync(mapping.NextStep?.TimeZone);
        return await SaveImportAsync(history, mapping.SkipDuplicates, mapping.DefaultStageId, async () =>
        {
            try
            {
                var file = await ReadFileAsync(fileStream, mapping);
                return file.Rows.Select(row => ToLine(row.Values, row.Number, source, mapping, timeZone)).ToList();
            }
            finally
            {
                history.MappingConfiguration = JsonSerializer.Serialize(mapping);
            }
        });
    }

    private ImportHistory NewHistory(string fileName, ImportSource source) => new()
    {
        Id = Guid.NewGuid(),
        FileName = fileName.Length > 255 ? fileName[..255] : fileName,
        Source = source,
        ImportedAt = DateTime.UtcNow,
        ImportedByUserId = _tenantContext.UserId!.Value,
        OrganizationId = _tenantContext.OrganizationId!.Value,
        CreatedAt = DateTime.UtcNow,
        UpdatedAt = DateTime.UtcNow
    };

    /// <summary>
    /// A lead to create, or the reason why its row can't become one.
    /// </summary>
    private sealed record ImportLine(int RowNumber, CreateLeadDto? Lead, string? Error, Dictionary<string, string> RowData, NextStepDto? NextStep = null);

    private ImportLine ToLine(Dictionary<string, string> row, int rowNumber, ImportSource source, CsvMappingDto mapping, TimeZoneInfo timeZone)
    {
        var importRow = MapToImportRow(row, rowNumber, mapping);
        if (!importRow.IsValid)
        {
            return new ImportLine(rowNumber, null, string.Join("; ", importRow.ValidationErrors), row);
        }

        var title = importRow.Title ?? string.Join(" - ", new[] { $"{importRow.FirstName} {importRow.LastName}".Trim(), importRow.Company }.Where(part => !string.IsNullOrWhiteSpace(part)));
        return new ImportLine(rowNumber, new CreateLeadDto
        {
            Title = title.Shorten(200),
            FirstName = importRow.FirstName,
            LastName = importRow.LastName,
            Email = importRow.Email,
            PhoneNumber = importRow.PhoneNumber,
            Company = importRow.Company,
            JobTitle = importRow.JobTitle,
            EstimatedValue = importRow.EstimatedValue,
            Probability = importRow.Probability ?? 50,
            Source = importRow.Source ?? (source == ImportSource.GoogleSheets ? "Google Sheets" : "CSV Import"),
            Notes = importRow.Notes
        }, null, row, ToNextStep(importRow, mapping.NextStep, timeZone));
    }

    /// <summary>
    /// The date of the row, else the one chosen for the whole import. Without any, the lead has no next step.
    /// </summary>
    private static NextStepDto? ToNextStep(ImportRowDto row, ImportNextStepDto? chosen, TimeZoneInfo timeZone)
    {
        var dueDate = row.NextStepDate is { } date
            ? timeZone.ToUtc(date.ToDateTime(new TimeOnly(23, 59, 59, 999)))
            : chosen?.DueDate;
        if (dueDate == null)
        {
            return null;
        }

        chosen ??= new ImportNextStepDto();
        var name = $"{row.FirstName} {row.LastName}".Trim();
        var title = chosen.Title.Replace("{lead}", name.Length > 0 ? name : row.Company, StringComparison.Ordinal);
        return new NextStepDto
        {
            Title = title.Shorten(200),
            Type = chosen.Type,
            DueDate = dueDate,
            AssignedUserId = chosen.AssignedUserId
        };
    }

    private async Task<TimeZoneInfo> FindTimeZoneAsync(string? requested)
    {
        var ofOrganization = await _context.Organizations
            .Where(organization => organization.Id == _tenantContext.OrganizationId)
            .Select(organization => organization.TimeZone)
            .FirstOrDefaultAsync();
        return DateTimeExtensions.FindTimeZone(requested) ?? DateTimeExtensions.FindTimeZone(ofOrganization) ?? TimeZoneInfo.Utc;
    }

    /// <summary>
    /// Saves the leads and the history of their import together. If the import is interrupted, none of it is stored,
    /// so the history never shows an import that did not end, and the same file can be imported again.
    /// </summary>
    private async Task<ImportResultDto> SaveImportAsync(ImportHistory history, bool skipDuplicates, Guid? defaultStageId, Func<Task<List<ImportLine>>> readLines)
    {
        var result = new ImportResultDto { ImportId = history.Id, ImportedAt = history.ImportedAt };
        var tasks = new List<TaskResponseDto>();
        try
        {
            var lines = await readLines();
            history.TotalRows = result.TotalProcessed = lines.Count;
            defaultStageId ??= await _context.Stages.OrderBy(stage => stage.Order).Select(stage => (Guid?)stage.Id).FirstOrDefaultAsync()
                ?? throw new InvalidOperationException("No stages found. Please create at least one stage before importing leads.");

            await using var transaction = await _context.Database.BeginTransactionAsync();
            var known = skipDuplicates ? await LoadKnownLeadsAsync() : null;
            foreach (var line in lines)
            {
                await SaveLineAsync(line, defaultStageId.Value, known, result, tasks);
            }

            history.SuccessCount = result.SuccessCount;
            history.ErrorCount = result.ErrorCount;
            history.DuplicateCount = result.DuplicateCount;
            history.Status = result.ErrorCount == 0 ? ImportStatus.Completed
                : result.SuccessCount > 0 ? ImportStatus.PartiallyCompleted
                : ImportStatus.Failed;
            history.ErrorDetails = result.Errors.Count > 0 ? JsonSerializer.Serialize(result.Errors.Take(100)) : null;
            await StoreHistoryAsync(history);
            await transaction.CommitAsync();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Import {ImportId} stopped, none of its leads are saved", history.Id);
            _context.ChangeTracker.Clear();
            history.SuccessCount = 0;
            history.DuplicateCount = 0;
            history.ErrorCount = history.TotalRows;
            history.Status = ImportStatus.Failed;
            history.ErrorDetails = ex.Message;
            await StoreHistoryAsync(history);
            throw;
        }

        // Only now: a reminder planned for an import that is then undone would have no task.
        foreach (var ofUser in tasks.GroupBy(task => task.AssignedUserId))
        {
            await _taskService.AnnounceTasksAsync(ofUser.Select(task => task.Id).ToList(), ofUser.Key);
        }
        return result;
    }

    private async System.Threading.Tasks.Task SaveLineAsync(ImportLine line, Guid defaultStageId, HashSet<string>? known, ImportResultDto result, List<TaskResponseDto> tasks)
    {
        var error = line.Error;
        if (line.Lead is { } lead)
        {
            var identity = IdentityOf(lead.Email, lead.PhoneNumber, lead.FirstName, lead.LastName, lead.Company);
            if (known != null && identity != null && !known.Add(identity))
            {
                result.DuplicateCount++;
                return;
            }

            if (lead.StageId == Guid.Empty)
            {
                lead.StageId = defaultStageId;
            }

            try
            {
                if (line.NextStep is { } nextStep)
                {
                    var captured = await _leadService.CaptureLeadAsync(new CaptureLeadRequest { Lead = lead, NextStep = nextStep }, announce: false);
                    result.CreatedLeadIds.Add(captured.Lead.Id);
                    result.NextStepCount++;
                    tasks.Add(captured.NextStep);
                }
                else
                {
                    result.CreatedLeadIds.Add((await _leadService.CreateLeadAsync(lead)).Id);
                }
                result.SuccessCount++;
                return;
            }
            // The database refuses this row's values. Anything else, such as a lost connection, stops the import.
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: ['2', '2' or '3', ..] })
            {
                _logger.LogWarning(ex, "Row {RowNumber} was refused by the database", line.RowNumber);
                error = $"Ligne {line.RowNumber}: Les données de cette ligne ne peuvent pas être enregistrées";
                if (identity != null)
                {
                    known?.Remove(identity);
                }
            }
            finally
            {
                // A refused lead would otherwise be sent again with every row after it.
                _context.ChangeTracker.Clear();
            }
        }

        result.ErrorCount++;
        result.Errors.Add(new ImportErrorDto { RowNumber = line.RowNumber, Error = error!, RowData = line.RowData });
    }

    private async System.Threading.Tasks.Task StoreHistoryAsync(ImportHistory history)
    {
        history.CompletedAt = DateTime.UtcNow;
        history.DurationMs = (long)(history.CompletedAt.Value - history.ImportedAt).TotalMilliseconds;
        _context.ImportHistories.Add(history);
        await _context.SaveChangesAsync();
    }

    /// <summary>
    /// What makes two leads the same: the email, else the phone number and the name, since colleagues can share a
    /// number. Null when a lead has neither.
    /// </summary>
    private static string? IdentityOf(string? email, string? phoneNumber, string? firstName, string? lastName, string? company)
    {
        if (!string.IsNullOrWhiteSpace(email))
        {
            return email.Trim().ToLowerInvariant();
        }

        var digits = string.Concat((phoneNumber ?? string.Empty).Where(char.IsAsciiDigit));
        if (digits.Length == 0)
        {
            return null;
        }

        var name = $"{firstName} {lastName}".Trim();
        // +1 514 555 1234 and 514-555-1234 are the same number
        return $"{(digits.Length > 10 ? digits[^10..] : digits)} {(name.Length > 0 ? name : company?.Trim())}".ToLowerInvariant();
    }

    private async Task<HashSet<string>> LoadKnownLeadsAsync()
    {
        var leads = await _context.Leads.Select(lead => new { lead.Email, lead.PhoneNumber, lead.FirstName, lead.LastName, lead.Company }).ToListAsync();
        return leads.Select(lead => IdentityOf(lead.Email, lead.PhoneNumber, lead.FirstName, lead.LastName, lead.Company)).OfType<string>().ToHashSet();
    }

    /// <summary>
    /// Marks the rows the import would find as duplicates, and what they repeat.
    /// </summary>
    private async System.Threading.Tasks.Task FindDuplicatesAsync(List<ImportRowDto> rows)
    {
        var known = await LoadKnownLeadsAsync();
        var rowsOfFile = new Dictionary<string, int>();
        foreach (var row in rows)
        {
            if (IdentityOf(row.Email, row.PhoneNumber, row.FirstName, row.LastName, row.Company) is not { } identity)
            {
                continue;
            }

            if (known.Contains(identity))
            {
                row.IsDuplicate = true;
            }
            else if (!rowsOfFile.TryAdd(identity, row.RowNumber))
            {
                row.IsDuplicate = true;
                row.DuplicateOfRow = rowsOfFile[identity];
            }
        }
    }

    public async Task<ImportPreviewDto> PreviewGoogleSheetsImportAsync(string sheetUrl, SheetMappingDto mapping)
    {
        var preview = new ImportPreviewDto();
        
        try
        {
            using var stream = await DownloadSheetAsync(sheetUrl);
            
            preview = await PreviewCsvImportAsync(stream, GoogleSheetsName, ToCsvMapping(mapping));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error previewing Google Sheets import");
            preview.Errors.Add(ex.Message);
        }
        
        return preview;
    }

    public async Task<ImportResultDto> ImportFromGoogleSheetsAsync(string sheetUrl, SheetMappingDto mapping)
    {
        await _context.EnsureInCurrentTenantAsync<Stage>(mapping.DefaultStageId);

        using var stream = await DownloadSheetAsync(sheetUrl);
        return await ImportFileAsync(stream, GoogleSheetsName, ImportSource.GoogleSheets, ToCsvMapping(mapping));
    }

    private const string GoogleSheetsName = "Google Sheets";

    private static CsvMappingDto ToCsvMapping(SheetMappingDto mapping) => new()
    {
        ColumnMapping = mapping.ColumnMapping,
        SkipFirstRow = mapping.SkipFirstRow,
        Delimiter = ",",
        DefaultStageId = mapping.DefaultStageId,
        SkipDuplicates = mapping.SkipDuplicates,
        DayFirst = mapping.DayFirst,
        NextStep = mapping.NextStep
    };

    private async Task<Stream> DownloadSheetAsync(string sheetUrl)
    {
        try
        {
            return new MemoryStream(await _googleSheets.GetByteArrayAsync(ConvertToGoogleSheetsCsvUrl(sheetUrl)));
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            throw new InvalidDataException("La feuille Google n'a pas pu être lue. Elle doit être accessible à toute personne disposant du lien.", ex);
        }
    }

    public async Task<ExtractedLeadDto> ExtractFromScreenshotAsync(Stream imageStream, string fileName)
    {
        // This is a placeholder for OCR functionality
        // In production, you would integrate with Azure Computer Vision, AWS Textract, or similar
        _logger.LogWarning("OCR extraction not implemented on server side. Use client-side Tesseract.js");
        
        return await System.Threading.Tasks.Task.FromResult(new ExtractedLeadDto
        {
            Confidence = 0.0f,
            RawText = "Server-side OCR not implemented. Please use client-side extraction."
        });
    }

    public async Task<ImportResultDto> ImportFromScreenshotAsync(Stream imageStream, string fileName, Guid? defaultStageId)
    {
        var extracted = await ExtractFromScreenshotAsync(imageStream, fileName);
        
        if (extracted.Confidence < 0.5f)
        {
            throw new InvalidOperationException("OCR confidence too low. Please use client-side extraction.");
        }
        
        // Create lead from extracted data
        var leads = new List<CreateLeadDto>
        {
            new CreateLeadDto
            {
                Title = $"{extracted.FirstName} {extracted.LastName}".Trim(),
                FirstName = extracted.FirstName ?? "Unknown",
                LastName = extracted.LastName ?? "Unknown",
                Email = extracted.Email ?? "",
                PhoneNumber = extracted.PhoneNumber,
                Company = extracted.Company,
                JobTitle = extracted.JobTitle,
                Source = "Screenshot OCR",
                StageId = defaultStageId ?? Guid.Empty
            }
        };
        
        return await BatchCreateLeadsAsync(leads, true, defaultStageId);
    }

    public async Task<ImportResultDto> BatchCreateLeadsAsync(List<CreateLeadDto> leads, bool skipDuplicates, Guid? defaultStageId)
    {
        // Check every link before the first lead is saved, so a refused batch stores nothing.
        await _context.EnsureInCurrentTenantAsync<Stage>(defaultStageId);
        foreach (var stageId in leads.Select(lead => lead.StageId).Where(id => id != Guid.Empty).Distinct())
        {
            await _context.EnsureInCurrentTenantAsync<Stage>(stageId);
        }
        foreach (var userId in leads.Select(lead => lead.AssignedUserId).Distinct())
        {
            await _context.EnsureCanBeAssignedAsync(userId);
        }

        var lines = leads.Select((lead, index) => new ImportLine(index + 1, lead, null, new Dictionary<string, string>
        {
            ["Email"] = lead.Email ?? string.Empty,
            ["FirstName"] = lead.FirstName ?? string.Empty,
            ["LastName"] = lead.LastName ?? string.Empty
        })).ToList();
        return await SaveImportAsync(NewHistory("Batch", ImportSource.Manual), skipDuplicates, defaultStageId, () => System.Threading.Tasks.Task.FromResult(lines));
    }

    public async Task<List<ImportHistoryDto>> GetImportHistoryAsync(int page = 1, int pageSize = 20)
    {
        var skip = (page - 1) * pageSize;
        
        return await _context.ImportHistories
            .Include(h => h.ImportedByUser)
            .OrderByDescending(h => h.ImportedAt)
            .Skip(skip)
            .Take(pageSize)
            .Select(h => new ImportHistoryDto
            {
                Id = h.Id,
                FileName = h.FileName,
                Source = h.Source.ToString(),
                Status = h.Status.ToString(),
                TotalRows = h.TotalRows,
                SuccessCount = h.SuccessCount,
                ErrorCount = h.ErrorCount,
                DuplicateCount = h.DuplicateCount,
                ErrorDetails = h.ErrorDetails,
                ImportedByUserId = h.ImportedByUserId,
                ImportedByUserName = h.ImportedByUser != null ? $"{h.ImportedByUser.FirstName} {h.ImportedByUser.LastName}" : "Unknown",
                ImportedAt = h.ImportedAt,
                Duration = h.DurationMs.HasValue ? TimeSpan.FromMilliseconds(h.DurationMs.Value) : TimeSpan.Zero
            })
            .ToListAsync();
    }

    public async Task<ImportHistoryDto?> GetImportHistoryByIdAsync(Guid id)
    {
        return await _context.ImportHistories
            .Include(h => h.ImportedByUser)
            .Where(h => h.Id == id)
            .Select(h => new ImportHistoryDto
            {
                Id = h.Id,
                FileName = h.FileName,
                Source = h.Source.ToString(),
                Status = h.Status.ToString(),
                TotalRows = h.TotalRows,
                SuccessCount = h.SuccessCount,
                ErrorCount = h.ErrorCount,
                DuplicateCount = h.DuplicateCount,
                ErrorDetails = h.ErrorDetails,
                ImportedByUserId = h.ImportedByUserId,
                ImportedByUserName = h.ImportedByUser != null ? $"{h.ImportedByUser.FirstName} {h.ImportedByUser.LastName}" : "Unknown",
                ImportedAt = h.ImportedAt,
                Duration = h.DurationMs.HasValue ? TimeSpan.FromMilliseconds(h.DurationMs.Value) : TimeSpan.Zero
            })
            .FirstOrDefaultAsync();
    }

    // Helper methods
    
    /// <summary>
    /// Reads the file, and finds its columns and the order of its dates when they were not chosen.
    /// </summary>
    private static async Task<ImportedFile> ReadFileAsync(Stream fileStream, CsvMappingDto mapping)
    {
        var file = await ImportedFile.ReadAsync(fileStream, mapping.Delimiter, mapping.SkipFirstRow);
        if (mapping.ColumnMapping == null || mapping.ColumnMapping.Count == 0)
        {
            mapping.ColumnMapping = file.HasHeaders
                ? ImportedColumns.Detect(file.Headers)
                : ImportedColumns.Guess(file.Headers, file.Rows.ConvertAll(row => row.Values));
        }

        mapping.DayFirst ??= ImportedDate.FindDayFirst(NextStepDates(file, mapping)) ?? true;
        return file;
    }

    private static IEnumerable<string> NextStepDates(ImportedFile file, CsvMappingDto mapping)
    {
        var column = mapping.ColumnMapping.FirstOrDefault(entry => entry.Value.Equals("nextstepdate", StringComparison.OrdinalIgnoreCase)).Key;
        return column == null ? [] : file.Rows.Select(row => row.Values.GetValueOrDefault(column, string.Empty));
    }
    
    /// <summary>"Marie-Ève Côté Roy" and "Côté Roy, Marie-Ève" are the same person.</summary>
    private static (string FirstName, string LastName) SplitName(string name)
    {
        var comma = name.IndexOf(',');
        if (comma >= 0)
        {
            return (name[(comma + 1)..].Trim(), name[..comma].Trim());
        }

        var space = name.IndexOf(' ');
        return space < 0 ? (name, string.Empty) : (name[..space], name[(space + 1)..].Trim());
    }

    private ImportRowDto MapToImportRow(Dictionary<string, string> row, int rowNumber, CsvMappingDto mapping)
    {
        var importRow = new ImportRowDto
        {
            RowNumber = rowNumber,
            IsValid = true
        };

        void Refuse(string message, string code, string? column = null, string? value = null, int? maxLength = null)
        {
            importRow.ValidationErrors.Add(message);
            importRow.Problems.Add(new ImportProblemDto { Code = code, Column = column, Value = value, MaxLength = maxLength });
            importRow.IsValid = false;
        }
        
        // Map fields based on column mapping
        foreach (var map in mapping.ColumnMapping)
        {
            if (row.TryGetValue(map.Key, out var value))
            {
                switch (map.Value.ToLowerInvariant())
                {
                    case "firstname":
                        importRow.FirstName = value;
                        break;
                    case "lastname":
                        importRow.LastName = value;
                        break;
                    case "fullname":
                        (importRow.FirstName, importRow.LastName) = SplitName(value);
                        break;
                    case "email":
                        importRow.Email = value;
                        break;
                    case "phonenumber":
                    case "phone":
                        importRow.PhoneNumber = PhoneNumbers.Normalize(value);
                        break;
                    case "company":
                        importRow.Company = value;
                        break;
                    case "jobtitle":
                    case "title":
                        importRow.JobTitle = value;
                        break;
                    case "estimatedvalue":
                    case "value":
                        if (ImportedNumber.TryReadAmount(value, out var amount))
                        {
                            importRow.EstimatedValue = amount;
                        }
                        else if (!string.IsNullOrWhiteSpace(value))
                        {
                            Refuse($"Ligne {rowNumber}, colonne '{map.Key}': Le montant « {value} » est illisible (exemples : 1234,56 ou 1234.56)", "amountInvalid", map.Key, value);
                        }
                        break;
                    case "probability":
                        if (ImportedNumber.TryReadProbability(value, out var probability))
                        {
                            importRow.Probability = probability;
                        }
                        else if (!string.IsNullOrWhiteSpace(value))
                        {
                            Refuse($"Ligne {rowNumber}, colonne '{map.Key}': La probabilité « {value} » doit être un nombre entier de 0 à 100", "probabilityInvalid", map.Key, value);
                        }
                        break;
                    case "nextstepdate":
                        if (ImportedDate.TryRead(value, mapping.DayFirst ?? true, out var nextStepDate))
                        {
                            importRow.NextStepDate = nextStepDate;
                        }
                        else if (!string.IsNullOrWhiteSpace(value))
                        {
                            Refuse($"Ligne {rowNumber}, colonne '{map.Key}': La date « {value} » est illisible (exemple : 2027-01-31)", "dateInvalid", map.Key, value);
                        }
                        break;
                    case "source":
                        importRow.Source = value;
                        break;
                    case "notes":
                        importRow.Notes = value;
                        break;
                }
            }
        }
        
        // Helper function to get column name from mapping
        string? ColumnOf(string fieldName) => mapping.ColumnMapping.FirstOrDefault(m => m.Value.Equals(fieldName, StringComparison.OrdinalIgnoreCase)).Key;

        string GetColumnName(string fieldName) => ColumnOf(fieldName) ?? fieldName;
        
        // Validate required fields
        // Rule:
        // - Lead must have at least one contact info: Email OR PhoneNumber
        // - A first name, a last name or a company
        var hasEmail = !string.IsNullOrWhiteSpace(importRow.Email);
        var hasPhone = !string.IsNullOrWhiteSpace(importRow.PhoneNumber);

        if (!hasEmail && !hasPhone)
        {
            // FR messages for UI, comments remain in EN
            var emailColumn = GetColumnName("email");
            var phoneColumn = mapping.ColumnMapping.FirstOrDefault(m => 
                m.Value.Equals("phonenumber", StringComparison.OrdinalIgnoreCase) || 
                m.Value.Equals("phone", StringComparison.OrdinalIgnoreCase)).Key ?? "Phone";
            Refuse($"Ligne {rowNumber}: Au moins un moyen de contact (Email '{emailColumn}' ou Téléphone '{phoneColumn}') est requis", "contactRequired");
        }
        
        // Validate email format only when provided
        if (hasEmail && !IsValidEmail(importRow.Email!))
        {
            var emailColumn = GetColumnName("email");
            Refuse($"Ligne {rowNumber}, colonne '{emailColumn}': Le format de l'email est invalide ({importRow.Email})", "emailInvalid", emailColumn, importRow.Email);
        }

        // Name requirement depends on company
        var hasCompany = !string.IsNullOrWhiteSpace(importRow.Company);
        
        if (!hasCompany)
        {
            // One of the two is enough: many lists only have a first name, or one column for the whole name
            if (string.IsNullOrWhiteSpace(importRow.FirstName) && string.IsNullOrWhiteSpace(importRow.LastName))
            {
                var nameColumn = ColumnOf("fullname") ?? ColumnOf("lastname") ?? ColumnOf("firstname");
                Refuse($"Ligne {rowNumber}: Un nom ou une entreprise est requis", "nameRequired", nameColumn);
            }
        }
        
        // Validate field lengths
        if (!string.IsNullOrWhiteSpace(importRow.Email) && importRow.Email.Length > 255)
        {
            var emailColumn = GetColumnName("email");
            Refuse($"Ligne {rowNumber}, colonne '{emailColumn}': L'email dépasse 255 caractères", "tooLong", emailColumn, maxLength: 255);
        }
        
        if (!string.IsNullOrWhiteSpace(importRow.FirstName) && importRow.FirstName.Length > 100)
        {
            var firstNameColumn = GetColumnName("firstname");
            Refuse($"Ligne {rowNumber}, colonne '{firstNameColumn}': Le prénom dépasse 100 caractères", "tooLong", firstNameColumn, maxLength: 100);
        }
        
        if (!string.IsNullOrWhiteSpace(importRow.LastName) && importRow.LastName.Length > 100)
        {
            var lastNameColumn = GetColumnName("lastname");
            Refuse($"Ligne {rowNumber}, colonne '{lastNameColumn}': Le nom dépasse 100 caractères", "tooLong", lastNameColumn, maxLength: 100);
        }
        
        if (!string.IsNullOrWhiteSpace(importRow.PhoneNumber) && importRow.PhoneNumber.Length > 20)
        {
            var phoneColumn = mapping.ColumnMapping.FirstOrDefault(m => 
                m.Value.Equals("phonenumber", StringComparison.OrdinalIgnoreCase) || 
                m.Value.Equals("phone", StringComparison.OrdinalIgnoreCase)).Key ?? "Phone";
            Refuse($"Ligne {rowNumber}, colonne '{phoneColumn}': Le téléphone dépasse 20 caractères", "tooLong", phoneColumn, maxLength: 20);
        }
        
        if (!string.IsNullOrWhiteSpace(importRow.Company) && importRow.Company.Length > 200)
        {
            var companyColumn = GetColumnName("company");
            Refuse($"Ligne {rowNumber}, colonne '{companyColumn}': L'entreprise dépasse 200 caractères", "tooLong", companyColumn, maxLength: 200);
        }
        
        foreach (var (field, value, maxLength) in new[]
        {
            ("jobtitle", importRow.JobTitle, 100),
            ("source", importRow.Source, 50),
            ("notes", importRow.Notes, Lead.NotesMaxLength)
        })
        {
            if (value?.Length > maxLength)
            {
                Refuse($"Ligne {rowNumber}, colonne '{GetColumnName(field)}': Le texte dépasse {maxLength} caractères", "tooLong", GetColumnName(field), maxLength: maxLength);
            }
        }
        
        return importRow;
    }
    
    private bool IsValidEmail(string email)
    {
        try
        {
            var addr = new System.Net.Mail.MailAddress(email);
            return addr.Address == email;
        }
        catch
        {
            return false;
        }
    }
    
    private string ConvertToGoogleSheetsCsvUrl(string sheetUrl)
    {
        // Extract spreadsheet ID from various Google Sheets URL formats
        var match = Regex.Match(sheetUrl, @"/spreadsheets/d/([a-zA-Z0-9-_]+)");
        if (!match.Success)
        {
            throw new ArgumentException("Invalid Google Sheets URL");
        }
        
        var spreadsheetId = match.Groups[1].Value;
        
        // Extract gid (sheet ID) if present
        var gidMatch = Regex.Match(sheetUrl, @"[#&]gid=([0-9]+)");
        var gid = gidMatch.Success ? gidMatch.Groups[1].Value : "0";
        
        // Build CSV export URL
        return $"https://docs.google.com/spreadsheets/d/{spreadsheetId}/export?format=csv&gid={gid}";
    }
}

