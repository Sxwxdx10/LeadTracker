---
title: "Relansly — architecture spine"
template: arch-spine
status: draft
created: "2026-12-23"
updated: "2026-12-23"
sources:
  - docs/product/prd.en.md
  - AGENTS.md
  - docs/adr/
  - api/
  - web/
  - .github/workflows/ci.yml
  - .github/workflows/deploy.yml
  - docker-compose.yml
  - Owner decisions 2026-12-23
---

# Relansly — architecture spine

## Table of Contents

- [Context and inherited invariants](#context-and-inherited-invariants)
- [Coupling radar](#coupling-radar)
- [Design paradigm and boundaries](#design-paradigm-and-boundaries)
- [AI and probabilistic boundaries](#ai-and-probabilistic-boundaries)
- [Invariants and decisions](#invariants-and-decisions)
- [Consistency conventions](#consistency-conventions)
- [Stack](#stack)
- [Structural seed and operations](#structural-seed-and-operations)
- [Contract index](#contract-index)
- [Capability map](#capability-map)
- [Explicitly deferred decisions](#explicitly-deferred-decisions)
- [Open questions](#open-questions)

## Context and inherited invariants

This spine follows the [PRD](prd.en.md). It inherits [INV-1 tenant isolation](prd.en.md#invariants) through [INV-7 secrets](prd.en.md#invariants), the nouns Organization, Lead, Task, Capture, and OKR-1 through OKR-4 whose numeric bands are unset.

Conventions already in code, ratified here:

- `org_id` comes from the JWT. `X-Org-Id` must match. See `api/LeadTracker.Infrastructure/Middleware/TenantResolutionMiddleware.cs`.
- EF Core filters in `api/LeadTracker.Infrastructure/Data/LeadTrackerDbContext.cs`.
- Refresh cookie: HttpOnly, `SameSite=Lax`, path `/api/auth` (`api/LeadTracker.Api/Security/RefreshTokenCookie.cs`). Technical docs that say `SameSite=Strict` lag the code.
- SignalR hub: `/kanbanhub`.
- AI assistants: `/mcp`, opened by a personal access key and nothing else. No tool contacts a lead, or changes or deletes a record.
- camelCase JSON. `/api/...` routes.

ADRs [`docs/adr/001`](../adr/001-authentication-strategy.md) through [`008`](../adr/008-cicd-deployment-strategy.md) remain accepted decisions, to be confirmed in code. ADR-008 and `deploy.yml` still describe Azure ACR / App Service: a target to migrate.

## Coupling radar

Cross-cutting signals from the PRD “Saved for this epic” notes:

- Auth and tenant: every epic that reads data.
- Brevo SMTP: E02 (invitation, reset) and E03 (digest).
- Tenant files: E02 (current `./uploads` persistence) and E05 (captures).
- Hangfire: E03; jobs already scheduled even with the dashboard off (`Program.cs`).
- i18n and CAD: E04, across the whole UI.
- GHCR images and OVH host: E01 (build) and E02 (runtime).

## Design paradigm and boundaries

Brownfield modular monolith: ASP.NET Core API + Next.js UI, one PostgreSQL, Redis, Hangfire in the API process.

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

Record ownership: PostgreSQL for business entities. Redis for cache. Files today live under `./uploads` in the API container. Telemetry: Serilog console + files; Application Insights is in packages and ADR-007, beta use unset (OQ-P11). Health: `/health`, `/health/ready`, `/health/live`.

## AI and probabilistic boundaries

The code already includes `tesseract.js` for in-browser screenshot OCR. Issues [#53](https://github.com/Sxwxdx10/LeadTracker/issues/53) and [#56](https://github.com/Sxwxdx10/LeadTracker/issues/56) add extraction and transcription. No LLM is wired in the repository today.

Rules already required by the issues, to hold if a model is added:

- Auth, tenant isolation, and persistence stay deterministic.
- Human review precedes any save ([#52](https://github.com/Sxwxdx10/LeadTracker/issues/52)).
- A failed extraction keeps the source visible and allows manual entry.
- Relansly does not use captured content to contact the lead.

Transcription: OVHcloud AI Endpoints (`whisper-large-v3-turbo`), hosted in the European Union, called by the API only (`TranscriptionService`, `Transcription__ApiKey`). The service gets the audio, and nothing about the user, the organization or the lead. The browser finds the lead and the next step in the text with rules, not a model. Another service with the OpenAI transcription API only needs other settings.

The choice of server OCR or an LLM is not made (OQ-P6).

## Invariants and decisions

### AD-1 — Isolation by JWT claim [ADOPTED]

- **Binds:** all
- **Prevents:** cross-tenant leak via header or missing filter
- **Rule:** Every authenticated request resolves the tenant from the JWT `org_id`. `IgnoreQueryFilters()` only on intentional auth/bootstrap paths, and Hangfire jobs that must read across tenants and then write only inside the task’s tenant.
- **Why:** INV-1, INV-2, ADR-002, AGENTS.md

### AD-2 — Browser session [ADOPTED]

- **Binds:** all
- **Prevents:** token theft via `localStorage`
- **Rule:** Access token in memory. Refresh token in the HttpOnly `refreshToken` cookie, `Path=/api/auth`, `SameSite=Lax`.
- **Why:** INV-3, current code

### AD-3 — GHCR images

- **Binds:** E01, E02
- **Prevents:** two divergent registries
- **Rule:** Beta API and web images publish to GHCR. `ci.yml` pushes there; `deploy.yml` still targets Azure until migration.
- **Why:** owner decision 2026-12-23

### AD-4 — Single beta host

- **Binds:** E02
- **Prevents:** rebuilding Azure “because the workflow exists”
- **Rule:** Beta runs on one OVHcloud VPS in Canada, docker-compose, TLS reverse proxy, nightly off-server Postgres backup. No cutover date.
- **Why:** owner decision 2026-12-23; #47 requires TLS deploy, backup, restore

### AD-5 — Brevo SMTP

- **Binds:** E02, E03
- **Prevents:** an in-app digest presented as email, or a second mail channel
- **Rule:** Invitations, reset, and digest go through Brevo SMTP (free plan) via the existing MailKit EmailService.
- **Why:** decisions 2026-12-23; #47; #48

### AD-6 — Files stay in the tenant

- **Binds:** E02, E04, E05
- **Prevents:** attachments or captures readable outside the org, or lost on redeploy
- **Rule:** Logos, attachments, and future captures persist off the container’s ephemeral disk, stay downloadable only by the owning organization, and do not expose raw server paths.
- **Why:** #47, #57; code still writes `./uploads`

### AD-7 — No automatic contact

- **Binds:** E03, E05
- **Prevents:** email, SMS, or a call to the prospect
- **Rule:** Outbound email goes to members (invitation, reset, reminder, digest). Capture sends nothing to the lead.
- **Why:** INV-4, #51, #55, #57

### AD-8 — CI without bypass [ADOPTED as policy]

- **Binds:** E01
- **Prevents:** a green CI that hides lint, types, audit, or image failures
- **Rule:** Remove `ignoreBuildErrors`, `ignoreDuringBuilds`, and `continue-on-error`. Build the web image on PRs. Keep the Jest 70% floor and the login JS budget `< 500` KB.
- **Why:** INV-6, #37, #58, AGENTS.md

## Consistency conventions

| Concern | Convention |
| --- | --- |
| JSON | camelCase |
| Routes | `/api/...` |
| IDs | GUID |
| UI language | FR first, then EN; keep `web/src/locales/fr.json` and `en.json` in sync |
| Currency | CAD (decision 2026-12-23) |
| Browser auth | Bearer + `X-Org-Id` from the stored organization (`web/src/lib/api.ts`) |
| Jobs | Hangfire + PostgreSQL; dashboard off unless `Hangfire__EnableDashboard=true` |
| Logs | Serilog |
| Config | environment variables; never commit `.env` |
| Web packages | pnpm, lockfile `web/pnpm-lock.yaml`, `pnpm@12.30.1` |

## Stack

Versions read from the repository on 2026-12-23, not an upgrade recommendation.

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

## Structural seed and operations

**Today in the repository**

- Local: `docker-compose.yml` (Postgres host `5434`, API `8080`, web `3000`, Redis, Nginx, MailHog).
- CI: `.github/workflows/ci.yml` — API/web tests, Chromium e2e on PRs and pushes, full matrix nightly and before a release (`e2e.yml`), scan, image build on PRs, image push to GHCR on `main`/`develop`.
- Deploy: `.github/workflows/deploy.yml` — Azure, manual trigger only. To be migrated.

**Beta target (decision 2026-12-23, built in `deploy/`, not yet on a server)**

- One OVHcloud VPS in Canada.
- docker-compose.
- TLS reverse proxy: Caddy. Web and API share one domain.
- GHCR images.
- Nightly off-server backup of Postgres and the uploaded files, encrypted with a key the server can't read back.
- Brevo SMTP.

Cost envelope and VPS size: not provided. Backups are kept 30 days unless `BACKUP_KEEP_DAYS` says otherwise.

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

Directories: `api/`, `web/`, `docs/`, `docs/adr/`, `docs/product/`.

## Contract index

| Contract | Status | Owning epic | Canonical path |
| --- | --- | --- | --- |
| JWT auth + refresh cookie | live | base | `docs/adr/001-authentication-strategy.md`, `RefreshTokenCookie.cs` |
| Tenant JWT / X-Org-Id | live | base | `TenantResolutionMiddleware.cs` |
| REST `/api/...` | live | base | controllers `api/LeadTracker.Api/Controllers/` |
| SignalR `/kanbanhub` | live | base | `Program.cs` |
| MCP `/mcp` + access keys | live; OAuth for claude.ai not built, waits for hosting | base | `LeadTools.cs`, `AccessKeyAuthenticationHandler.cs`, `/api/access-keys` |
| MailKit SMTP | live, local/dev SMTP | E02, E03 | `EmailService.cs` |
| Capture review | live for the screenshot, a pasted email, a voice note, and for CSV / Sheets rows; forwarded email not built | E05 | `POST /api/leads/capture`, `CaptureReview.tsx`, `ImportReview.tsx`; issues #53–#57 |
| OpenAPI payloads | deferred | arch-epic | Swagger `/swagger` in Development |

## Capability map

| Epic | Modules | AD / conventions |
| --- | --- | --- |
| E01 | `.github/workflows/ci.yml`, `web/Dockerfile`, `web/next.config.js` | AD-8, AD-3 |
| E02 | deploy, uploads, backup, SMTP, remaining auth | AD-3, AD-4, AD-5, AD-6 |
| E03 | Hangfire, `TaskReminderService`, EmailService | AD-1, AD-5, AD-7 |
| E04 | `web/src`, locales, currency helpers | i18n, CAD, AD-6 |
| E05 | capture UI/API, files | AD-6, AD-7, probabilistic boundaries |

## Explicitly deferred decisions

- Capture schema, OCR/voice/email payloads: E05, at each story’s inception.
- Inbound email provider for #55: E05.
- Server OCR: E05, only if #53 observes a browser failure.
- Object storage vs Docker volume for files: E02, when deploy persistence is designed.
- Possible Application Insights replacement: E02.
- Renaming .NET projects / LeadTracker Docker images: outside this spine; the owner named the product, not the repository.

## Open questions

- OQ-A1 — Off-server backup destination? Any storage with the S3 API works. Is the default of 30 days right? (E02)
- OQ-A2 — TLS proxy on the VPS: `deploy/` uses Caddy, which gets and renews its certificates by itself. To be confirmed by the owner. (E02)
- OQ-A3 — GHCR visibility (private/public) and image names? (E01/E02)
- OQ-A4 — Application Insights on the beta VPS? (E02)
- OQ-A5 — Voice transcription service: OVHcloud AI Endpoints, chosen by the owner on 26 December 2026. (E05)
- OQ-A6 — Should an ADR-009 record GHCR + OVH, partly replacing ADR-008? (owner)
