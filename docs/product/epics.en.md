---
title: "Relansly — epics and stories"
status: draft
created: "2026-12-23"
updated: "2026-12-23"
sources:
  - docs/product/prd.en.md
  - docs/product/architecture.en.md
  - GitHub issues #37, #38, #46, #47, #48, #49, #51-#58
  - Owner decisions 2026-12-23
---

# Relansly — epics and stories

Initiative: make Relansly ready for a private beta, then ship reviewed capture. Parent backlog: [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38). The stories below **reuse the open GitHub issues**. Gaps are marked **Proposal**. No parallel issue is invented as if it already existed.

Owner order 2026-12-23: full-browser e2e on `main` → #58 → #37 → #47 → #48 → remainder of #46/#49 (Relansly branding) → capture starting with #52.

Numeric OKR bands are unset. “Done when” reuses the issues.

## Initiative

**Outcome:** a tester can use Relansly on the beta host, in French or English, with tenant isolation, real email, and later reviewed capture.

**Done when:** #37, #46, #47, #48, #49, #51–#58 are closed against their criteria, and the #38 path holds. #38 closes when those children close.

**Outside the initiative:** automatic contact of the lead; inbox; a dated public launch.

## E01 — Delivery quality

- covers: CAP-1
- issues: [#58](https://github.com/Sxwxdx10/LeadTracker/issues/58), [#37](https://github.com/Sxwxdx10/LeadTracker/issues/37)
- after: none
- risk: high (`main` will build images on the next push)

**Outcome:** `main` and PRs build, test, and scan with no bypass.

**Done when:** #37 and #58 criteria; full Playwright matrix green on `main`.

### S-E01-1 — Proposal — full-browser e2e on `main`

No issue in the supplied list. The owner order starts here. Current CI: Chromium only on PRs and pushes; full matrix on `main` every night and on manual runs (`chromium`, `firefox`, `webkit`, Mobile Chrome, Mobile Safari).

Verify: `pnpm exec playwright test` against API + `next start` as `e2e.yml` does.

### S-E01-2 — Issue #58 — web Docker image and pnpm 12

An older `node:20-alpine` has a corepack that looks for `pnpm.cjs`; `web/Dockerfile` pins the Node version. CI builds the images on PRs. `JWT__SecretKey` is documented for a fresh clone.

Verify: `docker compose up --build` starts `web` and `api`; CI builds the web image on PRs.

### S-E01-3 — Issue #37 — remove CI bypasses and remaining findings

`pnpm audit` and Trivy (filesystem and web image) fail CI. `zod` is upgraded, `ignoreBuildErrors` / `ignoreDuringBuilds` are removed, and the web image uses Node 24 without npm.

Verify: CI green without those flags; Trivy filesystem and image clean.

## E02 — Beta gate

- covers: CAP-2
- issues: [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47)
- after: E01
- risk: high

**Outcome:** a beta deploy serves web + API, persistent files, backup, TLS, email, account deletion.

**Done when:** #47 “Still missing”, on the OVH/GHCR target rather than Azure.

Already done by PR #59 (do not reopen): scoped metrics, refresh token out of JSON, revoke on deactivation, Nginx CORS, org export, org deactivation.

### S-E02-1 — Issue #47 — uploaded file persistence

Done in `deploy/`: a volume keeps the files across updates, and only the API, which checks the organization, serves them.

### S-E02-2 — Issue #47 — Postgres backup and restore

Built in `deploy/`: nightly encrypted archive of the database and the files, sent off the server, and a restore that CI runs on every change. Left: choose the destination (OQ-A1) and restore once from it.

### S-E02-3 — Issue #47 + decision — TLS beta deploy

Built in `deploy/`: docker-compose with Caddy for TLS, and the GHCR images. Left: the OVHcloud VPS in Canada, the domain, and the first real deploy. `deploy.yml` still targets Azure.

### S-E02-4 — Proposal — publish images to GHCR

Decision 2026-12-23. `ci.yml` pushes to GHCR, done together with #58. No dedicated issue in the list.

### S-E02-5 — Issue #47 + decision — invitation and reset SMTP

Same Brevo SMTP as the digest. MailKit EmailService already exists. MailHog locally.

### S-E02-6 — Issue #47 — user account deletion

Done: a user deletes their own account from their profile, and an administrator deletes the organization from its settings, with all its data and files. Both ask for the password.

## E03 — Reminders and digest

- covers: CAP-3
- issues: [#48](https://github.com/Sxwxdx10/LeadTracker/issues/48)
- after: E02 (SMTP/TLS email)
- risk: medium

**Outcome:** a due reminder reaches only its organization; the digest goes out by email.

**Done when:** #48 “Still missing”.

Already done by PR #59: jobs scheduled with dashboard off; task reads across the tenant filter for processing.

### S-E03-1 — Issue #48 — proof of reminder isolation

Verify: a due task in org A notifies A only, not B.

### S-E03-2 — Issue #48 + decision — Brevo digest email

In-app notification and email at 7:00. Real delivery through Brevo is still to be checked once E02 is in place.

### S-E03-3 — Issue #48 — digest timezone

The digest follows the organization's time zone, taken from the browser at sign-up and editable in the settings.

## E04 — Remaining product and Relansly brand

- covers: CAP-4
- issues: [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46), [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49)
- after: E01; owner order after E03
- risk: medium

**Outcome:** remaining UI talks to live APIs; the product is named Relansly in the interface, bilingual, CAD.

**Done when:** remainders of #49.

Already done by PR #59 for #46: stages, comments, saved filters, inline stage change, tap-to-call, repeatable seed. For #49: temporary pipeline mark, favicon, share image, manifest; indexing off unless `NEXT_PUBLIC_ALLOW_INDEXING=true`.

### S-E04-1 — Issue #46 — search suggestions

Done. The search suggests names, emails, and companies, whatever the capitals.

### S-E04-2 — Issue #46 — activities and attachments on the lead page

Done. The lead page shows activities, comments with replies, and attachments (API tests: #77).

### S-E04-3 — Issue #49 — Relansly UI branding

Done. The name was decided on 2026-12-23. Logo chosen on 2026-12-26: a y that goes up as an arrow, cut out of a circle, and "Relansly", whose line underlines the name then goes up through the y (`web/src/components/ui/logo.tsx`); badge: `web/public/badge-fr.svg` and `badge-en.svg`.

### S-E04-4 — Issue #49 + decision — bilingual UI, French first

Done. The interface is in French, and anyone can switch to English (`LanguageSelector`); the choice is kept in the browser. Guide: `web/docs/I18N.md`. The invitation, password and address emails follow the language of the person who asks for them. Still in a single language: the reminder and daily digest emails, the notifications and the error messages sent by the API.

### S-E04-5 — Issue #49 + decision — CAD currency

Done. Every amount is shown in Canadian dollars (`formatAmount`).

### S-E04-6 — Issue #49 — production indexing

Ready: build the web image with `NEXT_PUBLIC_ALLOW_INDEXING=true` and `NEXT_PUBLIC_APP_URL`. Stay noindex until the name is public. Domain: OQ-P3. USPTO / marks / social: OQ-P4.

## E05 — Capture

- covers: CAP-5
- issues: [#51](https://github.com/Sxwxdx10/LeadTracker/issues/51) parent; stories [#52](https://github.com/Sxwxdx10/LeadTracker/issues/52)–[#57](https://github.com/Sxwxdx10/LeadTracker/issues/57)
- after: E02 (tenant files); owner order after E04
- risk: high (personal data, extraction)

**Outcome:** each source produces a lead and a next step after review.

**Done when:** #51. Internal order from #51: #52, #53, #54, #57, #55, #56.

### S-E05-1 — Issue #52 — shared review before save

Done, with the screenshot as its first source (`CaptureReview`). Nothing is saved before confirm. Confirm creates the lead and one linked task.

### S-E05-2 — Issue #53 — screenshot into the review

Done. The browser reads the image (`tesseract.js`), with files the app serves itself: the image is not sent anywhere to be read. Sources: phone contact, Maps, LinkedIn, chat. A read that fails or finds nothing keeps the image, and the fields are filled by hand.

### S-E05-3 — Issue #54 — spreadsheet row review

Done, on the existing CSV/Sheets import (`ImportReview`). The preview shows the first rows and every skipped row (up to 200) with its reason, duplicates included. The user corrects what each column fills, and the preview follows. A lead gets a next step only from the date of its row or from the default chosen for the import.

### S-E05-4 — Issue #57 — capture isolation

Done for the screenshot and the voice note. Each is an attachment of the lead: only members of the organization can open it, and it is deleted with the lead. The review says so, and a box leaves the file out. The text read from an image is not stored. The body of an email and the text of a voice note are in the notes of the lead. Nothing is ever sent to the captured contact.

### S-E05-5 — Issue #55 — forwarded email

Paste: done. The review shows the sender, the subject, the contact and the message, read in the browser. The message is kept in the notes of the lead (10,000 characters at most), and the user can change it first. To do: one capture address per organization, with unknown senders rejected. It needs a domain and an inbound provider: OQ-P5.

### S-E05-6 — Issue #56 — voice note

Done. The user records up to 5 minutes in the browser, or chooses an audio file (10 MB). The API sends the audio to OVHcloud to become text, and stores nothing. The review shows the text, the lead and the next step that was said ("call her Thursday"). The text is kept in the notes of the lead, and the recording in its attachments unless the user leaves it out. When there is no text, the recording stays there to listen to, and the lead is typed by hand. Each user can send 30 notes an hour. To do before the beta: create the key (`Transcription__ApiKey`) and try real voices.

## Proposed stories (gaps)

| ID | Why | Epic |
| --- | --- | --- |
| S-E01-1 | Owner order with no issue in the list | E01 |
| S-E02-4 | GHCR decision with no dedicated issue | E02 |
| — | Point `_bmad/config.toml` at `docs/product` | outside the product backlog; PR suggestion only |

## Coverage of open issues

| Issue | Story |
| --- | --- |
| #37 | S-E01-3 |
| #38 | Initiative (parent) |
| #46 | S-E04-1, S-E04-2 |
| #47 | S-E02-1, S-E02-2, S-E02-3, S-E02-5, S-E02-6 |
| #48 | S-E03-1, S-E03-2 |
| #49 | S-E04-3, S-E04-4, S-E04-5, S-E04-6 |
| #51 | E05 |
| #52 | S-E05-1 |
| #53 | S-E05-2 |
| #54 | S-E05-3 |
| #55 | S-E05-5 |
| #56 | S-E05-6 |
| #57 | S-E05-4 |
| #58 | S-E01-2 |

## Open questions

Carry OQ-B*, OQ-P*, OQ-A* from the other documents. For the backlog:

- OQ-E1 — Create GitHub issues for S-E01-1 and S-E02-4?
- OQ-E2 — Does #38 stay the umbrella through capture, or close at the beta gate?
