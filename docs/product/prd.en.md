---
title: "Relansly — initiative PRD"
template: prd
status: draft
created: "2026-12-23"
updated: "2026-12-23"
sources:
  - docs/product/brief.en.md
  - AGENTS.md
  - README.md
  - docs/MANUEL_UTILISATEUR.md
  - docs/adr/
  - GitHub issues #37, #38, #46, #47, #48, #49, #51-#58
  - Owner decisions 2026-12-23
---

# Relansly — initiative PRD

Readers: owner, builders, agents. Sources: brief, code, ADRs, open issues, decisions of 2026-12-23. Parent issue of the current backlog: [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38).

## Table of Contents

- [Problem and users](#problem-and-users)
- [OKRs](#okrs)
- [Scope and non-goals](#scope-and-non-goals)
- [Invariants](#invariants)
- [Shared nouns and seams](#shared-nouns-and-seams)
- [Journeys](#journeys)
- [Capabilities Matrix](#capabilities-matrix)
- [Epic map](#epic-map)
- [Deferred decisions and risks](#deferred-decisions-and-risks)

## Problem and users

Small organizations track prospects. Relansly gives them an isolated workspace, a pipeline, and a next action. The [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38) audit judged beta no-go on 23 December 2026. A first tester path exists after PRs #50 and #59. The open issues list the rest.

Users: organization Admin and members, as described in the user manual. Non-users: the prospect; Relansly does not email or call them.

The cost of the problem for a real user is not measured in the sources.

## OKRs

The owner supplied no numeric objective, baseline, or Passable / Good / Excellent band. Inventing those numbers is forbidden. The OKRs below stay observable outcomes taken from the issues. Numeric bands are open questions (OQ-P1).

| ID | Measure | Today | Passable | Good | Excellent | How measured in production | Epics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 — Tester path | A registered Admin finishes the [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38) path with no mock screen | First path shipped (PR #50, #59); remaining issues open | Not set | Not set | Not set | Manual path + CI e2e | E01, E04 |
| OKR-2 — Beta gate | Remaining [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47) Done-when checks are true | Partial after PR #59 | Not set | Not set | Not set | Security checks, restore, deploy | E02 |
| OKR-3 — Follow-up | Single-tenant reminder proven; real digest email | Jobs scheduled; digest in the app and by email, no real SMTP proof yet ([#48](https://github.com/Sxwxdx10/LeadTracker/issues/48)) | Not set | Not set | Not set | Live proof + SMTP receipt | E03 |
| OKR-4 — Reviewed capture | A tester saves lead + next step from each source | Not shipped ([#51](https://github.com/Sxwxdx10/LeadTracker/issues/51)–[#57](https://github.com/Sxwxdx10/LeadTracker/issues/57)) | Not set | Not set | Not set | Tester path per source | E05 |

Counter-metrics: none were chosen. OQ-P2.

## Scope and non-goals

**Now, in the owner order of 2026-12-23:**

1. Full-browser e2e fixes on `main`.
2. [#58](https://github.com/Sxwxdx10/LeadTracker/issues/58) web Docker image.
3. [#37](https://github.com/Sxwxdx10/LeadTracker/issues/37) CI bypasses and remaining security findings.
4. [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47) beta gate.
5. [#48](https://github.com/Sxwxdx10/LeadTracker/issues/48) reminders and digest.
6. Remainder of [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46) and [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49), including Relansly UI branding.
7. Capture epic, starting with [#52](https://github.com/Sxwxdx10/LeadTracker/issues/52).

**Later:** public indexing, public launch, beta date (none is set).

**Never, from the issues:** automatic contact of the lead; inbox or dialer; live call recording.

| Surface | Stays | Changes | Added | Must not change |
| --- | --- | --- | --- | --- |
| Auth | JWT, HttpOnly refresh cookie, access token in memory | Invitation and reset email via Brevo SMTP | — | `org_id` isolation from the JWT |
| UI | Leads / Kanban / tasks paths | Relansly name, bilingual FR first, CAD | Search suggestions, activities, attachments ([#46](https://github.com/Sxwxdx10/LeadTracker/issues/46)) | FR/EN copy kept in sync once i18n is wired |
| Ops | Local Compose, GitHub Actions CI | GHCR images; Canada OVHcloud VPS beta | Nightly off-server Postgres backup | Secrets stay out of the repo |
| Capture | Basic CSV / Sheets import; browser screenshot OCR | Review before save | Forwarded email, voice note | Captured files stay in the tenant |

## Invariants

- **INV-1 — Tenant isolation:** Relansly shall limit every business read and write to the authenticated JWT `org_id`.
- **INV-2 — Org header:** IF `X-Org-Id` is present on an authenticated request and differs from the `org_id` claim, THEN Relansly shall reject the request.
- **INV-3 — Tokens:** Relansly shall keep the access token in memory and the refresh token in the HttpOnly `refreshToken` cookie scoped to `/api/auth`.
- **INV-4 — Lead contact:** Relansly shall not send email, SMS, or a call to a captured prospect.
- **INV-5 — Captured files:** IF a capture file, transcript, or email body exists, THEN Relansly shall make it visible only to members of the organization that captured it.
- **INV-6 — Honest CI:** Relansly shall fail CI when lint, types, tests, audit, or image scan fail, with no `continue-on-error` and no build ignore.
- **INV-7 — Secrets:** Relansly shall start outside Development only with a unique `JWT__SecretKey` of at least 32 characters that is not a committed placeholder.

## Shared nouns and seams

| Noun | Meaning | Major states | Record |
| --- | --- | --- | --- |
| Organization | Tenant | active, deactivated | PostgreSQL `Organizations` |
| User | Identity member | active, deactivated, invitation | PostgreSQL + Identity |
| Lead | Prospect | Kanban stage, assignee | PostgreSQL `Leads` |
| Stage | Pipeline column | order inside the org | PostgreSQL `Stages` |
| Task | Next action | open, due, done | PostgreSQL `Tasks` |
| Capture | Raw source + extraction | review draft, confirmed, rejected | No dedicated record yet |
| Notification | In-app reminder | read / unread | PostgreSQL `Notifications` |

```mermaid
erDiagram
  Organization ||--o{ User : contains
  Organization ||--o{ Lead : owns
  Organization ||--o{ Stage : defines
  Lead }o--|| Stage : sits_in
  Lead ||--o{ Task : next_action
  Lead ||--o{ Capture : origin
```

External seams:

| System | What crosses | Owner |
| --- | --- | --- |
| Brevo SMTP (free plan) | Invitations, reset, digest | Decision 2026-12-23; existing MailKit EmailService |
| GHCR | API and web images | Decision 2026-12-23; CI pushes there |
| OVHcloud VPS in Canada | docker-compose runtime, TLS | Decision 2026-12-23; `deploy.yml` still targets Azure |
| PostgreSQL 15 | Data + Hangfire | Repository |
| Redis | Cache / sessions | Repository |

```mermaid
flowchart LR
  Browser[Browser] --> Proxy[TLS proxy]
  Proxy --> Web[Next.js]
  Proxy --> Api[.NET API]
  Api --> Pg[(PostgreSQL)]
  Api --> Redis[(Redis)]
  Api --> Smtp[Brevo SMTP]
  Api --> Files[Tenant files]
```

## Journeys

**UJ-1 — Admin opens the organization.** An Admin registers, signs in, sees Users and Settings, creates a lead, saves a task. Epics: E01 (green CI), E04 (remaining screens).

**UJ-2 — Member follows up.** A member sees a due task, receives a reminder inside their organization, and the morning digest arrives by email. Epic: E03.

**UJ-3 — Reviewed capture.** A member pastes a screenshot, spreadsheet, email, or voice note, corrects the lead and next step, confirms. Nothing is saved before confirm. Epic: E05, after E02 for file persistence.

**UJ-4 — Beta operator.** The operator deploys GHCR images to the Canada VPS, TLS in front, nightly off-server Postgres backup. Epic: E02.

```mermaid
flowchart TD
  Start[Source: form, CSV, capture, email, voice] --> Review[Review lead + next step]
  Review --> Confirm{Confirm?}
  Confirm -->|yes| Save[Lead + task in the tenant]
  Confirm -->|no| Discard[Nothing saved]
  Save --> Pipeline[Kanban and My Day]
```

## Capabilities Matrix

| ID | Capability | Owning Epics | OKRs Moved |
| --- | --- | --- | --- |
| CAP-1 | CI quality, images, remaining findings | E01 | OKR-1 |
| CAP-2 | Beta security and deploy gate | E02 | OKR-2 |
| CAP-3 | Reminders and digest email | E03 | OKR-3 |
| CAP-4 | Remaining business UI, language, CAD, Relansly brand | E04 | OKR-1 |
| CAP-5 | Reviewed capture into lead + next step | E05 | OKR-4 |
| CAP-6 | Multi-tenant auth and pipeline already shipped | E01–E05 (base) | OKR-1 |

## Epic map

First epic: **E01**, because the owner order starts with `main` e2e, then #58 and #37, and because #58 will fail `main` on the next image push.

### E01: Delivery quality

CAP-1. CI, full-browser e2e, web image, bypass removal. Done when [#37](https://github.com/Sxwxdx10/LeadTracker/issues/37) and [#58](https://github.com/Sxwxdx10/LeadTracker/issues/58) are closed and `main` passes the full Playwright matrix. OKR-1. Waits on no other epic.

Saved for this epic:
- Full-browser e2e fixes on `main` (owner order; no dedicated issue in the supplied list).

### E02: Beta gate

CAP-2. Persistent files, backup/restore, TLS deploy, account deletion, invitation/reset SMTP. Done when the remaining [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47) Done-when checks are true on the target beta host. OKR-2. Waits on E01 for buildable images.

Saved for this epic:
- Images move to GHCR instead of Azure ACR.
- Beta: one OVHcloud VPS in Canada, docker-compose, TLS reverse proxy, nightly off-server Postgres backup.
- Current deploy config still targets Azure: to be migrated.
- Brevo SMTP for [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47).

### E03: Reminders and digest

CAP-3. Proof of reminder isolation; real digest email. Done when [#48](https://github.com/Sxwxdx10/LeadTracker/issues/48) is closed. OKR-3. Waits on E02 for production SMTP/TLS email.

Saved for this epic:
- Digest via Brevo free plan over SMTP, existing MailKit EmailService. It leaves at 7:00 in the organization's time zone, taken from the browser at sign-up and editable in the settings.
- Same SMTP setup as invitation/reset.

### E04: Remaining product and Relansly brand

CAP-4. Search suggestions, activities, attachments; name, logo, indexing, language, CAD. Done when the remainder of [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46) and [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49) is closed. OKR-1. Can proceed after E01; the owner order places it after E03.

Saved for this epic:
- UI fully bilingual, French first.
- Currency CAD.
- Relansly UI branding.

### E05: Capture

CAP-5. Shared review, then sources. Done when [#51](https://github.com/Sxwxdx10/LeadTracker/issues/51) is closed. OKR-4. Waits on E02 for tenant files, and starts with [#52](https://github.com/Sxwxdx10/LeadTracker/issues/52).

Saved for this epic:
- Internal order from [#51](https://github.com/Sxwxdx10/LeadTracker/issues/51): #52, #53, #54, #57, #55, #56.

## Deferred decisions and risks

| ID | Question | Who decides | When |
| --- | --- | --- | --- |
| OQ-P1 | Numeric OKR bands | Owner | Before judging beta |
| OQ-P2 | Counter-metrics | Owner | With OQ-P1 |
| OQ-P3 | Public Relansly domain | Owner | Before indexing |
| OQ-P4 | USPTO, similar CA marks, social handles | Owner | #49 comment |
| OQ-P5 | Inbound email provider for #55 | E05 | Before #55 |
| OQ-P6 | Server OCR if browser Tesseract fails (#53) | E05 | If the failure is observed |
| OQ-P7 | Voice transcription: where and which service (#56) | E05 | Before #56 |
| OQ-P8 | Off-server backup destination | E02 | Before the beta gate |
| OQ-P9 | TLS proxy name (Nginx exists locally) | E02 | Before beta deploy |
| OQ-P11 | Application Insights in beta, or Serilog logs only | E02 | Before the VPS |
| OQ-P12 | Should full-browser e2e on `main` get its own GitHub issue? | Owner | Before E01 |

Risks: `deploy.yml` and ADR-008 still describe Azure; following them as-is would miss the OVH/GHCR target. `LanguageProvider` is not mounted in the app. Default currency display is still USD.
