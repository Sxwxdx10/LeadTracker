---
title: "Relansly — PRD d’initiative"
template: prd
status: draft
created: "2026-12-23"
updated: "2026-12-23"
sources:
  - docs/product/brief.fr.md
  - AGENTS.md
  - README.md
  - docs/MANUEL_UTILISATEUR.md
  - docs/adr/
  - GitHub issues #37, #38, #46, #47, #48, #49, #51-#58
  - Décisions propriétaire 2026-12-23
---

# Relansly — PRD d’initiative

Lecteurs : propriétaire, builders, agents. Sources : brief, code, ADR, issues ouvertes, décisions du 2026-12-23. Issue parente du backlog actuel : [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38).

## Table des matières

- [Problème et utilisateurs](#problème-et-utilisateurs)
- [OKR](#okr)
- [Périmètre et non-objectifs](#périmètre-et-non-objectifs)
- [Invariants](#invariants)
- [Noms partagés et coutures](#noms-partagés-et-coutures)
- [Parcours](#parcours)
- [Matrice des capacités](#matrice-des-capacités)
- [Carte des epics](#carte-des-epics)
- [Décisions différées et risques](#décisions-différées-et-risques)

## Problème et utilisateurs

Les petites organisations suivent des prospects. Relansly leur donne un espace isolé, un pipeline, et une prochaine action. L’audit [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38) a jugé la bêta no-go le 23 décembre 2026. Un premier chemin testeur existe après les PR #50 et #59. Les issues ouvertes listent le reste.

Utilisateurs : Admin d’organisation et membres, tels que décrits dans le manuel. Non-utilisateurs : le prospect lui-même ; Relansly ne lui écrit pas et ne l’appelle pas.

Le coût du problème pour un utilisateur réel n’est pas mesuré dans les sources.

## OKR

Le propriétaire n’a fourni aucun objectif chiffré, aucune baseline, ni aucune bande Passable / Bon / Excellent. Inventer ces nombres est interdit. Les OKR ci-dessous restent des résultats observables tirés des issues. Les bandes chiffrées sont des questions ouvertes (OQ-P1).

| ID | Mesure | Aujourd’hui | Passable | Bon | Excellent | Mesure en production | Epics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 — Chemin testeur | Un Admin inscrit termine le chemin [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38) sans écran factice | Premier chemin livré (PR #50, #59) ; issues restantes ouvertes | Non fixé | Non fixé | Non fixé | Parcours manuel + e2e CI | E01, E04 |
| OKR-2 — Porte bêta | Les critères « Done when » de [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47) sont vrais | Partiel après PR #59 | Non fixé | Non fixé | Non fixé | Contrôles sécu, restore, déploiement | E02 |
| OKR-3 — Relance | Rappel mono-tenant prouvé ; digest e-mail réel | Jobs planifiés ; digest dans l’app et par e-mail, sans preuve SMTP réelle ([#48](https://github.com/Sxwxdx10/LeadTracker/issues/48)) | Non fixé | Non fixé | Non fixé | Preuve live + réception SMTP | E03 |
| OKR-4 — Capture revue | Un testeur enregistre lead + prochaine action depuis chaque source | Non livré ([#51](https://github.com/Sxwxdx10/LeadTracker/issues/51)–[#57](https://github.com/Sxwxdx10/LeadTracker/issues/57)) | Non fixé | Non fixé | Non fixé | Parcours testeur par source | E05 |

Contre-métriques : aucune n’a été choisie. OQ-P2.

## Périmètre et non-objectifs

**Maintenant, dans l’ordre propriétaire du 2026-12-23 :**

1. Corrections e2e tous navigateurs sur `main`.
2. [#58](https://github.com/Sxwxdx10/LeadTracker/issues/58) image Docker web.
3. [#37](https://github.com/Sxwxdx10/LeadTracker/issues/37) contournements CI et findings sécurité restants.
4. [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47) porte bêta.
5. [#48](https://github.com/Sxwxdx10/LeadTracker/issues/48) rappels et digest.
6. Reste de [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46) et [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49), y compris la marque Relansly dans l’UI.
7. Epic capture, en commençant par [#52](https://github.com/Sxwxdx10/LeadTracker/issues/52).

**Plus tard :** indexation publique, lancement public, date de bêta (aucune date fixée).

**Jamais, d’après les issues :** contact automatique du lead ; inbox ou composeur ; enregistrement d’appel en direct.

| Surface | Reste | Change | Ajouté | Ne doit pas changer |
| --- | --- | --- | --- | --- |
| Auth | JWT, cookie refresh HttpOnly, jeton d’accès en mémoire | E-mails d’invitation et de reset via SMTP Brevo | — | Isolation `org_id` depuis le JWT |
| UI | Parcours leads / Kanban / tâches | Nom Relansly, bilinguisme FR d’abord, CAD | Suggestions de recherche, activités, pièces jointes ([#46](https://github.com/Sxwxdx10/LeadTracker/issues/46)) | Copie FR/EN synchronisée une fois i18n branché |
| Ops | Compose local, CI GitHub Actions | Images GHCR ; bêta VPS OVHcloud Canada | Sauvegarde Postgres hors serveur | Secrets hors dépôt |
| Capture | Import CSV / Sheets de base ; OCR capture d’écran navigateur | Revue avant enregistrement | E-mail transféré, note vocale | Fichiers capturés dans le tenant |

## Invariants

- **INV-1 — Isolation tenant :** Relansly shall limiter chaque lecture et écriture métier à l’`org_id` du JWT authentifié.
- **INV-2 — En-tête org :** IF `X-Org-Id` est présent sur une requête authentifiée et diffère du claim `org_id`, THEN Relansly shall rejeter la requête.
- **INV-3 — Jetons :** Relansly shall garder le jeton d’accès en mémoire et le refresh token dans le cookie HttpOnly `refreshToken` limité à `/api/auth`.
- **INV-4 — Contact du lead :** Relansly shall s’abstenir d’envoyer un e-mail, un SMS ou un appel au prospect capturé.
- **INV-5 — Fichiers capturés :** IF un fichier, une transcription ou un corps d’e-mail de capture existe, THEN Relansly shall le rendre visible uniquement aux membres de l’organisation qui l’a capturé.
- **INV-6 — CI honnête :** Relansly shall faire échouer la CI lorsque lint, types, tests, audit ou scan d’image échouent, sans `continue-on-error` ni ignore de build.
- **INV-7 — Secrets :** Relansly shall démarrer hors Development seulement avec un `JWT__SecretKey` unique d’au moins 32 caractères, hors placeholder versionné.

## Noms partagés et coutures

| Nom | Sens | États majeurs | Enregistrement |
| --- | --- | --- | --- |
| Organisation | Tenant | active, désactivée | PostgreSQL `Organizations` |
| Utilisateur | Membre Identity | actif, désactivé, invitation | PostgreSQL + Identity |
| Lead | Prospect | étape Kanban, assigné | PostgreSQL `Leads` |
| Étape | Colonne de pipeline | ordre dans l’org | PostgreSQL `Stages` |
| Tâche | Prochaine action | à faire, due, faite | PostgreSQL `Tasks` |
| Capture | Source brute + extraction | brouillon de revue, confirmée, rejetée | Pas encore un enregistrement dédié |
| Notification | Rappel in-app | lue / non lue | PostgreSQL `Notifications` |

```mermaid
erDiagram
  Organisation ||--o{ Utilisateur : contient
  Organisation ||--o{ Lead : possede
  Organisation ||--o{ Etape : definit
  Lead }o--|| Etape : est_dans
  Lead ||--o{ Tache : prochaine_action
  Lead ||--o{ Capture : origine
```

Coutures externes :

| Système | Ce qui traverse | Propriétaire |
| --- | --- | --- |
| SMTP Brevo (plan gratuit) | Invitations, reset, digest | Décision 2026-12-23 ; EmailService MailKit existant |
| GHCR | Images API et web | Décision 2026-12-23 ; la CI y pousse |
| VPS OVHcloud Canada | Runtime docker-compose, TLS | Décision 2026-12-23 ; `deploy.yml` cible encore Azure |
| PostgreSQL 15 | Données + Hangfire | Dépôt |
| Redis | Cache / sessions | Dépôt |

```mermaid
flowchart LR
  Browser[Navigateur] --> Proxy[Proxy TLS]
  Proxy --> Web[Next.js]
  Proxy --> Api[API .NET]
  Api --> Pg[(PostgreSQL)]
  Api --> Redis[(Redis)]
  Api --> Smtp[Brevo SMTP]
  Api --> Files[Fichiers tenant]
```

## Parcours

**UJ-1 — Admin ouvre l’organisation.** Un Admin s’inscrit, se connecte, voit Utilisateurs et Paramètres, crée un lead, enregistre une tâche. Epics : E01 (CI verte), E04 (écrans restants).

**UJ-2 — Membre relance.** Un membre voit une tâche due, reçoit un rappel dans son organisation, et le digest du matin arrive par e-mail. Epic : E03.

**UJ-3 — Capture revue.** Un membre colle une capture, un tableur, un e-mail ou une note vocale, corrige le lead et la prochaine action, confirme. Rien n’est enregistré avant confirmation. Epic : E05, après E02 pour la persistance des fichiers.

**UJ-4 — Opérateur bêta.** L’opérateur déploie les images GHCR sur le VPS Canada, TLS devant, sauvegarde Postgres hors serveur la nuit. Epic : E02.

```mermaid
flowchart TD
  Start[Source: saisie, CSV, capture, e-mail, voix] --> Review[Revue lead + prochaine action]
  Review --> Confirm{Confirmer?}
  Confirm -->|oui| Save[Lead + tâche dans le tenant]
  Confirm -->|non| Discard[Rien enregistré]
  Save --> Pipeline[Kanban et Ma journée]
```

## Matrice des capacités

| ID | Capacité | Epics | OKR |
| --- | --- | --- | --- |
| CAP-1 | Qualité CI, images, findings restants | E01 | OKR-1 |
| CAP-2 | Porte sécurité et déploiement bêta | E02 | OKR-2 |
| CAP-3 | Rappels et digest e-mail | E03 | OKR-3 |
| CAP-4 | UI métier restante, langue, CAD, marque Relansly | E04 | OKR-1 |
| CAP-5 | Capture revue vers lead + prochaine action | E05 | OKR-4 |
| CAP-6 | Auth multi-tenant et pipeline déjà livrés | E01–E05 (socle) | OKR-1 |

## Carte des epics

Premier epic : **E01**, parce que l’ordre propriétaire commence par l’e2e `main`, puis #58 et #37, et parce que #58 cassera `main` au prochain push d’images.

### E01: Qualité de livraison

CAP-1. CI, e2e multi-navigateurs, image web, suppression des bypass. Terminé quand [#37](https://github.com/Sxwxdx10/LeadTracker/issues/37) et [#58](https://github.com/Sxwxdx10/LeadTracker/issues/58) sont clos et que `main` passe la matrice Playwright complète. OKR-1. N’attend aucun autre epic.

Saved for this epic:
- Corrections e2e tous navigateurs sur `main` (ordre propriétaire ; pas d’issue dédiée dans la liste fournie).

### E02: Porte bêta

CAP-2. Fichiers persistants, sauvegarde/restauration, déploiement TLS, suppression de compte, SMTP invitations/reset. Terminé quand les « Done when » restants de [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47) sont vrais sur l’hébergement bêta cible. OKR-2. Attend E01 pour des images constructibles.

Saved for this epic:
- Images vers GHCR plutôt qu’Azure ACR.
- Bêta : un VPS OVHcloud au Canada, docker-compose, proxy TLS, sauvegarde Postgres nocturne hors serveur.
- Config de déploiement actuelle encore Azure : à migrer.
- SMTP Brevo pour [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47).

### E03: Rappels et digest

CAP-3. Preuve d’isolation des rappels ; digest e-mail réel. Terminé quand [#48](https://github.com/Sxwxdx10/LeadTracker/issues/48) est clos. OKR-3. Attend E02 pour SMTP/TLS e-mail de production.

Saved for this epic:
- Digest via Brevo, plan gratuit, SMTP, EmailService MailKit existant. Il part à 7:00 dans le fuseau de l’organisation, repris du navigateur à l’inscription et modifiable dans les paramètres.
- Même SMTP que invitations/reset.

### E04: Produit restant et marque Relansly

CAP-4. Suggestions de recherche, activités, pièces jointes ; nom, logo, indexation, langue, CAD. Terminé quand le reste de [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46) et [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49) est clos. OKR-1. Peut avancer après E01 ; l’ordre propriétaire le place après E03.

Saved for this epic:
- UI entièrement bilingue, français d’abord.
- Devise CAD.
- Marque UI Relansly.

### E05: Capture

CAP-5. Revue partagée puis sources. Terminé quand [#51](https://github.com/Sxwxdx10/LeadTracker/issues/51) est clos. OKR-4. Attend E02 pour les fichiers tenant, et commence par [#52](https://github.com/Sxwxdx10/LeadTracker/issues/52).

Saved for this epic:
- Ordre interne de [#51](https://github.com/Sxwxdx10/LeadTracker/issues/51) : #52, #53, #54, #57, #55, #56.

## Décisions différées et risques

| ID | Question | Qui tranche | Quand |
| --- | --- | --- | --- |
| OQ-P1 | Bandes chiffrées des OKR | Propriétaire | Avant de juger la bêta |
| OQ-P2 | Contre-métriques | Propriétaire | Avec OQ-P1 |
| OQ-P3 | Domaine public Relansly | Propriétaire | Avant indexation |
| OQ-P4 | USPTO, marques CA proches, réseaux sociaux | Propriétaire | Commentaire #49 |
| OQ-P5 | Fournisseur d’entrée e-mail pour #55 | E05 | Avant #55 |
| OQ-P6 | OCR serveur si Tesseract navigateur échoue (#53) | E05 | Si l’échec est observé |
| OQ-P7 | Transcription vocale : où et quel service (#56) | E05 | Avant #56 |
| OQ-P8 | Destination de la sauvegarde hors serveur | E02 | Avant la porte bêta |
| OQ-P9 | Nom du proxy TLS (Nginx existe en local) | E02 | Avant le déploiement bêta |
| OQ-P11 | Application Insights en bêta, ou journaux Serilog seulement | E02 | Avant le VPS |
| OQ-P12 | Faut-il une issue GitHub pour l’e2e multi-navigateurs sur `main` ? | Propriétaire | Avant E01 |

Risques : `deploy.yml` et ADR-008 décrivent encore Azure ; les suivre tels quels manquerait la cible OVH/GHCR. `LanguageProvider` n’est pas monté dans l’app. L’affichage monétaire par défaut est encore USD.
