using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Finds which lead field each column of an import file holds, from its French or English header.
/// </summary>
internal static partial class ImportedColumns
{
    // Declared first: the names below are normalized with it.
    private static readonly HashSet<string> Articles = ["l", "d", "la", "le", "les", "de", "du", "des", "of", "the"];

    // A header can name two fields, as in "Nom de l'entreprise" or "Company email": the first one listed wins.
    private static readonly (string Field, string[] Names)[] Fields =
    [
        ("firstname", Names("prénom", "first name", "firstname", "fname")),
        ("email", Names("courriel", "email", "e-mail", "mail")),
        ("phonenumber", Names("téléphone", "phone", "phone number", "phonenumber", "tél", "cellulaire", "cell", "mobile", "portable")),
        ("jobtitle", Names("poste", "job title", "jobtitle", "titre", "title", "fonction", "position")),
        ("estimatedvalue", Names("valeur", "montant", "value", "amount", "valeur estimée", "montant estimé", "estimated value", "estimatedvalue")),
        ("probability", Names("probabilité", "probability", "chance")),
        ("source", Names("source", "origine", "provenance")),
        ("nextstepdate", Names(
            "date de la prochaine étape", "next step date", "date of the next step", "date de relance", "follow-up date", "date de suivi",
            "date de la prochaine action", "next action date", "date de rappel", "reminder date")),
        ("notes", Names("note", "commentaire", "comment", "remarque", "description")),
        ("company", Names(
            "nom de l'entreprise", "nom de la société", "nom de la compagnie", "nom de l'organisation", "company name", "companyname",
            "entreprise", "société", "compagnie", "company", "organisation", "organization", "raison sociale", "organisme")),
        ("lastname", Names("nom de famille", "last name", "lastname", "lname", "surname", "nom")),
    ];

    // "Phone 1 - Type" or "Statut du courriel" describe another column.
    private static readonly HashSet<string> Descriptions = [.. Names("type", "label", "libellé", "étiquette", "statut", "status")];

    public static Dictionary<string, string> Detect(IEnumerable<string> headers)
    {
        var mapping = new Dictionary<string, string>();
        var columns = headers
            .Distinct()
            .Select(header => (Header: header, Name: Normalize(header)))
            .Where(column => !column.Name.Split(' ').Any(Descriptions.Contains))
            .Select(column => (column.Header, column.Name, Field: Fields.FirstOrDefault(field => field.Names.Any(name => $" {column.Name} ".Contains($" {name} ", StringComparison.Ordinal)))))
            .Where(column => column.Field.Field != null)
            .GroupBy(column => column.Field.Field);

        foreach (var candidates in columns)
        {
            // One column per field: the closest name, then the first one in the file.
            var closest = candidates.MinBy(column => Array.IndexOf(column.Field.Names, column.Name) is var rank and >= 0 ? rank : int.MaxValue);
            mapping[closest.Header] = candidates.Key;
        }

        return mapping;
    }

    private static string[] Names(params string[] names) => names.Select(Normalize).ToArray();

    /// <summary>
    /// "Nom de l’entreprise" and "NOM ENTREPRISE" become "nom entreprise", "FirstName" becomes "first name".
    /// </summary>
    private static string Normalize(string header)
    {
        var words = Words().Matches(CapitalInsideWord().Replace(WithoutAccents(header), " "))
            .Select(word => word.Value.ToLowerInvariant())
            .Where(word => !Articles.Contains(word))
            .Select(word => word.Length > 1 ? word.TrimEnd('s') : word);
        return string.Join(' ', words);
    }

    /// <summary>
    /// The accents of French, whether they are part of the letter or follow it. String.Normalize does nothing
    /// on a server without language data.
    /// </summary>
    private static string WithoutAccents(string text)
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

    [GeneratedRegex("[a-zA-Z]+|[0-9]+")]
    private static partial Regex Words();

    [GeneratedRegex("(?<=[a-z0-9])(?=[A-Z])")]
    private static partial Regex CapitalInsideWord();
}
