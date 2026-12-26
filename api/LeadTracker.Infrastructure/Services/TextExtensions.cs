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
}
