using System.Globalization;
using System.Text;
using CsvHelper;
using CsvHelper.Configuration;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// The columns and rows of a CSV file, whichever spreadsheet saved it.
/// </summary>
internal sealed record ImportedFile(IReadOnlyList<string> Headers, List<Dictionary<string, string>> Rows)
{
    // A comma comes last: next to another separator, it is part of a name or an amount.
    private static readonly char[] Delimiters = [';', '\t', '|', ','];

    // Google answers with its sign-in page when a sheet is private.
    private static readonly string[] WebPageStarts = ["<!doctype html", "<html"];

    public static async Task<ImportedFile> ReadAsync(Stream file, string? delimiter, bool hasHeaders)
    {
        var text = await ReadTextAsync(file);
        if (WebPageStarts.Any(start => text.AsSpan().TrimStart().StartsWith(start, StringComparison.OrdinalIgnoreCase)))
        {
            throw new InvalidDataException("Une page web a été reçue au lieu d'un fichier CSV. Une feuille Google doit être accessible à toute personne disposant du lien.");
        }

        var config = new CsvConfiguration(CultureInfo.InvariantCulture)
        {
            Delimiter = string.IsNullOrEmpty(delimiter) ? FindDelimiter(text) : delimiter,
            HasHeaderRecord = hasHeaders,
            TrimOptions = TrimOptions.Trim,
            MissingFieldFound = null,
            BadDataFound = null
        };
        using var csv = new CsvReader(new StringReader(text), config);

        var headers = new List<string>();
        if (hasHeaders && await csv.ReadAsync())
        {
            csv.ReadHeader();
            headers.AddRange(DistinctNames(csv.HeaderRecord!.Select(header => header.Trim())));
        }

        var rows = new List<Dictionary<string, string>>();
        while (await csv.ReadAsync())
        {
            var row = new Dictionary<string, string>();
            for (var i = 0; i < Math.Max(headers.Count, csv.Parser.Count); i++)
            {
                row.TryAdd(i < headers.Count ? headers[i] : $"Column{i}", csv.GetField(i)?.Trim() ?? string.Empty);
            }
            rows.Add(row);
        }

        return new ImportedFile(headers, rows);
    }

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
    private static async Task<string> ReadTextAsync(Stream file)
    {
        using var bytes = new MemoryStream();
        await file.CopyToAsync(bytes);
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
