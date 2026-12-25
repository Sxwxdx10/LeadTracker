using System.Globalization;
using System.Text.RegularExpressions;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Reads the amounts and percentages of an import file the French and the English way,
/// whatever the language of the server.
/// </summary>
internal static partial class ImportedNumber
{
    // The largest amount the database column holds.
    private const decimal MaxAmount = 9999999999999999.99m;

    public static bool TryReadAmount(string text, out decimal amount)
    {
        var number = Spaces().Replace(Currency().Replace(text, string.Empty), " ");

        // An amount has at most two decimals, so 1,234 is one thousand two hundred thirty-four.
        if (CommaThousands().IsMatch(number))
        {
            number = number.Replace(",", string.Empty);
        }
        else if (DotThousands().IsMatch(number))
        {
            number = number.Replace(".", string.Empty).Replace(',', '.');
        }
        else if (SpaceThousands().IsMatch(number))
        {
            number = number.Replace(" ", string.Empty).Replace(',', '.');
        }
        else
        {
            amount = 0;
            return false;
        }

        return decimal.TryParse(number, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out amount) && amount <= MaxAmount;
    }

    /// <summary>
    /// A probability is a whole number from 0 to 100, with or without a percent sign.
    /// </summary>
    public static bool TryReadProbability(string text, out int probability)
    {
        probability = 0;
        if (!TryReadAmount(text.TrimEnd().TrimEnd('%').TrimEnd(), out var number) || number > 100 || number != decimal.Truncate(number))
        {
            return false;
        }

        probability = (int)number;
        return true;
    }

    [GeneratedRegex(@"^(?:[$€£\s]|CAD|USD|EUR|CA|US)+|(?:[$€£\s]|CAD|USD|EUR|CA|US)+$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Currency();

    [GeneratedRegex(@"\s")]
    private static partial Regex Spaces();

    // 1,234 and 1,234,567.89
    [GeneratedRegex(@"^[1-9][0-9]{0,2}(,[0-9]{3})+(\.[0-9]+)?$")]
    private static partial Regex CommaThousands();

    // 1.234,56 and 1.234.567
    [GeneratedRegex(@"^[1-9][0-9]{0,2}((\.[0-9]{3})+,[0-9]+|(\.[0-9]{3}){2,})$")]
    private static partial Regex DotThousands();

    // 1234.56, 1234,56 and 1 234,56. Not 1.234, which is 1234 for some and 1.23 for others: it is reported.
    [GeneratedRegex(@"^(?![1-9][0-9]{0,2}\.[0-9]{3}$)([0-9]+|[1-9][0-9]{0,2}( [0-9]{3})+)([.,][0-9]+)?$")]
    private static partial Regex SpaceThousands();
}
