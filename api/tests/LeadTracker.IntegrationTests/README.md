# Tests d'Intégration LeadTracker

Ce projet contient les tests d'intégration pour LeadTracker, utilisant PostgreSQL via Docker Compose.

## 🏗️ Architecture

### Types de Tests

1. **Tests de Contraintes d'Intégrité** (`DockerComposeIntegrityConstraintTests`)
   - Contraintes UNIQUE
   - Contraintes de clés étrangères
   - Contraintes de champs requis
   - Contraintes de longueur maximale
   - Politiques de cascade/restrict

2. **Tests de Performance** (`DockerComposePerformanceTests`)
   - Requêtes indexées
   - Requêtes composites
   - Requêtes avec relations
   - Tests de performance

3. **Tests d'API avec deux organisations** (`TwoOrganizations/`)
   - Base PostgreSQL créée par les vraies migrations
   - Validation des jetons, rôles et isolation des organisations réels. Les jetons viennent du service
     de l'API ; les comptes n'ont pas de mot de passe et ne passent pas par la page de connexion
   - Tâches Hangfire et courriels enregistrés, jamais exécutés ni envoyés

### Écrire un test d'API

Hériter de `TwoOrganizationsTest`. Chaque test reçoit deux nouvelles organisations, `First` et
`Second`, chacune avec un administrateur (`Admin`), un utilisateur ordinaire (`Member`) et un
enregistrement de chaque type. Un test peut donc modifier ou supprimer tout ce qu'il a reçu.

```csharp
public class MyApiTests : TwoOrganizationsTest
{
    public MyApiTests(TwoOrganizationsFixture fixture) : base(fixture) { }

    [Fact]
    public async Task OtherOrganizationsLead_IsNotFound()
    {
        using var client = Fixture.CreateClient(First.Member);

        var response = await client.GetAsync($"/api/leads/{Second.Lead.Id}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
```

- `Fixture.Jobs.Jobs` : tâches Hangfire demandées par l'API
- `Fixture.Emails.Emails` : courriels que l'API aurait envoyés
- `Fixture.CreateUnfilteredContext()` : accès à la base sans filtre d'organisation, pour vérifier ce qui est stocké
- Nouveau type d'enregistrement : l'ajouter à `OrganizationSeeder`, sinon `TwoOrganizationsSetupTests` échoue
- La pièce jointe est un enregistrement seulement : aucun fichier n'est écrit sur le disque

### Ajouter un point d'accès à l'API

`OrganizationIsolationTests` échoue tant qu'un nouveau point d'accès n'a pas son cas dans
`IsolationCases.Covered`. Le cas appelle le point d'accès avec les données de l'autre organisation
(refusées), puis avec les nôtres (acceptées). `IsolationCases.NotApplicable` est réservé à ceux qui
ne touchent aucun enregistrement d'une organisation, avec la raison.

`AdminActionTests` refuse (403) à un utilisateur ordinaire tout point d'accès des utilisateurs, de
l'organisation, des étapes, des données de test et du monitoring, sauf ceux de `OpenToEveryUser`.
`ResponseFieldsTests` liste les champs permis dans les réponses sur un utilisateur, une invitation ou
une pièce jointe : un nouveau champ doit y être ajouté volontairement.

### Infrastructure

- **Docker Compose** : PostgreSQL + Redis pour les tests
- **EF Core** : Accès à la base de données
- **FluentAssertions** : Assertions expressives
- **xUnit** : Framework de test

## 🚀 Exécution des Tests

### Prérequis

- Docker Desktop en cours d'exécution
- Docker Compose installé
- .NET 10 SDK

### Scripts Disponibles

#### Linux/macOS
```bash
# Exécuter tous les tests d'intégration
./run-integration-tests.sh

# Exécuter manuellement
docker-compose -f docker-compose.test.yml up -d
dotnet test tests/LeadTracker.IntegrationTests/ --filter "FullyQualifiedName~DockerCompose"
docker-compose -f docker-compose.test.yml down -v
```

#### Windows
```powershell
# Exécuter tous les tests d'intégration
.\run-integration-tests.ps1

# Exécuter sans nettoyage (pour debug)
.\run-integration-tests.ps1 -SkipCleanup
```

### Exécution Manuelle

1. **Démarrer les services** :
   ```bash
   docker-compose -f docker-compose.test.yml up -d
   ```

2. **Exécuter les tests** :
   ```bash
   dotnet test tests/LeadTracker.IntegrationTests/ --filter "FullyQualifiedName~DockerCompose"
   ```

3. **Arrêter les services** :
   ```bash
   docker-compose -f docker-compose.test.yml down -v
   ```

## 🔧 Configuration

### Ports Utilisés

- **PostgreSQL** : 5433 (pour éviter les conflits avec le port 5432)
- **Redis** : 6380 (pour éviter les conflits avec le port 6379)

### Variables d'Environnement

- `POSTGRES_DB=leadtracker_test`
- `POSTGRES_USER=test`
- `POSTGRES_PASSWORD=test`

### Connexion à la Base

```csharp
Host=localhost;Port=5433;Database=leadtracker_test;Username=test;Password=test;
```

## 📊 Résultats Attendus

### Tests de Contraintes d'Intégrité

- ✅ Contrainte UNIQUE sur domain
- ✅ Contrainte UNIQUE sur email par organisation
- ✅ Contraintes de clés étrangères
- ✅ Contraintes de champs requis
- ✅ Contraintes de longueur maximale
- ✅ Cascade delete
- ✅ Restrict delete

### Tests de Performance

- ✅ Requêtes par OrganizationId (< 500ms)
- ✅ Requêtes par Email (< 100ms)
- ✅ Requêtes par CreatedAt (< 200ms)
- ✅ Requêtes composites (< 300ms)
- ✅ Requêtes de comptage (< 200ms)
- ✅ Requêtes avec Include (< 300ms)

## 🐛 Dépannage

### PostgreSQL n'est pas prêt

```bash
# Vérifier les logs
docker-compose -f docker-compose.test.yml logs postgres-test

# Redémarrer les services
docker-compose -f docker-compose.test.yml restart
```

### Ports en conflit

Modifier les ports dans `docker-compose.test.yml` :
```yaml
ports:
  - "5434:5432"  # PostgreSQL
  - "6381:6379"  # Redis
```

### Tests qui échouent

1. Vérifier que Docker est en cours d'exécution
2. Vérifier que les ports ne sont pas utilisés
3. Vérifier les logs des conteneurs
4. Nettoyer les volumes : `docker-compose -f docker-compose.test.yml down -v`

## 📝 Notes

- Les tests utilisent une base de données dédiée (`leadtracker_test`)
- Les données sont nettoyées après chaque test
- Les conteneurs sont automatiquement arrêtés après les tests
- Les tests sont plus lents que les tests unitaires (démarrage des conteneurs)
