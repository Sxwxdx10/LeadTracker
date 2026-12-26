using System.Globalization;
using System.Text.RegularExpressions;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Reads the dates of an import file, whether they are written the French or the English way.
/// </summary>
internal static partial class ImportedDate
{
    private static readonly (CultureInfo Language, string[] Formats)[] Written =
    [
        (Language("fr"), ["d MMMM yyyy", "d MMM yyyy", "d MMM. yyyy", "d-MMM-yyyy", "d-MMM.-yyyy", "'1er' MMMM yyyy"]),
        (Language("en"), ["MMMM d, yyyy", "MMM d, yyyy", "MMMM d yyyy", "MMM d yyyy", "d MMMM yyyy", "d MMM yyyy", "d-MMM-yyyy"]),
    ];

    /// <summary>
    /// Whether the day comes before the month in dates such as 03/04/2027. Null when nothing in the column tells, or
    /// when its dates disagree.
    /// </summary>
    public static bool? FindDayFirst(IEnumerable<string> dates) => FindDayFirst(dates, out _);

    public static bool? FindDayFirst(IEnumerable<string> dates, out bool disagree)
    {
        var numbers = dates.Select(date => Numeric().Match(WithoutHour(date))).Where(match => match.Success).ToList();
        var dayFirst = numbers.Any(match => int.Parse(match.Groups[1].ValueSpan, CultureInfo.InvariantCulture) > 12);
        var monthFirst = numbers.Any(match => int.Parse(match.Groups[2].ValueSpan, CultureInfo.InvariantCulture) > 12);
        disagree = dayFirst && monthFirst;
        return dayFirst == monthFirst ? null : dayFirst;
    }

    /// <summary>Whether reading the day or the month first gives different dates.</summary>
    public static bool IsNumeric(string date) => Numeric().IsMatch(WithoutHour(date));

    public static bool TryRead(string text, bool dayFirst, out DateOnly date)
    {
        // A spreadsheet can add an hour to a date: only the day matters.
        text = WithoutHour(text);
        if (DateOnly.TryParseExact(text, ["yyyy-M-d", "yyyy/M/d", "yyyy.M.d"], CultureInfo.InvariantCulture, DateTimeStyles.None, out date))
        {
            return true;
        }

        if (Numeric().Match(text) is { Success: true } match)
        {
            var (day, month) = dayFirst ? (match.Groups[1].Value, match.Groups[2].Value) : (match.Groups[2].Value, match.Groups[1].Value);
            return DateOnly.TryParseExact($"{match.Groups[3].Value}-{month}-{day}", "yyyy-M-d", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);
        }

        foreach (var (language, formats) in Written)
        {
            if (DateOnly.TryParseExact(text, formats, language, DateTimeStyles.AllowWhiteSpaces, out date))
            {
                return true;
            }
        }

        return false;
    }

    private static string WithoutHour(string text) => Hour().Replace(text.Trim(), string.Empty);

    /// <summary>The months are listed here because a server without language data only knows them in English.</summary>
    private static CultureInfo Language(string name)
    {
        var language = (CultureInfo)CultureInfo.InvariantCulture.Clone();
        if (name == "fr")
        {
            string[] months = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre", ""];
            string[] shortMonths = ["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc", ""];
            language.DateTimeFormat.MonthNames = language.DateTimeFormat.MonthGenitiveNames = months;
            language.DateTimeFormat.AbbreviatedMonthNames = language.DateTimeFormat.AbbreviatedMonthGenitiveNames = shortMonths;
        }
        return language;
    }

    [GeneratedRegex(@"^([0-9]{1,2})[/.-]([0-9]{1,2})[/.-]([0-9]{4})$")]
    private static partial Regex Numeric();

    [GeneratedRegex(@"[T ][0-9]{1,2}[:h][0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?\s*([AaPp]\.?[Mm]\.?|Z)?$")]
    private static partial Regex Hour();
}
