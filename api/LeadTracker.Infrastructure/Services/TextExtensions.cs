using System.Globalization;
using System.Text;

namespace LeadTracker.Infrastructure.Services;

internal static class TextExtensions
{
    /// <summary>The text, cut with "..." when the database would refuse its length.</summary>
    public static string Shorten(this string text, int maxLength)
    {
        if (text.Length <= maxLength)
        {
            return text;
        }

        var end = maxLength - 3;
        if (char.IsHighSurrogate(text[end - 1])) // Half an emoji can't be saved
        {
            end--;
        }

        return text[..end] + "...";
    }

    /// <summary>
    /// The accents of French, whether they are part of the letter or follow it. String.Normalize does nothing
    /// on a server without language data.
    /// </summary>
    public static string WithoutAccents(this string text)
    {
        const string accented = "àâäçéèêëîïôöùûüÿÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ";
        const string plain = "aaaceeeeiioouuuyAAACEEEEIIOOUUUY";
        var result = new StringBuilder(text.Length);
        foreach (var character in text)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(character) != UnicodeCategory.NonSpacingMark)
            {
                var index = accented.IndexOf(character);
                result.Append(index < 0 ? character : plain[index]);
            }
        }
        return result.ToString();
    }
}
