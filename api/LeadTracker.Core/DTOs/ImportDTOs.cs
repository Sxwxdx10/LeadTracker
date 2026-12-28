using System.ComponentModel.DataAnnotations;

namespace LeadTracker.Core.DTOs;

/// <summary>
/// DTO for preview of import data before actual import
/// </summary>
public class ImportPreviewDto
{
    public int TotalRows { get; set; }
    public int ValidRows { get; set; }

    /// <summary>
    /// Valid rows already in the leads, or higher in the file: same email, or same phone number and name without one
    /// </summary>
    public int DuplicateRows { get; set; }

    /// <summary>
    /// The first rows, and the rows that will be skipped wherever they are in the file, in its order
    /// </summary>
    public List<ImportRowDto> PreviewRows { get; set; } = new();
    public List<string> Errors { get; set; } = new();
    public List<string> Warnings { get; set; } = new();

    /// <summary>
    /// The columns of the file, with the field each one fills
    /// </summary>
    public List<ImportColumnDto> Columns { get; set; } = new();

    /// <summary>
    /// How the next-step dates such as 03/04/2027 were read. Null when there are none.
    /// </summary>
    public bool? DayFirst { get; set; }

    /// <summary>
    /// Nothing in the file tells the day from the month, and the user did not choose
    /// </summary>
    public bool DayFirstIsAGuess { get; set; }

    /// <summary>
    /// Some dates can only be read day first, and others only month first
    /// </summary>
    public bool DatesDisagree { get; set; }

    /// <summary>
    /// Leads to create whose next step would already be late
    /// </summary>
    public int PastDates { get; set; }
}

/// <summary>
/// A column of the file to import
/// </summary>
public class ImportColumnDto
{
    public string Name { get; set; } = string.Empty;

    /// <summary>Null when the column is not imported</summary>
    public string? Field { get; set; }

    /// <summary>The first value of the column, to recognize it</summary>
    public string? Sample { get; set; }
}

/// <summary>
/// Why a row can't be imported, for the app to say it in the user's language
/// </summary>
public class ImportProblemDto
{
    /// <summary>contactRequired, nameRequired, emailInvalid, amountInvalid, probabilityInvalid, dateInvalid or tooLong</summary>
    public string Code { get; set; } = string.Empty;
    public string? Column { get; set; }
    public string? Value { get; set; }
    public int? MaxLength { get; set; }
}

/// <summary>
/// The next step of the imported leads
/// </summary>
public class ImportNextStepDto
{
    /// <summary>{lead} is replaced by the name of the lead</summary>
    [Required]
    [MaxLength(200)]
    public string Title { get; set; } = "Relancer {lead}";

    [Required]
    [MaxLength(20)]
    public string Type { get; set; } = "Follow-up";

    /// <summary>For every lead whose row has no date of its own. Without it, only the rows with a date get a next step.</summary>
    public DateTime? DueDate { get; set; }

    /// <summary>The user who imports, unless someone else is chosen</summary>
    public Guid? AssignedUserId { get; set; }

    /// <summary>Where the dates of the rows end, such as America/Toronto. The organization's when empty.</summary>
    [MaxLength(100)]
    public string? TimeZone { get; set; }
}

/// <summary>
/// Individual row in import preview
/// </summary>
public class ImportRowDto
{
    public int RowNumber { get; set; }
    public string? FirstName { get; set; }
    public string? LastName { get; set; }
    public string? Email { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Company { get; set; }
    public string? JobTitle { get; set; }
    public string? Title { get; set; }
    public decimal? EstimatedValue { get; set; }
    public int? Probability { get; set; }
    public string? Source { get; set; }
    public string? Notes { get; set; }
    public DateOnly? NextStepDate { get; set; }
    public bool IsValid { get; set; }
    public List<string> ValidationErrors { get; set; } = new();
    public List<ImportProblemDto> Problems { get; set; } = new();

    /// <summary>The lead is already saved, or higher in the file: same email, or same phone number and name without one</summary>
    public bool IsDuplicate { get; set; }

    /// <summary>The row of the file with the same lead. Null when it is already saved.</summary>
    public int? DuplicateOfRow { get; set; }
}

/// <summary>
/// Result of import operation
/// </summary>
public class ImportResultDto
{
    public Guid ImportId { get; set; }
    public int TotalProcessed { get; set; }
    public int SuccessCount { get; set; }
    public int ErrorCount { get; set; }
    public int DuplicateCount { get; set; }
    public int SkippedCount { get; set; }

