using System.Globalization;
using System.Text;
using CsvHelper;
using CsvHelper.Configuration;
using ExcelDataReader;

namespace LeadTracker.Infrastructure.Services;

/// <summary>A row under its column names, and its number in the file.</summary>
internal sealed record ImportedRow(int Number, Dictionary<string, string> Values);

/// <summary>
/// The columns and rows of an Excel or CSV file, or of cells pasted from a spreadsheet, whichever program made them.
/// </summary>
/// <param name="HasHeaders">False when the first row is already a lead: the columns are then called "#1", "#2"...</param>
internal sealed record ImportedFile(IReadOnlyList<string> Headers, List<ImportedRow> Rows, bool HasHeaders)
{
    // A small Excel file can hold a huge sheet once it is unpacked.
    private const int MaxExcelCells = 2_000_000;

    // A comma comes last: next to another separator, it is part of a name or an amount.
    private static readonly char[] Delimiters = [';', '\t', '|', ','];

    // Google answers with its sign-in page when a sheet is private.
    private static readonly string[] WebPageStarts = ["<!doctype html", "<html"];

    // ExcelDataReader looks for Windows-1252 by its number, which .NET only knows once it is registered
    static ImportedFile() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    public static async Task<ImportedFile> ReadAsync(Stream file, string? delimiter, bool hasHeaders)
    {
        using var bytes = new MemoryStream();
        await file.CopyToAsync(bytes);

        var rows = IsExcel(bytes) ? ReadExcel(bytes) : ReadCsv(ReadText(bytes), delimiter);

        // A list without titles must not lose its first lead
        hasHeaders = hasHeaders && !(rows.Count > 0 && rows[0].Cells.Any(cell => ImportedColumns.IsEmail(cell) || ImportedColumns.IsPhone(cell)));
        var width = rows.Count == 0 ? 0 : rows.Max(row => row.Cells.Length);
        var titles = hasHeaders && rows.Count > 0 ? rows[0].Cells : [];
        var names = DistinctNames(Enumerable.Range(0, width).Select(index => titles.ElementAtOrDefault(index) ?? string.Empty)).ToList();

        return new ImportedFile(
            names,
            rows.Skip(hasHeaders ? 1 : 0)
                .Select(row => new ImportedRow(row.Number, names.Select((name, index) => (name, Value: row.Cells.ElementAtOrDefault(index) ?? string.Empty)).ToDictionary(cell => cell.name, cell => cell.Value)))
                .ToList(),
            hasHeaders);
    }

