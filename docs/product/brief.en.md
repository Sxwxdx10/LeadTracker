---
title: "Relansly — product brief"
template: brief
status: draft
created: "2026-12-23"
updated: "2026-12-23"
sources:
  - AGENTS.md
  - README.md
  - docs/MANUEL_UTILISATEUR.md
  - docs/DOCUMENTATION_TECHNIQUE.md
  - docs/adr/
  - GitHub issues #37, #38, #46, #47, #48, #49, #51-#58
  - Owner decisions 2026-12-23
---

# Relansly — product brief

## Executive summary

Relansly is a multi-tenant web app for tracking prospects. A small organization records leads, moves them through a Kanban pipeline, plans the next action, and keeps data isolated by organization.

The name comes from the French « relance » (follow-up). The tagline idea is « Chaque prospect, une prochaine action. » / "Every lead, a next step." The intended UI is fully bilingual, French first, with CAD as the currency.

The repository already contains a tester path: registration, sign-in, leads, Kanban, tasks, CSV import. Private beta stays blocked until deploy, backups, real email, language, Relansly branding, and the CI/security gates listed in the open issues are closed. No beta date is set.

## Problem

The user manual describes the need of small organizations (SMEs, associations, clubs): track prospects, a pipeline, tasks, and simple reports.

The 23 December 2026 audit ([issue #38](https://github.com/Sxwxdx10/LeadTracker/issues/38)) concluded that private beta and public launch were then no-go. PRs [#50](https://github.com/Sxwxdx10/LeadTracker/pull/50) and [#59](https://github.com/Sxwxdx10/LeadTracker/pull/59) later made a first tester path usable. The still-open issues show what is missing before inviting testers: Docker images, CI bypasses, the deploy gate, reminders and digest, remaining UI wiring, name and language, then capture (screenshot, spreadsheet, email, voice note) into a lead and a next step.

The cost of the status quo is not measured in the sources. No user interview, lead volume, or conversion rate is documented here.

## Solution

Relansly is a web application. An organization registers, isolates its data, creates or imports leads, moves them on a Kanban board, and attaches tasks.

The product promise written in [issue #51](https://github.com/Sxwxdx10/LeadTracker/issues/51) and reused in [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49): a screenshot, voice note, forwarded email, or spreadsheet becomes a lead and a next step, after human review. That capture path is not shipped yet.

Outside that promise, the current product already covers JWT authentication, Kanban, tasks, partial search, reports, and CSV import/export, with gaps listed in the issues.

## What makes it different

The sources do not document a full competitive study. [Issue #49](https://github.com/Sxwxdx10/LeadTracker/issues/49) only notes that existing products already occupy nearby names (Relance CRM, PisteCRM, and other dropped names). Relanzo and Suivly were later dropped on 2026-12-23.

The real edge, from the code and the issues, is focus: tenant isolation already in place, pipeline plus next action, capture reviewed before save. No market size, customer quote, or adoption metric is available.

## Who it serves

The user manual targets small organizations: SMEs, associations, clubs. An organization Admin creates the account, manages users and stages, and works leads. Members work the pipeline and tasks.

The sources name no tester, interviewed persona, or organization count. Those items stay open questions.

## Success criteria

The owner has not set numeric OKRs. The observable bars already written in the issues are:

- A newly registered Admin can sign in, see Users and Settings, create or import a lead, save a task, with no mock screen on that path ([#38](https://github.com/Sxwxdx10/LeadTracker/issues/38)).
- The beta gate in [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47) is closed: persistent files, backup and restore, deploy with TLS and email, account deletion.
- Reminders stay inside one organization, and the daily digest sends a real email ([#48](https://github.com/Sxwxdx10/LeadTracker/issues/48)).
- The Relansly name is applied in the UI, and logo, indexing, and language are settled ([#49](https://github.com/Sxwxdx10/LeadTracker/issues/49)).
- A tester can capture from each of the four sources, review the lead and next step, correct them, and save ([#51](https://github.com/Sxwxdx10/LeadTracker/issues/51)).

## Scope

**In v1 / beta, from the code and the still-open issues:**

- Tester path already shipped (auth, leads, Kanban, tasks, basic CSV import).
- Full-browser e2e fixes on `main`, web Docker image ([#58](https://github.com/Sxwxdx10/LeadTracker/issues/58)), CI bypasses ([#37](https://github.com/Sxwxdx10/LeadTracker/issues/37)).
- Beta gate ([#47](https://github.com/Sxwxdx10/LeadTracker/issues/47)), including Brevo SMTP for invitations and password reset.
- Reminders and a real digest email via Brevo ([#48](https://github.com/Sxwxdx10/LeadTracker/issues/48)).
- Remainder of [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46) and [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49), including Relansly UI branding, bilingual copy, and CAD.
- Capture epic, starting with the shared review ([#52](https://github.com/Sxwxdx10/LeadTracker/issues/52)).

**Already written as out of scope:**

- Automatically emailing, texting, or calling the lead ([#51](https://github.com/Sxwxdx10/LeadTracker/issues/51), [#55](https://github.com/Sxwxdx10/LeadTracker/issues/55), [#57](https://github.com/Sxwxdx10/LeadTracker/issues/57)).
- Shared team inbox, dialer, marketing sequences ([#55](https://github.com/Sxwxdx10/LeadTracker/issues/55)).
- Live call recording ([#56](https://github.com/Sxwxdx10/LeadTracker/issues/56)).

**Later, with no date:** public launch, production indexing once the name is public.

## Vision

If reviewed capture works, Relansly can become the tool where every prospect arrives with a next action, whatever the source. That vision stays bounded by tenant isolation and by the rule that the product does not contact the lead without a human action.

## Open questions

- OQ-B1 — Which testers, how many organizations, and what invitation criterion for beta?
- OQ-B2 — Which public domain will be registered for Relansly?
- OQ-B3 — Does the tagline stay an idea, or become official UI copy?
- OQ-B4 — Which numeric signals does the owner want in order to judge beta?
- OQ-B5 — USPTO search, similar-sounding Canadian marks, and social handles: still open per the [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49) comment.
