# Documentation Technique - Relansly

**Version:** 1.0  
**Date:** Décembre 2025  
**Équipe:** Relansly (EQ24)  
**Projet:** IFT696 - Projet d'informatique

---

## Table des matières

1. [Vue d'ensemble](#vue-densemble)
2. [Architecture générale](#architecture-générale)
3. [Stack technologique](#stack-technologique)
4. [Architecture backend](#architecture-backend)
5. [Architecture frontend](#architecture-frontend)
6. [Base de données](#base-de-données)
7. [Authentification et sécurité](#authentification-et-sécurité)
8. [Isolation multi-tenant](#isolation-multi-tenant)
9. [Jobs en arrière-plan](#jobs-en-arrière-plan)
10. [Rapports et analyses](#rapports-et-analyses)
11. [CI/CD et déploiement](#cicd-et-déploiement)
12. [Monitoring et observabilité](#monitoring-et-observabilité)
13. [Performance et optimisation](#performance-et-optimisation)
14. [Décisions d'architecture (ADRs)](#décisions-darchitecture-adrs)

---

## Vue d'ensemble

### Description du projet

Relansly est une application web de gestion de leads (prospects) conçue pour les petites organisations (PME, associations, clubs). L'application permet de gérer un pipeline de ventes via un tableau Kanban, de créer des tâches et rappels, de rechercher et filtrer des leads, et de générer des rapports simples.

### Objectifs techniques

- **Multi-tenant** : Isolation complète des données par organisation
- **Scalable** : Architecture prête pour la croissance
- **Performant** : Temps de réponse API < 300ms
- **Sécurisé** : Authentification JWT, isolation des données
- **Maintenable** : Code structuré, documentation complète
- **Déployable** : Docker, CI/CD automatisé

### Fonctionnalités principales

1. **Authentification multi-tenant** : JWT avec refresh tokens
2. **CRUD Leads** : Création, lecture, modification, suppression
3. **Pipeline Kanban** : Visualisation et gestion par étapes
4. **Tâches et rappels** : Planification avec notifications email
5. **Recherche et filtres** : Recherche full-text et filtres avancés
6. **Rapports** : Pipeline, ventes, analyses
7. **Import/Export CSV** : Importation et exportation de données

---

## Architecture générale

### Architecture en couches

```
┌─────────────────────────────────────────────────┐
│           Frontend (Next.js 14)                  │
│  React 18 + TypeScript + Tailwind CSS            │
└──────────────────┬──────────────────────────────┘
                   │ HTTP/REST + WebSocket
┌──────────────────▼──────────────────────────────┐
│         API Gateway (Nginx)                     │
│         Load Balancing + SSL                    │
└──────────────────┬──────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────┐
│      Backend API (ASP.NET Core 10)               │
│  Controllers → Services → Repositories → DB      │
└──────┬──────────────────────┬────────────────────┘
       │                      │
       │                      │
┌──────▼──────┐      ┌───────▼────────┐
│ PostgreSQL  │      │     Redis       │
│  (Données)  │      │   (Cache/Sess)  │
└─────────────┘      └─────────────────┘
```

### Composants principaux

1. **Frontend** : Application Next.js avec App Router
2. **Backend API** : API REST ASP.NET Core
3. **Base de données** : PostgreSQL 15
4. **Cache** : Redis pour sessions et cache
5. **Proxy** : Nginx pour routage et SSL
6. **Jobs** : Hangfire pour tâches en arrière-plan
7. **Email** : SMTP (MailHog en développement)

---

## Stack technologique

### Backend

| Technologie | Version | Usage |
|------------|---------|-------|
| .NET | 10.0 | Framework principal |
| ASP.NET Core | 10.0 | API REST |
| Entity Framework Core | 10.0 | ORM |
| PostgreSQL | 15 | Base de données |
| Hangfire | 1.8+ | Jobs en arrière-plan |
| Serilog | 3.1+ | Logging structuré |
| JWT Bearer | - | Authentification |
| FluentValidation | 11.0+ | Validation |

### Frontend

| Technologie | Version | Usage |
|------------|---------|-------|
| Next.js | 14 | Framework React |
| React | 18 | Bibliothèque UI |
| TypeScript | 5.0+ | Typage statique |
| Tailwind CSS | 3.4+ | Framework CSS |
| TanStack Query | 5.0+ | Gestion d'état serveur |
| React Hook Form | 7.0+ | Formulaires |
| Zod | 3.22+ | Validation schémas |
| Chart.js | 4.0+ | Graphiques |
| Framer Motion | 10.0+ | Animations |

### Infrastructure

| Technologie | Usage |
|------------|-------|
| Docker | Conteneurisation |
| Docker Compose | Orchestration locale |
| GitLab CI/CD | Pipeline CI/CD |
| Nginx | Reverse proxy |
| Redis | Cache et sessions |

---

## Architecture backend

### Structure des projets

```
api/
├── LeadTracker.Api/          # Point d'entrée (Controllers, Program.cs)
├── LeadTracker.Core/          # Domain (Entities, Interfaces, DTOs)
├── LeadTracker.Infrastructure/ # Data (DbContext, Services, Migrations)
└── tests/                     # Tests unitaires et intégration
```

### Pattern Repository

```csharp
// Interface
public interface ILeadRepository
{
    Task<Lead> GetByIdAsync(Guid id);
    Task<IEnumerable<Lead>> GetAllAsync();
    Task<Lead> CreateAsync(Lead lead);
    Task UpdateAsync(Lead lead);
    Task DeleteAsync(Guid id);
}

// Implémentation
public class LeadRepository : ILeadRepository
{
    private readonly LeadTrackerDbContext _context;
    
    public LeadRepository(LeadTrackerDbContext context)
    {
        _context = context;
    }
    
    // Implémentation avec filtres multi-tenant automatiques
}
```

### Services

Les services encapsulent la logique métier :

- `LeadService` : Gestion des leads
- `AuthService` : Authentification et autorisation
- `KanbanService` : Gestion du pipeline Kanban
- `TaskService` : Gestion des tâches
- `AnalyticsService` : Calcul des métriques
- `EmailService` : Envoi d'emails
- `NotificationService` : Notifications

### Controllers

Les controllers exposent les endpoints REST :

- `LeadsController` : CRUD leads
- `AuthController` : Authentification
- `KanbanController` : Pipeline Kanban
- `TasksController` : Tâches
- `AnalyticsController` : Rapports
- `UsersController` : Gestion utilisateurs
- `OrganizationController` : Gestion organisation

---

## Architecture frontend

### Structure Next.js App Router

```
web/src/
├── app/                    # Pages (App Router)
│   ├── leads/             # Pages leads
│   ├── kanban/            # Page Kanban
│   ├── tasks/             # Pages tâches
│   ├── reports/           # Pages rapports
│   └── layout.tsx         # Layout principal
├── components/            # Composants React
│   ├── leads/            # Composants leads
│   ├── kanban/           # Composants Kanban
│   └── ui/                # Composants UI réutilisables
├── hooks/                 # Hooks personnalisés
├── lib/                   # Utilitaires et config
├── contexts/              # Contextes React
└── types/                 # Types TypeScript
```

### Gestion d'état

- **TanStack Query** : Cache et synchronisation des données serveur
- **React Context** : État global (auth, langue, thème)
- **Local State** : `useState` pour état composant

### Routing

Next.js App Router avec :
- Routes dynamiques : `/leads/[id]`
- Routes imbriquées : `/leads/[id]/tasks`
- Layouts partagés
- Loading states
- Error boundaries

---

## Base de données

### Modèle de données

#### Entités principales

1. **Organization** : Organisation (tenant root)
   - `Id`, `Name`, `Slug`, `CreatedAt`, `IsActive`

2. **User** : Utilisateur
   - `Id`, `Email`, `FirstName`, `LastName`, `OrganizationId`, `Roles`

3. **Lead** : Prospect
   - `Id`, `FirstName`, `LastName`, `Email`, `Phone`, `Company`, `Value`, `Status`, `StageId`, `OrganizationId`

4. **Stage** : Étape du pipeline
   - `Id`, `Name`, `Color`, `Order`, `OrganizationId`

5. **Task** : Tâche
   - `Id`, `Title`, `Description`, `Type`, `Priority`, `Status`, `DueDate`, `ReminderAt`, `LeadId`, `AssignedToId`, `OrganizationId`

6. **Note** : Note sur un lead
   - `Id`, `Content`, `LeadId`, `CreatedById`, `CreatedAt`

7. **Activity** : Historique d'activité
   - `Id`, `Action`, `Details`, `LeadId`, `UserId`, `CreatedAt`

### Indexation

Index composites pour performance multi-tenant :

```sql
-- Index pour isolation tenant + recherche
CREATE INDEX idx_leads_org_created ON leads(organization_id, created_at);
CREATE INDEX idx_leads_org_stage ON leads(organization_id, stage_id);
CREATE INDEX idx_leads_org_status ON leads(organization_id, status);

-- Index pour recherche full-text
CREATE INDEX idx_leads_search ON leads USING gin(to_tsvector('french', 
    coalesce(first_name, '') || ' ' || 
    coalesce(last_name, '') || ' ' || 
    coalesce(email, '') || ' ' || 
    coalesce(company, '')));
```

### Migrations

Entity Framework Core Migrations :

```bash
# Créer une migration
dotnet ef migrations add NomMigration --project LeadTracker.Infrastructure --startup-project LeadTracker.Api

# Appliquer les migrations
dotnet ef database update --project LeadTracker.Infrastructure --startup-project LeadTracker.Api
```

---

## Authentification et sécurité

### JWT Authentication

**Tokens d'accès** :
- Durée : 15 minutes
- Stockage : Mémoire (pas localStorage)
- Contenu : `sub`, `org_id`, `email`, `roles`, `exp`

**Refresh tokens** :
- Durée : 7 jours
- Stockage : Cookie httpOnly, SameSite=Strict
- Rotation : Nouveau token à chaque refresh

### Endpoints d'authentification

- `POST /api/auth/register` : Création de compte
- `POST /api/auth/login` : Connexion
- `POST /api/auth/refresh` : Rafraîchir le token
- `POST /api/auth/reset-password` : Demande de réinitialisation
- `POST /api/auth/confirm-reset` : Confirmer réinitialisation

### Sécurité

- **CORS** : Configuration stricte par origine
- **CSRF** : Protection avec double-submit cookie
- **Rate limiting** : Limitation des tentatives de connexion
- **Password hashing** : ASP.NET Core Identity (PBKDF2)
- **HTTPS** : Obligatoire en production
- **Headers sécurisés** : HSTS, X-Frame-Options, etc.

---

## Isolation multi-tenant

### Stratégie : Global Query Filters

Toutes les entités tenant-scoped héritent de `TenantEntity` :

```csharp
public abstract class TenantEntity
{
    public Guid OrganizationId { get; set; }
    public Organization Organization { get; set; }
}
```

### Filtres automatiques

```csharp
protected override void OnModelCreating(ModelBuilder modelBuilder)
{
    modelBuilder.Entity<Lead>()
        .HasQueryFilter(e => e.OrganizationId == CurrentOrganizationId);
    
    // Index composite pour performance
    modelBuilder.Entity<Lead>()
        .HasIndex(e => new { e.OrganizationId, e.CreatedAt });
}
```

### Résolution du tenant

1. Extraction de `org_id` depuis le JWT
2. Injection dans `ITenantContext` via DI
3. Application automatique dans toutes les requêtes

### Sécurité

- **Double validation** : Filtre DB + vérification application
- **Tests d'isolation** : Tests d'intégration complets
- **Audit logging** : Toutes tentatives d'accès cross-tenant

---

## Jobs en arrière-plan

### Hangfire Configuration

**Storage** : PostgreSQL (persistance fiable)

**Types de jobs** :

1. **Recurring** : Tâches planifiées
   - Résumés quotidiens à 7h00 (fuseau horaire de l'organisation)
   - Calcul métriques hebdomadaires

2. **Fire-and-forget** : Tâches immédiates
   - Notifications de rappels
   - Emails de bienvenue

3. **Delayed** : Tâches futures
   - Rappels 1h avant échéance

4. **Batch** : Traitement en lot
   - Import CSV volumineux

### Queues par priorité

- `critical` : Emails importants
- `default` : Tâches normales
- `low` : Import/export, nettoyage

### Monitoring

Dashboard Hangfire accessible à `/hangfire` (admin uniquement) :
- État des jobs en temps réel
- Retry automatique sur échec
- Logs détaillés

---

## Rapports et analyses

### Architecture hybride

**Temps réel** : Pour données actuelles et petits datasets  
**Pre-calculé** : Pour tendances historiques et grands volumes

### Types de rapports

1. **Pipeline Funnel** : Répartition par étape avec taux de conversion
2. **Sales Performance** : Performance sur période (quotidien, hebdomadaire, mensuel)
3. **Lead Source Analysis** : Efficacité des sources de leads

### Optimisations

- **Cache** : Redis pour résultats de rapports (15-30 min)
- **Indexes** : Index composites pour requêtes de reporting
- **Background jobs** : Calcul métriques pendant heures creuses
- **Projection** : Sélection uniquement des champs nécessaires

### Export

- **PDF** : Génération avec templates HTML
- **Excel/CSV** : Export direct depuis données

---

## CI/CD et déploiement

### Pipeline GitLab CI/CD

**Stages** :
1. **Build** : Compilation et tests
2. **Test** : Tests unitaires et intégration
3. **Security** : Scan de vulnérabilités
4. **Build Images** : Construction images Docker
5. **Deploy** : Déploiement automatique

### Docker

**Multi-stage builds** pour images optimisées :

```dockerfile
# API
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
# ... build ...
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
# ... runtime ...

# Web
FROM node:18-alpine AS deps
# ... dependencies ...
FROM node:18-alpine AS build
# ... build ...
FROM node:18-alpine AS runner
# ... production ...
```

### Déploiement

**Environnements** :
- **Development** : Docker Compose local
- **Production** : un serveur avec Docker Compose, voir [`deploy/README.md`](../deploy/README.md)

**Migrations** : Automatiques au démarrage de l'API

**Health checks** : Validation avant finalisation du déploiement

---

## Monitoring et observabilité

### Logging

**Serilog** avec :
- **Console** : Développement
- **File** : Fichiers rotatifs
- **Application Insights** : Production (Azure)

**Structured logging** :
```csharp
_logger.LogInformation("Lead created: {LeadId} by {UserId} in {OrgId}", 
    leadId, userId, orgId);
```

### Métriques

- **Performance** : Temps de réponse API
- **Erreurs** : Taux d'erreur par endpoint
- **Utilisation** : Nombre de requêtes, utilisateurs actifs
- **Base de données** : Temps de requête, connexions

### Alertes

- Erreurs critiques (> 5% erreurs)
- Performance dégradée (> 500ms p95)
- Base de données lente
- Jobs Hangfire en échec

---

## Performance et optimisation

### Backend

- **Connection pooling** : PostgreSQL et Redis
- **Query optimization** : Indexes, projections
- **Caching** : Redis pour données fréquentes
- **Pagination** : Tous les endpoints de liste
- **Async/await** : Opérations I/O asynchrones

### Frontend

- **Code splitting** : Next.js automatique
- **Image optimization** : Next.js Image
- **Lazy loading** : Composants lourds
- **Memoization** : React.memo, useMemo
- **Query caching** : TanStack Query

### Base de données

- **Indexes composites** : `(organization_id, ...)`
- **Partial indexes** : Pour données actives uniquement
- **Query optimization** : EXPLAIN ANALYZE régulier
- **Connection pooling** : Limite de connexions

### Métriques cibles

- **API Response Time** : < 300ms (p95)
- **First Contentful Paint** : < 1.5s
- **Largest Contentful Paint** : < 2.5s
- **Time to Interactive** : < 3s

---

## Décisions d'architecture (ADRs)

### ADR-001 : Authentication Strategy
**Décision** : JWT avec refresh tokens, ASP.NET Core Identity  
**Raison** : Stateless, scalable, standard industrie

### ADR-002 : Multi-Tenant Data Isolation
**Décision** : Global Query Filters avec EF Core  
**Raison** : Isolation automatique, performance, sécurité

### ADR-003 : Data Model Design
**Décision** : DDD avec EF Core, entités tenant-scoped  
**Raison** : Flexible, scalable, maintenable

### ADR-004 : Background Jobs Strategy
**Décision** : Hangfire avec PostgreSQL storage  
**Raison** : Fiable, monitorable, intégré

### ADR-005 : Reporting and Analytics
**Décision** : Hybride temps réel + pre-calculé  
**Raison** : Performance, flexibilité, expérience utilisateur

### ADR-006 : Import/Export Strategy
**Décision** : CSV avec validation et traitement asynchrone  
**Raison** : Simple, universel, performant

### ADR-007 : Observability and Monitoring
**Décision** : Serilog + Application Insights  
**Raison** : Logging structuré, métriques, alertes

### ADR-008 : CI/CD and Deployment Strategy
**Décision** : GitLab CI/CD avec Docker, Azure  
**Raison** : Automatisé, reproductible, rollback facile

---

## Configuration et déploiement

### Variables d'environnement

**API** :
```bash
ASPNETCORE_ENVIRONMENT=Production
ConnectionStrings__DefaultConnection=Host=...;Database=...;...
ConnectionStrings__Redis=...
JWT__SecretKey=...
Email__SmtpHost=...
Transcription__ApiKey=...   # notes vocales, OVHcloud AI Endpoints
```

**Web** :
```bash
NODE_ENV=production
NEXT_PUBLIC_API_URL=   # au build ; vide = la même adresse que l'application
NEXTAUTH_URL=https://leadtracker.com
NEXTAUTH_SECRET=...
```

### Docker Compose

Voir `docker-compose.yml` pour configuration complète.

### Démarrage local

```bash
# Démarrer tous les services
docker-compose up -d

# Vérifier les services
docker-compose ps

# Voir les logs
docker-compose logs -f api
```

---

## Tests

### Backend

- **Tests unitaires** : Services, repositories
- **Tests d'intégration** : Controllers, base de données
- **Tests d'isolation** : Multi-tenant

### Frontend

- **Tests unitaires** : Composants, hooks
- **Tests E2E** : Playwright

### Coverage

- **Backend** : > 70% coverage
- **Frontend** : > 60% coverage

---

## Documentation supplémentaire

- **ADRs** : `/docs/adr/` - Décisions d'architecture détaillées
- **Backlog** : `/docs/issues/detailed-backlog.md` - Backlog complet
- **Manuel utilisateur** : `/docs/MANUEL_UTILISATEUR.md`
- **Plan de projet** : `/docs/PLAN_PROJET.md`

---

**Dernière mise à jour :** Décembre 2025  
**Version :** 1.0  
**Équipe Relansly (EQ24)**

