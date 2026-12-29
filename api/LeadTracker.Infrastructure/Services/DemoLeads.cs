using LeadTracker.Core.Entities;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// The leads of a made-up small business near Montréal, to show the app to a landscaper or a house painter.
/// The people do not exist: their phone numbers are the 555-01xx ones kept for fiction, and example.com receives no email.
/// The same request always gives the same leads, so a demonstration can be rehearsed.
/// </summary>
public static class DemoLeads
{
    private sealed record Job(string Title, string Notes, decimal Value);

    /// <summary>Where a lead is: the stage among the open ones, or won, or lost. And in how many days its next step is due.</summary>
    private sealed record Place(int Stage, int? DueInDays = null, string Status = "Open");

    private static readonly (string First, string Last, string Area)[] People =
    {
        ("Julie", "Tremblay", "Laval"), ("Marc-André", "Gagnon", "Longueuil"), ("Nathalie", "Roy", "Rosemont"), ("Stéphane", "Côté", "Terrebonne"),
        ("Isabelle", "Bouchard", "Brossard"), ("Karim", "Haddad", "Saint-Laurent"), ("Mélanie", "Gauthier", "Repentigny"), ("Luc", "Morin", "Boucherville"),
        ("Sylvie", "Lavoie", "Blainville"), ("David", "Nguyen", "Verdun"), ("Chantal", "Fortin", "Chambly"), ("Éric", "Gagné", "Mascouche"),
        ("Valérie", "Ouellet", "Outremont"), ("Patrick", "Pelletier", "Saint-Constant"), ("Annie", "Bélanger", "Pointe-Claire"), ("Rosa", "Santos", "Villeray"),
        ("François", "Lévesque", "Sainte-Julie"), ("Caroline", "Bergeron", "Ahuntsic"), ("Jean-Philippe", "Leblanc", "Châteauguay"), ("Manon", "Paquette", "L'Assomption")
    };

    private static readonly Job[] Landscaping =
    {
        new("Entrée en pavé uni", "Veut refaire son entrée, environ 60 m². Le pavé actuel s'enfonce près du garage. A envoyé trois photos.", 14500),
        new("Haie de cèdres", "Une trentaine de cèdres le long de la clôture, pour cacher la cour du voisin.", 2800),
        new("Terrasse et muret", "Terrasse en pierre derrière la maison, avec un muret bas pour s'asseoir. Compare deux entreprises.", 18900),
        new("Tourbe devant et derrière", "La pelouse est brûlée par les vers blancs. Veut tout refaire au printemps.", 3600),
        new("Entretien de la saison", "Tonte chaque semaine et taille des haies, de mai à octobre. Cherche un prix fixe.", 2400),
        new("Drainage du terrain", "L'eau reste près de la fondation à la fonte des neiges. Voudrait régler ça avant avril.", 7200),
        new("Plates-bandes et vivaces", "Veut des fleurs faciles d'entretien devant la maison. Aime les couleurs vives.", 1900),
        new("Abattage d'un érable", "Érable mort près de la maison. A déjà son permis de la ville.", 1650),
        new("Aménagement complet", "Maison neuve, tout est à faire : entrée, pelouse, arbres. Budget déjà approuvé.", 32000),
        new("Clôture et cabanon", "Clôture en bois sur trois côtés, et une dalle pour le cabanon.", 9400)
    };

    private static readonly Job[] Painting =
    {
        new("Salon et cuisine", "Murs et plafonds, environ 70 m². Les couleurs sont déjà choisies. A envoyé des photos.", 2900),
        new("Extérieur en bois", "Le revêtement pèle du côté sud. Veut le faire dès qu'il fera assez chaud.", 8600),
        new("Condo avant de vendre", "Tout repeindre en blanc avant la visite du courtier. C'est pressant.", 3400),
        new("Cage d'escalier", "Plafond à cinq mètres, il faut un échafaudage. Compare deux entreprises.", 2200),
        new("Armoires de cuisine", "Vingt-deux portes à peindre en vert foncé. Veut voir un exemple avant de décider.", 4100),
        new("Trois chambres", "Une par enfant, chacune sa couleur. Libre pendant la relâche.", 1850),
        new("Balcon et galerie", "Peinture écaillée sur la galerie avant et les deux balcons.", 2650),
        new("Bureau de comptables", "Six bureaux et un corridor. Il faut travailler le soir ou la fin de semaine.", 7800),
        new("Maison au complet", "Vient d'acheter, veut tout repeindre avant de déménager.", 11500),
        new("Sous-sol rénové", "Le gypse vient d'être posé. Apprêt et deux couches.", 3200)
    };

