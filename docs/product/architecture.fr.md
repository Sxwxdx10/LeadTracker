---
title: "Relansly — spine d’architecture"
template: arch-spine
status: draft
created: "2026-12-23"
updated: "2026-12-23"
sources:
  - docs/product/prd.fr.md
  - AGENTS.md
  - docs/adr/
  - api/
  - web/
  - .github/workflows/ci.yml
  - .github/workflows/deploy.yml
  - docker-compose.yml
  - Décisions propriétaire 2026-12-23
---

# Relansly — spine d’architecture

## Table des matières

- [Contexte et invariants hérités](#contexte-et-invariants-hérités)
- [Radar de couplage](#radar-de-couplage)
- [Paradigme et frontières](#paradigme-et-frontières)
- [Frontières IA et probabilistes](#frontières-ia-et-probabilistes)
- [Invariants et décisions](#invariants-et-décisions)
- [Conventions](#conventions)
- [Stack](#stack)
- [Graine structurelle et opérations](#graine-structurelle-et-opérations)
- [Index des contrats](#index-des-contrats)
- [Carte des capacités](#carte-des-capacités)
- [Décisions explicitement différées](#décisions-explicitement-différées)
- [Questions ouvertes](#questions-ouvertes)

## Contexte et invariants hérités

Cette spine suit le [PRD](prd.fr.md). Elle hérite de [INV-1 isolation tenant](prd.fr.md#invariants) jusqu’à [INV-7 secrets](prd.fr.md#invariants), des noms Organisation, Lead, Tâche, Capture, et des OKR-1 à OKR-4 dont les bandes chiffrées ne sont pas fixées.

Conventions déjà dans le code, ratifiées ici :

- `org_id` vient du JWT. `X-Org-Id` doit correspondre. Voir `api/LeadTracker.Infrastructure/Middleware/TenantResolutionMiddleware.cs`.
- Filtres EF Core dans `api/LeadTracker.Infrastructure/Data/LeadTrackerDbContext.cs`.
- Cookie refresh : HttpOnly, `SameSite=Lax`, chemin `/api/auth` (`api/LeadTracker.Api/Security/RefreshTokenCookie.cs`). La doc technique qui dit `SameSite=Strict` est en retard sur le code.
- Hub SignalR : `/kanbanhub`.
- Assistants IA : `/mcp`, ouvert par une clé d’accès personnelle et par rien d’autre. Aucun outil ne contacte un lead, ni ne modifie ou supprime un enregistrement.
- JSON camelCase. Routes `/api/...`.

Les ADR [`docs/adr/001`](../adr/001-authentication-strategy.md) à [`008`](../adr/008-cicd-deployment-strategy.md) restent les décisions acceptées, à confirmer dans le code. ADR-008 et `deploy.yml` décrivent encore Azure ACR / App Service : cible à migrer.

## Radar de couplage

Signaux transverses tirés des notes « Saved for this epic » du PRD :

- Auth et tenant : tout epic qui lit des données.
- SMTP Brevo : E02 (invitation, reset) et E03 (digest).
- Fichiers tenant : E02 (persistance actuelle `./uploads`) et E05 (captures).
- Hangfire : E03 ; jobs déjà planifiés même dashboard off (`Program.cs`).
- i18n et CAD : E04, transverses à toute l’UI.
- Images GHCR et hôte OVH : E01 (build) et E02 (runtime).

## Paradigme et frontières

Monolithe modulaire brownfield : API ASP.NET Core + UI Next.js, un PostgreSQL, Redis, Hangfire dans le processus API.

```mermaid
flowchart TB
  Web[web Next.js] --> Api[api ASP.NET]
  Api --> Core[LeadTracker.Core]
  Api --> Infra[LeadTracker.Infrastructure]
  Infra --> Pg[(PostgreSQL)]
  Infra --> Redis[(Redis)]
  Infra --> Smtp[MailKit SMTP]
  Api --> Hf[Hangfire]
  Hf --> Pg
```

Propriété des enregistrements : PostgreSQL pour les entités métier. Redis pour cache. Fichiers aujourd’hui sous `./uploads` dans le conteneur API. Télémétrie : Serilog console + fichiers ; Application Insights est dans les paquets et ADR-007, usage bêta non tranché (OQ-P11). Santé : `/health`, `/health/ready`, `/health/live`.

## Frontières IA et probabilistes

Le code contient déjà `tesseract.js` pour l’OCR de capture d’écran dans le navigateur. Les issues [#53](https://github.com/Sxwxdx10/LeadTracker/issues/53) et [#56](https://github.com/Sxwxdx10/LeadTracker/issues/56) ajoutent extraction et transcription. Aucun LLM n’est branché dans le dépôt aujourd’hui.

Règles déjà exigées par les issues, à tenir si un modèle est ajouté :

- L’auth, l’isolation tenant et l’enregistrement restent déterministes.
- La revue humaine précède toute sauvegarde ([#52](https://github.com/Sxwxdx10/LeadTracker/issues/52)).
- Un échec d’extraction laisse la source visible et permet la saisie manuelle.
- Relansly n’utilise pas le contenu capturé pour contacter le lead.

Transcription : OVHcloud AI Endpoints (`whisper-large-v3-turbo`), hébergé dans l’Union européenne, appelé par l’API seulement (`TranscriptionService`, `Transcription__ApiKey`). Le service reçoit l’audio, et rien sur l’utilisateur, l’organisation ou le lead. Le navigateur trouve le lead et la prochaine étape dans le texte avec des règles, pas un modèle. Un autre service avec l’API de transcription d’OpenAI demande seulement d’autres réglages.

Le choix d’un OCR serveur ou d’un LLM n’est pas fait (OQ-P6).

## Invariants et décisions

### AD-1 — Isolation par claim JWT [ADOPTED]

- **Binds:** all
- **Prevents:** fuite inter-tenant par en-tête ou filtre manquant
- **Rule:** Toute requête authentifiée résout le tenant depuis `org_id` du JWT. `IgnoreQueryFilters()` seulement sur les chemins auth/bootstrap intentionnels, et les jobs Hangfire qui doivent lire hors tenant pour ensuite n’écrire que dans le tenant de la tâche.
- **Why:** INV-1, INV-2, ADR-002, AGENTS.md

### AD-2 — Session navigateur [ADOPTED]

- **Binds:** all
- **Prevents:** vol de jeton via `localStorage`
- **Rule:** Jeton d’accès en mémoire. Refresh dans le cookie HttpOnly `refreshToken`, `Path=/api/auth`, `SameSite=Lax`.
- **Why:** INV-3, code actuel

### AD-3 — Images GHCR

- **Binds:** E01, E02
- **Prevents:** deux registres divergents
- **Rule:** Les images API et web de bêta se publient sur GHCR. `ci.yml` y pousse ; `deploy.yml` cible encore Azure jusqu’à migration.
- **Why:** décision propriétaire 2026-12-23

### AD-4 — Hôte bêta unique

- **Binds:** E02
- **Prevents:** reconstruire Azure « parce que le workflow existe »
- **Rule:** La bêta tourne sur un VPS OVHcloud au Canada, docker-compose, proxy inverse TLS, sauvegarde Postgres nocturne hors serveur. Pas de date de bascule.
- **Why:** décision propriétaire 2026-12-23 ; #47 exige deploy TLS, backup, restore

### AD-5 — SMTP Brevo

- **Binds:** E02, E03
- **Prevents:** digest in-app présenté comme e-mail, ou un second canal mail
- **Rule:** Invitations, reset et digest passent par le SMTP Brevo (plan gratuit) via l’EmailService MailKit existant.
- **Why:** décisions 2026-12-23 ; #47 ; #48

### AD-6 — Fichiers dans le tenant

- **Binds:** E02, E04, E05
- **Prevents:** pièces jointes ou captures lisibles hors org, ou perdues au redéploiement
- **Rule:** Logos, pièces jointes et futures captures persistent hors du disque éphémère du conteneur, restent téléchargeables seulement par l’organisation propriétaire, et n’exposent pas de chemin serveur brut.
- **Why:** #47, #57 ; le code écrit encore `./uploads`

### AD-7 — Pas de contact automatique

- **Binds:** E03, E05
- **Prevents:** e-mail, SMS ou appel au prospect
- **Rule:** Les e-mails sortants vont aux membres (invitation, reset, rappel, digest). La capture n’envoie rien au lead.
- **Why:** INV-4, #51, #55, #57

### AD-8 — CI sans bypass [ADOPTED as policy]

- **Binds:** E01
- **Prevents:** un vert CI qui masque lint, types, audit ou image
- **Rule:** Retirer `ignoreBuildErrors`, `ignoreDuringBuilds` et `continue-on-error`. Construire l’image web en PR. Garder le plancher Jest 70 % et le budget JS login `< 500` KB.
- **Why:** INV-6, #37, #58, AGENTS.md

## Conventions

| Concern | Convention |
| --- | --- |
| JSON | camelCase |
| Routes | `/api/...` |
| IDs | GUID |
| Langue UI | FR d’abord, EN ensuite ; `web/src/locales/fr.json` et `en.json` synchronisés |
| Devise | CAD (décision 2026-12-23) |
| Auth navigateur | Bearer + `X-Org-Id` depuis l’organisation stockée (`web/src/lib/api.ts`) |
| Jobs | Hangfire + PostgreSQL ; dashboard off sauf `Hangfire__EnableDashboard=true` |
| Logs | Serilog |
| Config | variables d’environnement ; jamais committer `.env` |
| Paquets web | pnpm, lockfile `web/pnpm-lock.yaml`, `pnpm@12.30.1` |

## Stack

Versions lues dans le dépôt le 2026-12-23, pas une recommandation de mise à jour.

| Name | Version |
| --- | --- |
| .NET | net10.0 |
| EF Core / Npgsql | 10.0.16 / 10.0.4 |
| PostgreSQL (Compose / CI) | 15 |
| Hangfire.AspNetCore | 1.8.25 |
| Hangfire.PostgreSql | 1.21.1 |
| Serilog.AspNetCore | 10.0.0 |
| StackExchange.Redis | 2.7.33 |
| Next.js | 15.5.31 |
| React | 19.3.1 |
| Node (web engines) | >=20.19.0 |
| pnpm | 12.30.1 |
| Playwright | 1.55.1 |
| tesseract.js | ^6.0.1 |

## Graine structurelle et opérations

**Aujourd’hui dans le dépôt**

- Local : `docker-compose.yml` (Postgres hôte `5434`, API `8080`, web `3000`, Redis, Nginx, MailHog).
- CI : `.github/workflows/ci.yml` — tests API/web, e2e Chromium en PR et à chaque push, matrice complète chaque nuit et avant une version (`e2e.yml`), scan, build des images en PR, push d’images vers GHCR sur `main`/`develop`.
- Deploy : `.github/workflows/deploy.yml` — Azure, déclenchement manuel seulement. À migrer.

**Cible bêta (décision 2026-12-23, construite dans `deploy/`, pas encore sur un serveur)**

- Un VPS OVHcloud au Canada.
- docker-compose.
- Proxy inverse TLS : Caddy. Le web et l’API partagent un seul domaine.
- Images GHCR.
- Sauvegarde nocturne hors serveur de Postgres et des fichiers envoyés, chiffrée avec une clé que le serveur ne peut pas relire.
- SMTP Brevo.

Enveloppe de coût et taille du VPS : non fournies. Les sauvegardes sont gardées 30 jours, sauf si `BACKUP_KEEP_DAYS` dit autre chose.

```mermaid
erDiagram
  Organization ||--o{ User : has
  Organization ||--o{ Lead : has
  Organization ||--o{ Stage : has
  Lead }o--|| Stage : in
  Lead ||--o{ Task : has
  Lead ||--o{ Comment : has
  Lead ||--o{ Attachment : has
  Lead ||--o{ Activity : has
```

Répertoires : `api/`, `web/`, `docs/`, `docs/adr/`, `docs/product/`.

## Index des contrats

| Contract | Status | Owning epic | Canonical path |
| --- | --- | --- | --- |
| Auth JWT + cookie refresh | live | socle | `docs/adr/001-authentication-strategy.md`, `RefreshTokenCookie.cs` |
| Tenant JWT / X-Org-Id | live | socle | `TenantResolutionMiddleware.cs` |
| REST `/api/...` | live | socle | contrôleurs `api/LeadTracker.Api/Controllers/` |
| SignalR `/kanbanhub` | live | socle | `Program.cs` |
| MCP `/mcp` + clés d’accès | live ; OAuth pour claude.ai non construit, attend l’hébergement | socle | `LeadTools.cs`, `AccessKeyAuthenticationHandler.cs`, `/api/access-keys` |
| SMTP MailKit | live, SMTP local/dev | E02, E03 | `EmailService.cs` |
| Capture review | live pour la capture d’écran, un courriel collé, une note vocale et les lignes CSV / Sheets ; courriel transféré non construit | E05 | `POST /api/leads/capture`, `CaptureReview.tsx`, `ImportReview.tsx` ; issues #53–#57 |
| OpenAPI payloads | deferred | arch-epic | Swagger `/swagger` en Development |

## Carte des capacités

| Epic | Modules | AD / conventions |
| --- | --- | --- |
| E01 | `.github/workflows/ci.yml`, `web/Dockerfile`, `web/next.config.js` | AD-8, AD-3 |
| E02 | deploy, uploads, backup, SMTP, auth restante | AD-3, AD-4, AD-5, AD-6 |
| E03 | Hangfire, `TaskReminderService`, EmailService | AD-1, AD-5, AD-7 |
| E04 | `web/src`, locales, currency helpers | i18n, CAD, AD-6 |
| E05 | capture UI/API, fichiers | AD-6, AD-7, frontières probabilistes |

## Décisions explicitement différées

- Schéma Capture, payloads OCR/voix/e-mail : E05, à l’inception de chaque story.
- Fournisseur d’entrée e-mail #55 : E05.
- OCR serveur : E05, seulement si #53 observe l’échec navigateur.
- Stockage objet vs volume Docker pour les fichiers : E02, dès que la persistance au déploiement est conçue.
- Remplacement éventuel d’Application Insights : E02.
- Renommage des projets .NET / images Docker LeadTracker : hors de cette spine ; le propriétaire a nommé le produit, pas le dépôt.

## Questions ouvertes

- OQ-A1 — Destination de la sauvegarde hors serveur ? Tout stockage avec l’API S3 convient. Les 30 jours par défaut conviennent-ils ? (E02)
- OQ-A2 — Proxy TLS sur le VPS : `deploy/` utilise Caddy, qui obtient et renouvelle ses certificats tout seul. À confirmer par le propriétaire. (E02)
- OQ-A3 — Visibilité GHCR (privé/public) et nom des images ? (E01/E02)
- OQ-A4 — Application Insights sur le VPS bêta ? (E02)
- OQ-A5 — Service de transcription vocale : OVHcloud AI Endpoints, choisi par le propriétaire le 26 décembre 2026. (E05)
- OQ-A6 — Faut-il un ADR-009 pour GHCR + OVH, en remplacement partiel d’ADR-008 ? (propriétaire)
