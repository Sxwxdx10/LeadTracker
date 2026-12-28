using System.Text.RegularExpressions;

namespace LeadTracker.Core;

/// <summary>
/// Phone numbers as they are stored: "+" and 8 to 15 digits. The web app has the same rules in lib/leadText.ts.
/// </summary>
public static partial class PhoneNumbers
{
    /// <summary>
    /// "(514) 555-1234" becomes "+15145551234": a number without its country can only be from Canada or the United
    /// States. A text that is not a phone number is returned as it is, for the validation or the user to see.
    /// </summary>
    public static string? Normalize(string? phoneNumber)
    {
        if (string.IsNullOrWhiteSpace(phoneNumber) || !Written().IsMatch(phoneNumber))
        {
            return phoneNumber;
        }

        var isInternational = International().IsMatch(phoneNumber);
        // "+44 (0)20": the zero is only dialled inside the country
        var digits = string.Concat((isInternational ? ZeroInside().Replace(phoneNumber, "") : phoneNumber).Where(char.IsAsciiDigit));
        if (isInternational && digits.StartsWith("00", StringComparison.Ordinal))
        {
            digits = digits[2..];
        }

        if (isInternational && !digits.StartsWith('1'))
        {
            return digits.Length is >= 8 and <= 15 && digits[0] != '0' ? $"+{digits}" : phoneNumber;
        }

        var national = digits.Length == 11 && digits[0] == '1' ? digits[1..] : digits;
        return national.Length == 10 && national[0] >= '2' ? $"+1{national}" : phoneNumber;
    }

    /// <summary>Digits and what separates them. An extension, such as "poste 12", would change the number.</summary>
    [GeneratedRegex(@"^[+0-9 ().\-\u00A0\u202F]+$")]
    private static partial Regex Written();

    [GeneratedRegex(@"^\s*\(?\s*(?:\+|00)")]
    private static partial Regex International();

    [GeneratedRegex(@"\(\s*0\s*\)")]
    private static partial Regex ZeroInside();
}