    // Every open stage has leads, a day has something late, something today and something later, and two leads were forgotten
    private static readonly Place[] Places =
    {
        new(0, 0), new(2, -2), new(1, 0), new(0, 1), new(3, 2), new(2, 0), new(0, -1), new(1, 3), new(9, Status: "Won"), new(2, 4),
        new(0), new(9, Status: "Won"), new(1, 5), new(3, 1), new(9, Status: "Lost"), new(2, 6), new(0, 2), new(9, Status: "Won"), new(2), new(9, Status: "Lost")
    };

    private static readonly string[] Sources = { "Site Web", "Recommandation", "Téléphone", "Facebook", "Recommandation", "Google" };
    private static readonly string[] AreaCodes = { "514", "450", "438" };

    public static List<Lead> Create(
        Guid organizationId, int count, IReadOnlyList<Stage> stages, Guid? userId, string? trade, TimeZoneInfo timeZone, DateTime now)
    {
        var jobs = string.Equals(trade, "painting", StringComparison.OrdinalIgnoreCase) ? Painting : Landscaping;
        var open = stages.Where(stage => !stage.IsWonStage && !stage.IsLostStage).ToList();
        var won = stages.FirstOrDefault(stage => stage.IsWonStage);
        var lost = stages.FirstOrDefault(stage => stage.IsLostStage);
        var today = TimeZoneInfo.ConvertTimeFromUtc(now, timeZone).Date;

        return Enumerable.Range(0, Math.Max(count, 0)).Select(index =>
        {
            // After twenty, the first names meet other family names
            var round = index / People.Length;
            var person = People[index % People.Length];
            var last = People[(index + round * 7) % People.Length].Last;
            var job = jobs[index % jobs.Length];
            var place = Places[index % Places.Length];
            var closedStage = place.Status switch { "Won" => won, "Lost" => lost, _ => null };
            // An organization can have removed its won or lost stage, or have fewer stages
            var stage = closedStage ?? (open.Count > 0 ? open[Math.Min(place.Stage, open.Count - 1)] : stages[0]);
            var status = closedStage != null ? place.Status : place.Stage switch { 1 => "Qualified", 2 or 3 => "InProgress", _ => "Open" };
            var createdAt = now.AddDays(-2 - index * 3 % 40).AddHours(-index % 7);

            var lead = new Lead
            {
                Id = Guid.NewGuid(),
                OrganizationId = organizationId,
                Title = job.Title,
                FirstName = person.First,
                LastName = last,
                Email = $"{ToAddress(person.First)}.{ToAddress(last)}{(index < People.Length ? "" : index.ToString())}@example.com",
                PhoneNumber = $"+1{AreaCodes[index % AreaCodes.Length]}55501{index % 100:00}",
                EstimatedValue = job.Value + round * 150,
                Probability = status switch { "Won" => 100, "Lost" => 0, _ => Math.Min(20 + place.Stage * 20, 80) },
                ExpectedCloseDate = now.AddDays(14 + index * 5 % 60),
                Notes = $"{job.Notes}\nSecteur : {person.Area}.",
                Source = Sources[index % Sources.Length],
                Status = status,
                IsActive = true,
                LastContactedAt = createdAt.AddHours(20),
                StageId = stage.Id,
                AssignedUserId = userId,
                CreatedAt = createdAt,
                UpdatedAt = createdAt
            };
            if (lead.IsClosed) lead.ClosedAt = createdAt + (now - createdAt) / 2;

            if (userId is { } owner && !lead.IsClosed && place.DueInDays is { } days)
            {
                lead.Tasks.Add(NextStep(lead, owner, place.Stage, timeZone.ToUtc(today.AddDays(days + 1)).AddMilliseconds(-1), createdAt));
            }

            return lead;
        }).ToList();
    }

    /// <summary>The usual next step of each stage. Like any task without a time, it is due at the end of its day.</summary>
    private static Core.Entities.Task NextStep(Lead lead, Guid userId, int stage, DateTime dueDate, DateTime createdAt)
    {
        var (title, type) = stage switch
        {
            0 => ($"Rappeler {lead.FirstName} pour fixer une visite", "Call"),
            1 => ($"Aller voir et mesurer chez {lead.FirstName}", "Meeting"),
            2 => ($"Relancer {lead.FirstName} pour la soumission", "Call"),
            _ => ($"Confirmer la date des travaux avec {lead.FirstName}", "Call")
        };
        return new Core.Entities.Task
        {
            Id = Guid.NewGuid(),
            OrganizationId = lead.OrganizationId,
            LeadId = lead.Id,
            AssignedUserId = userId,
            Title = title,
            Type = type,
            DueDate = dueDate,
            HasReminder = false,
            ReminderMinutesBefore = null,
            CreatedAt = createdAt,
            UpdatedAt = createdAt
        };
    }

    /// <summary>A name without accents, as in an email address.</summary>
    private static string ToAddress(string name) => string.Concat(name.ToLowerInvariant().Normalize(System.Text.NormalizationForm.FormD)
        .Where(letter => letter is >= 'a' and <= 'z' or '-'));
}