    /// <summary>Leads created with a next step</summary>
    public int NextStepCount { get; set; }
    public List<ImportErrorDto> Errors { get; set; } = new();
    public List<Guid> CreatedLeadIds { get; set; } = new();
    public DateTime ImportedAt { get; set; }
}

/// <summary>
/// Individual error during import
/// </summary>
public class ImportErrorDto
{
    public int RowNumber { get; set; }
    public string Error { get; set; } = string.Empty;
    public Dictionary<string, string> RowData { get; set; } = new();
}

/// <summary>
/// CSV column mapping configuration
/// </summary>
public class CsvMappingDto
{
    /// <summary>
    /// Maps CSV column names to Lead entity property names
    /// Key: CSV column name, Value: Lead property name
    /// Empty: found from the headers
    /// </summary>
    public Dictionary<string, string> ColumnMapping { get; set; } = new();
    
    public bool SkipFirstRow { get; set; } = true;
    
    /// <summary>
    /// Empty: found in the file
    /// </summary>
    [MaxLength(5)]
    public string? Delimiter { get; set; }
    
    public string? Encoding { get; set; } = "UTF-8";
    
    public Guid? DefaultStageId { get; set; }
    
    public bool SkipDuplicates { get; set; } = true;

    /// <summary>
    /// Whether the day comes before the month in dates such as 03/04/2027. Empty: found in the file
    /// </summary>
    public bool? DayFirst { get; set; }

    public ImportNextStepDto? NextStep { get; set; }
}

/// <summary>
/// Google Sheets mapping configuration
/// </summary>
public class SheetMappingDto
{
    [Required]
    [Url]
    public string SheetUrl { get; set; } = string.Empty;
    
    public string? SheetName { get; set; }
    
    public string? Range { get; set; } // e.g., "A1:F100"
    
    public Dictionary<string, string> ColumnMapping { get; set; } = new();
    
    public bool SkipFirstRow { get; set; } = true;
    
    public Guid? DefaultStageId { get; set; }
    
    public bool SkipDuplicates { get; set; } = true;

    /// <summary>
    /// Whether the day comes before the month in dates such as 03/04/2027. Empty: found in the file
    /// </summary>
    public bool? DayFirst { get; set; }

    public ImportNextStepDto? NextStep { get; set; }
}

/// <summary>
/// Extracted lead data from screenshot OCR
/// </summary>
public class ExtractedLeadDto
{
    public string? FirstName { get; set; }
    public string? LastName { get; set; }
    public string? Email { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Company { get; set; }
    public string? JobTitle { get; set; }
    public string? Address { get; set; }
    public string? Website { get; set; }
    
    /// <summary>
    /// OCR confidence score (0-1)
    /// </summary>
    public float Confidence { get; set; }
    
    /// <summary>
    /// Raw extracted text
    /// </summary>
    public string? RawText { get; set; }
    
    /// <summary>
    /// Confidence per field
    /// </summary>
    public Dictionary<string, float> FieldConfidence { get; set; } = new();
}

/// <summary>
/// Request to extract lead from screenshot (used in service layer)
/// </summary>
public class ScreenshotImportRequest
{
    [Required]
    public Stream ImageStream { get; set; } = null!;
    
    [Required]
    public string FileName { get; set; } = string.Empty;
    
    public string ContentType { get; set; } = "image/jpeg";
    
    public bool AutoCreate { get; set; } = false;
    
    public Guid? DefaultStageId { get; set; }
}

/// <summary>
/// Import history entry response
/// </summary>
public class ImportHistoryDto
{
    public Guid Id { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string Source { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int SuccessCount { get; set; }
    public int ErrorCount { get; set; }
    public int DuplicateCount { get; set; }
    public string? ErrorDetails { get; set; }
    public Guid ImportedByUserId { get; set; }
    public string? ImportedByUserName { get; set; }
    public DateTime ImportedAt { get; set; }
    public TimeSpan Duration { get; set; }
}

/// <summary>
/// Request to import from Google Sheets
/// </summary>
public class GoogleSheetsImportRequest
{
    [Required]
    [Url]
    public string SheetUrl { get; set; } = string.Empty;
    
    public SheetMappingDto Mapping { get; set; } = new();
    
    public bool PreviewOnly { get; set; } = false;
}

/// <summary>
/// Request to import from CSV (used in service layer)
/// </summary>
public class CsvImportRequest
{
    [Required]
    public Stream FileStream { get; set; } = null!;
    
    [Required]
    public string FileName { get; set; } = string.Empty;
    
    public CsvMappingDto Mapping { get; set; } = new();
    
    public bool PreviewOnly { get; set; } = false;
}

/// <summary>
/// Batch create leads request
/// </summary>
public class BatchCreateLeadsRequest
{
    [Required]
    [MinLength(1)]
    public List<CreateLeadDto> Leads { get; set; } = new();
    
    public bool SkipDuplicates { get; set; } = true;
    
    public Guid? DefaultStageId { get; set; }
}

