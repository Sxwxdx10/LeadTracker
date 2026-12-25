using System.Text.Json;
using System.Text.RegularExpressions;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;

namespace LeadTracker.Infrastructure.Services;

public class LeadImportService : ILeadImportService
{
    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly ILeadService _leadService;
    private readonly ILogger<LeadImportService> _logger;
    private readonly HttpClient _googleSheets;

    public LeadImportService(
        LeadTrackerDbContext context,
        ITenantContext tenantContext,
        ILeadService leadService,
        ILogger<LeadImportService> logger,
        HttpClient googleSheets)
    {
        _context = context;
        _tenantContext = tenantContext;
        _leadService = leadService;
        _logger = logger;
        _googleSheets = googleSheets;
    }

    public async Task<ImportPreviewDto> PreviewCsvImportAsync(Stream fileStream, string fileName, CsvMappingDto mapping)
    {
        var preview = new ImportPreviewDto();
        
        try
        {
            var rows = await ReadRowsAsync(fileStream, mapping);
            preview.TotalRows = rows.Count;
            
            // Validate and convert rows
            var validRows = new List<ImportRowDto>();
            foreach (var (row, index) in rows.Select((r, i) => (r, i)))
            {
                var importRow = MapToImportRow(row, index + (mapping.SkipFirstRow ? 2 : 1), mapping);
                validRows.Add(importRow);
                
                if (importRow.IsValid)
                {
                    preview.ValidRows++;
                }
                else
                {
                    preview.Errors.AddRange(importRow.ValidationErrors);
                }
            }
            
            // Return first 10 rows for preview
            preview.PreviewRows = validRows.Take(10).ToList();
            
            var knownEmails = await LoadKnownEmailsAsync();
            preview.DuplicateRows = validRows.Count(row => row.IsValid && IsDuplicate(row.Email, knownEmails));
            if (preview.DuplicateRows > 0)
            {
                var plural = preview.DuplicateRows > 1 ? "s" : "";
                preview.Warnings.Add($"{preview.DuplicateRows} doublon{plural} : courriel déjà présent dans vos leads ou plus haut dans le fichier"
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

        var history = NewHistory(fileName, source);
        return await SaveImportAsync(history, mapping.SkipDuplicates, mapping.DefaultStageId, async () =>
        {
            try
            {
                var rows = await ReadRowsAsync(fileStream, mapping);
                return rows.Select((row, index) => ToLine(row, index + (mapping.SkipFirstRow ? 2 : 1), source, mapping)).ToList();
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
    private sealed record ImportLine(int RowNumber, CreateLeadDto? Lead, string? Error, Dictionary<string, string> RowData);

    private ImportLine ToLine(Dictionary<string, string> row, int rowNumber, ImportSource source, CsvMappingDto mapping)
    {
        var importRow = MapToImportRow(row, rowNumber, mapping);
        if (!importRow.IsValid)
        {
            return new ImportLine(rowNumber, null, string.Join("; ", importRow.ValidationErrors), row);
        }

        var title = importRow.Title ?? string.Join(" - ", new[] { $"{importRow.FirstName} {importRow.LastName}".Trim(), importRow.Company }.Where(part => !string.IsNullOrWhiteSpace(part)));
        return new ImportLine(rowNumber, new CreateLeadDto
        {
            Title = title.Length > 200 ? title[..197] + "..." : title,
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
        }, null, row);
    }

    /// <summary>
    /// Saves the leads and the history of their import together. If the import is interrupted, none of it is stored,
    /// so the history never shows an import that did not end, and the same file can be imported again.
    /// </summary>
    private async Task<ImportResultDto> SaveImportAsync(ImportHistory history, bool skipDuplicates, Guid? defaultStageId, Func<Task<List<ImportLine>>> readLines)
    {
        var result = new ImportResultDto { ImportId = history.Id, ImportedAt = history.ImportedAt };
        try
        {
            var lines = await readLines();
            history.TotalRows = result.TotalProcessed = lines.Count;
            defaultStageId ??= await _context.Stages.OrderBy(stage => stage.Order).Select(stage => (Guid?)stage.Id).FirstOrDefaultAsync()
                ?? throw new InvalidOperationException("No stages found. Please create at least one stage before importing leads.");

            await using var transaction = await _context.Database.BeginTransactionAsync();
            var knownEmails = skipDuplicates ? await LoadKnownEmailsAsync() : null;
            foreach (var line in lines)
            {
                await SaveLineAsync(line, defaultStageId.Value, knownEmails, result);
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
            return result;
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
    }

    private async System.Threading.Tasks.Task SaveLineAsync(ImportLine line, Guid defaultStageId, HashSet<string>? knownEmails, ImportResultDto result)
    {
        var error = line.Error;
        if (line.Lead is { } lead)
        {
            if (knownEmails != null && IsDuplicate(lead.Email, knownEmails))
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
                result.CreatedLeadIds.Add((await _leadService.CreateLeadAsync(lead)).Id);
                result.SuccessCount++;
                return;
            }
            // The database refuses this row's values. Anything else, such as a lost connection, stops the import.
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: ['2', '2' or '3', ..] })
            {
                _logger.LogWarning(ex, "Row {RowNumber} was refused by the database", line.RowNumber);
                error = $"Ligne {line.RowNumber}: Les données de cette ligne ne peuvent pas être enregistrées";
                if (!string.IsNullOrWhiteSpace(lead.Email))
                {
                    knownEmails?.Remove(lead.Email.Trim());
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

    private async Task<HashSet<string>> LoadKnownEmailsAsync()
    {
        var emails = await _context.Leads.Where(lead => lead.Email != null && lead.Email != "").Select(lead => lead.Email!).ToListAsync();
        return new HashSet<string>(emails.Select(email => email.Trim()), StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Whether the email belongs to a lead or to an earlier row. If not, it does from now on.
    /// </summary>
    private static bool IsDuplicate(string? email, HashSet<string> knownEmails) =>
        !string.IsNullOrWhiteSpace(email) && !knownEmails.Add(email.Trim());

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
        SkipDuplicates = mapping.SkipDuplicates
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
            await _context.EnsureInCurrentTenantAsync<User>(userId);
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
    /// Reads the rows of the file, and finds its columns when none were chosen.
    /// </summary>
    private static async Task<List<Dictionary<string, string>>> ReadRowsAsync(Stream fileStream, CsvMappingDto mapping)
    {
        var file = await ImportedFile.ReadAsync(fileStream, mapping.Delimiter, mapping.SkipFirstRow);
        if (mapping.ColumnMapping == null || mapping.ColumnMapping.Count == 0)
        {
            mapping.ColumnMapping = ImportedColumns.Detect(file.Headers);
        }

        return file.Rows;
    }
    
    private ImportRowDto MapToImportRow(Dictionary<string, string> row, int rowNumber, CsvMappingDto mapping)
    {
        var importRow = new ImportRowDto
        {
            RowNumber = rowNumber,
            IsValid = true
        };
        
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
                    case "email":
                        importRow.Email = value;
                        break;
                    case "phonenumber":
                    case "phone":
                        importRow.PhoneNumber = value;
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
                            importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{map.Key}': Le montant « {value} » est illisible (exemples : 1234,56 ou 1234.56)");
                            importRow.IsValid = false;
                        }
                        break;
                    case "probability":
                        if (ImportedNumber.TryReadProbability(value, out var probability))
                        {
                            importRow.Probability = probability;
                        }
                        else if (!string.IsNullOrWhiteSpace(value))
                        {
                            importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{map.Key}': La probabilité « {value} » doit être un nombre entier de 0 à 100");
                            importRow.IsValid = false;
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
        string GetColumnName(string fieldName)
        {
            var mappingEntry = mapping.ColumnMapping.FirstOrDefault(m => 
                m.Value.Equals(fieldName, StringComparison.OrdinalIgnoreCase));
            return mappingEntry.Key ?? fieldName;
        }
        
        // Validate required fields
        // Rule:
        // - Lead must have at least one contact info: Email OR PhoneNumber
        // - FirstName/LastName are required only if Company is missing
        var hasEmail = !string.IsNullOrWhiteSpace(importRow.Email);
        var hasPhone = !string.IsNullOrWhiteSpace(importRow.PhoneNumber);

        if (!hasEmail && !hasPhone)
        {
            // FR messages for UI, comments remain in EN
            var emailColumn = GetColumnName("email");
            var phoneColumn = mapping.ColumnMapping.FirstOrDefault(m => 
                m.Value.Equals("phonenumber", StringComparison.OrdinalIgnoreCase) || 
                m.Value.Equals("phone", StringComparison.OrdinalIgnoreCase)).Key ?? "Phone";
            importRow.ValidationErrors.Add($"Ligne {rowNumber}: Au moins un moyen de contact (Email '{emailColumn}' ou Téléphone '{phoneColumn}') est requis");
            importRow.IsValid = false;
        }
        
        // Validate email format only when provided
        if (hasEmail && !IsValidEmail(importRow.Email!))
        {
            var emailColumn = GetColumnName("email");
            importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{emailColumn}': Le format de l'email est invalide ({importRow.Email})");
            importRow.IsValid = false;
        }

        // Name requirement depends on company
        var hasCompany = !string.IsNullOrWhiteSpace(importRow.Company);
        
        if (!hasCompany)
        {
            if (string.IsNullOrWhiteSpace(importRow.FirstName))
            {
                var firstNameColumn = GetColumnName("firstname");
                importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{firstNameColumn}': FirstName est requis lorsque Company est vide");
                importRow.IsValid = false;
            }
            
            if (string.IsNullOrWhiteSpace(importRow.LastName))
            {
                var lastNameColumn = GetColumnName("lastname");
                importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{lastNameColumn}': LastName est requis lorsque Company est vide");
                importRow.IsValid = false;
            }
        }
        
        // Validate field lengths
        if (!string.IsNullOrWhiteSpace(importRow.Email) && importRow.Email.Length > 255)
        {
            var emailColumn = GetColumnName("email");
            importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{emailColumn}': L'email dépasse 255 caractères");
            importRow.IsValid = false;
        }
        
        if (!string.IsNullOrWhiteSpace(importRow.FirstName) && importRow.FirstName.Length > 100)
        {
            var firstNameColumn = GetColumnName("firstname");
            importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{firstNameColumn}': Le prénom dépasse 100 caractères");
            importRow.IsValid = false;
        }
        
        if (!string.IsNullOrWhiteSpace(importRow.LastName) && importRow.LastName.Length > 100)
        {
            var lastNameColumn = GetColumnName("lastname");
            importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{lastNameColumn}': Le nom dépasse 100 caractères");
            importRow.IsValid = false;
        }
        
        if (!string.IsNullOrWhiteSpace(importRow.PhoneNumber) && importRow.PhoneNumber.Length > 20)
        {
            var phoneColumn = mapping.ColumnMapping.FirstOrDefault(m => 
                m.Value.Equals("phonenumber", StringComparison.OrdinalIgnoreCase) || 
                m.Value.Equals("phone", StringComparison.OrdinalIgnoreCase)).Key ?? "Phone";
            importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{phoneColumn}': Le téléphone dépasse 20 caractères");
            importRow.IsValid = false;
        }
        
        if (!string.IsNullOrWhiteSpace(importRow.Company) && importRow.Company.Length > 200)
        {
            var companyColumn = GetColumnName("company");
            importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{companyColumn}': L'entreprise dépasse 200 caractères");
            importRow.IsValid = false;
        }
        
        foreach (var (field, value, maxLength) in new[]
        {
            ("jobtitle", importRow.JobTitle, 100),
            ("source", importRow.Source, 50),
            ("notes", importRow.Notes, 2000)
        })
        {
            if (value?.Length > maxLength)
            {
                importRow.ValidationErrors.Add($"Ligne {rowNumber}, colonne '{GetColumnName(field)}': Le texte dépasse {maxLength} caractères");
                importRow.IsValid = false;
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

