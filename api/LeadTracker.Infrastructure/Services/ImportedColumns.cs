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
        ("fullname", Names("nom complet", "prénom et nom", "nom et prénom", "full name", "fullname", "contact name", "nom du contact", "nom du client", "customer name", "client name")),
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
        // Alone: "Company name" and "Last name" are found above
        ("fullname", Names("name")),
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

        // "Nom" is the family name beside "Prénom", and the whole name without it
        var family = mapping.FirstOrDefault(entry => entry.Value == "lastname").Key;
        if (family != null && Normalize(family) == "nom" && !mapping.ContainsValue("firstname") && !mapping.ContainsValue("fullname"))
        {
            mapping[family] = "fullname";
        }

        return mapping;
    }

    /// <summary>
    /// The fields of a list without titles, from what its columns hold. The user can change them in the preview.
    /// </summary>
    public static Dictionary<string, string> Guess(IReadOnlyList<string> columns, IReadOnlyList<Dictionary<string, string>> rows)
    {
        var mapping = new Dictionary<string, string>();
        var texts = new List<string>();
        foreach (var column in columns)
        {
            var values = rows.Select(row => row[column]).Where(value => value.Length > 0).ToList();
            bool Mostly(Func<string, bool> test) => values.Count(test) * 2 > values.Count;
            if (Mostly(IsEmail))
            {
                if (!mapping.ContainsValue("email")) mapping[column] = "email";
            }
            else if (Mostly(IsPhone))
            {
                if (!mapping.ContainsValue("phonenumber")) mapping[column] = "phonenumber";
            }
            else if (Mostly(value => value.Any(char.IsLetter)))
            {
                texts.Add(column);
            }
        }

        bool IsOneWord(string column) => rows.All(row => !row[column].Contains(' '));
        string[] fields = texts.Count > 1 && IsOneWord(texts[0]) && IsOneWord(texts[1]) ? ["firstname", "lastname", "company"] : ["fullname", "company"];
        foreach (var (column, field) in texts.Zip(fields))
        {
            mapping[column] = field;
        }
        return mapping;
    }

    public static bool IsEmail(string text) => EmailAddress().IsMatch(text);

    /// <summary>A phone number with its area code. Shorter numbers could be amounts.</summary>
    public static bool IsPhone(string text) => PhoneNumber().IsMatch(text) && text.Count(char.IsAsciiDigit) is >= 10 and <= 15;

    private static string[] Names(params string[] names) => names.Select(Normalize).ToArray();

    /// <summary>
    /// "Nom de l’entreprise" and "NOM ENTREPRISE" become "nom entreprise", "FirstName" becomes "first name".
    /// </summary>
    private static string Normalize(string header)
    {
        var words = Words().Matches(CapitalInsideWord().Replace(header.WithoutAccents(), " "))
            .Select(word => word.Value.ToLowerInvariant())
            .Where(word => !Articles.Contains(word))
            .Select(word => word.Length > 1 ? word.TrimEnd('s') : word);
        return string.Join(' ', words);
    }

    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
    private static partial Regex EmailAddress();

    [GeneratedRegex(@"^\+?[0-9 ().\u00A0\u202F-]+$")]
    private static partial Regex PhoneNumber();

    [GeneratedRegex("[a-zA-Z]+|[0-9]+")]
    private static partial Regex Words();

    [GeneratedRegex("(?<=[a-z0-9])(?=[A-Z])")]
    private static partial Regex CapitalInsideWord();
}