    private static List<(int Number, string[] Cells)> ReadCsv(string text, string? delimiter)
    {
        if (WebPageStarts.Any(start => text.AsSpan().TrimStart().StartsWith(start, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InvalidDataException("Une page web a été reçue au lieu d'un fichier CSV. Une feuille Google doit être accessible à toute personne disposant du lien.");
        }

        using var csv = new CsvParser(new StringReader(text), new CsvConfiguration(CultureInfo.InvariantCulture)
        {
            Delimiter = string.IsNullOrEmpty(delimiter) ? FindDelimiter(text) : delimiter,
            TrimOptions = TrimOptions.Trim,
            BadDataFound = null
        });

        var rows = new List<(int, string[])>();
        while (csv.Read())
        {
            rows.Add((rows.Count + 1, csv.Record!.Select(cell => cell.Trim()).ToArray()));
        }
        return rows;
    }

    /// <summary>An .xlsx is a zip, an .xls an older container. The content says so, whatever the name of the file.</summary>
    private static bool IsExcel(MemoryStream file)
    {
        var start = file.GetBuffer().AsSpan(0, (int)Math.Min(file.Length, 4));
        return start.SequenceEqual("PK\x03\x04"u8) || start.SequenceEqual((ReadOnlySpan<byte>)[0xD0, 0xCF, 0x11, 0xE0]);
    }

    /// <summary>The first sheet that holds something, without its empty rows.</summary>
    private static List<(int Number, string[] Cells)> ReadExcel(MemoryStream file)
    {
        file.Position = 0;
        var cellsRead = 0;
        try
        {
            using var excel = ExcelReaderFactory.CreateReader(file, new ExcelReaderConfiguration { LeaveOpen = true });
            do
            {
                var rows = new List<(int, string[])>();
                for (var number = 1; excel.Read(); number++)
                {
                    cellsRead += Math.Max(excel.FieldCount, 1);
                    if (cellsRead > MaxExcelCells)
                    {
                        throw new InvalidDataException("Ce fichier Excel est trop grand. Séparez-le en plusieurs fichiers.");
                    }

                    var cells = Enumerable.Range(0, excel.FieldCount).Select(index => ReadCell(excel, index)).ToArray();
                    if (cells.Any(cell => cell.Length > 0))
                    {
                        rows.Add((number, cells));
                    }
                }
                if (rows.Count > 0)
                {
                    return rows;
                }
            } while (excel.NextResult());
            return [];
        }
        catch (Exception ex) when (cellsRead <= MaxExcelCells && ex is ExcelDataReader.Exceptions.ExcelReaderException or System.Xml.XmlException or InvalidDataException)
        {
            throw new InvalidDataException("Ce fichier Excel ne peut pas être lu. Il est peut-être endommagé ou protégé par un mot de passe.", ex);
        }
    }

    private static string ReadCell(IExcelDataReader excel, int index) => excel.GetValue(index) switch
    {
        null => string.Empty,
        DateTime date => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        // 75 % is stored as 0.75
        double number when excel.GetNumberFormatString(index)?.Contains('%') == true => $"{Written(number * 100)} %",
        double number => Written(number),
        var value => Convert.ToString(value, CultureInfo.InvariantCulture)!.Trim()
    };

    /// <summary>Without an exponent: a phone number is often stored as a number.</summary>
    private static string Written(double number) => Math.Round(number, 6).ToString("0.######", CultureInfo.InvariantCulture);

    /// <summary>
    /// Every column can be chosen: a repeated "Email" becomes "Email (2)", and a third column without a name "#3".
    /// </summary>
    private static IEnumerable<string> DistinctNames(IEnumerable<string> headers)
    {
        var names = new HashSet<string>();
        foreach (var (header, index) in headers.Select((header, index) => (header, index)))
        {
            var name = header.Length > 0 ? header : $"#{index + 1}";
            for (var number = 2; !names.Add(name); number++)
            {
                name = $"{header} ({number})";
            }
            yield return name;
        }
    }

    /// <summary>
    /// Excel saves a plain CSV in Windows-1252, where accents are not valid UTF-8.
    /// </summary>
    private static string ReadText(MemoryStream bytes)
    {
        try
        {
            return Decode(bytes, new UTF8Encoding(false, throwOnInvalidBytes: true));
        }
        catch (DecoderFallbackException)
        {
            return Decode(bytes, CodePagesEncodingProvider.Instance.GetEncoding(1252)!);
        }
    }

    private static string Decode(MemoryStream bytes, Encoding encoding)
    {
        bytes.Position = 0;
        using var reader = new StreamReader(bytes, encoding, detectEncodingFromByteOrderMarks: true, leaveOpen: true);
        return reader.ReadToEnd();
    }

    /// <summary>
    /// The separator found most often in the first line, outside quotes.
    /// </summary>
    private static string FindDelimiter(string text)
    {
        var counts = new int[Delimiters.Length];
        var quoted = false;
        foreach (var character in text.TrimStart('\r', '\n'))
        {
            if (character == '"')
            {
                quoted = !quoted;
            }
            else if (!quoted && character is '\r' or '\n')
            {
                break;
            }
            else if (!quoted && Array.IndexOf(Delimiters, character) is var index and >= 0)
            {
                counts[index]++;
            }
        }

        return counts.Max() == 0 ? "," : Delimiters[Array.IndexOf(counts, counts.Max())].ToString();
    }
}
