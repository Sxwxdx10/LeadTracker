---
title: "Relansly — epics et stories"
status: draft
created: "2026-12-23"
updated: "2026-12-23"
sources:
  - docs/product/prd.fr.md
  - docs/product/architecture.fr.md
  - GitHub issues #37, #38, #46, #47, #48, #49, #51-#58
  - Décisions propriétaire 2026-12-23
---

# Relansly — epics et stories

Initiative : rendre Relansly prêt pour une bêta privée, puis livrer la capture revue. Parent backlog : [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38). Les stories ci-dessous **reprennent les issues GitHub ouvertes**. Les trous sont marqués **Proposition**. Aucune issue parallèle n’est inventée comme si elle existait déjà.

Ordre propriétaire 2026-12-23 : e2e tous navigateurs sur `main` → #58 → #37 → #47 → #48 → reste #46/#49 (marque Relansly) → capture à partir de #52.

Les bandes OKR chiffrées ne sont pas fixées. « Done when » reprend les issues.

## Initiative

**Résultat :** un testeur peut utiliser Relansly sur l’hôte bêta, en français ou en anglais, avec isolation tenant, e-mails réels, et plus tard une capture revue.

**Done when :** #37, #46, #47, #48, #49, #51–#58 clos selon leurs critères, et le chemin #38 tenu. #38 se ferme quand ces enfants sont clos.

**Hors initiative :** contact automatique du lead ; inbox ; lancement public daté.

## E01 — Qualité de livraison

- covers: CAP-1
- issues: [#58](https://github.com/Sxwxdx10/LeadTracker/issues/58), [#37](https://github.com/Sxwxdx10/LeadTracker/issues/37)
- after: aucun
- risk: high (`main` construira les images au prochain push)

**Outcome :** `main` et les PR construisent, testent et scannent sans bypass.

**Done when :** critères #37 et #58 ; matrice Playwright complète verte sur `main`.

### S-E01-1 — Proposition — e2e tous navigateurs sur `main`

Pas d’issue dans la liste fournie. L’ordre propriétaire commence ici. CI actuelle : Chromium seulement en PR et à chaque push ; matrice complète sur `main` chaque nuit et en lancement manuel (`chromium`, `firefox`, `webkit`, Mobile Chrome, Mobile Safari).

Verify: `pnpm exec playwright test` contre API + `next start` comme `e2e.yml`.

### S-E01-2 — Issue #58 — image Docker web pnpm 12

Un ancien `node:20-alpine` contient un corepack qui cherche `pnpm.cjs` ; `web/Dockerfile` fixe la version de Node. CI construit les images en PR. `JWT__SecretKey` est documenté pour un clone frais.

Verify: `docker compose up --build` démarre `web` et `api` ; CI construit l’image web en PR.

### S-E01-3 — Issue #37 — retirer les bypass CI et findings restants

`pnpm audit` et Trivy (filesystem et image web) font échouer la CI. `zod` est mis à jour, `ignoreBuildErrors` / `ignoreDuringBuilds` sont retirés, et l’image web utilise Node 24 sans npm.

Verify: CI verte sans ces drapeaux ; Trivy filesystem et image propres.

## E02 — Porte bêta

- covers: CAP-2
- issues: [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47)
- after: E01
- risk: high

**Outcome :** un déploiement bêta sert web + API, fichiers persistants, sauvegarde, TLS, e-mail, suppression de compte.

**Done when :** « Still missing » de #47, sur la cible OVH/GHCR plutôt qu’Azure.

Déjà fait par PR #59 (ne pas rouvrir) : métriques scopées, refresh hors JSON, révocation à la désactivation, CORS Nginx, export org, désactivation org.

### S-E02-1 — Issue #47 — persistance des fichiers uploadés

Fait dans `deploy/` : un volume garde les fichiers d’une mise à jour à l’autre, et seule l’API, qui vérifie l’organisation, les sert.

### S-E02-2 — Issue #47 — sauvegarde et restauration Postgres

Construit dans `deploy/` : chaque nuit, une archive chiffrée de la base et des fichiers part hors du serveur, et la CI rejoue la restauration à chaque changement. Reste : choisir la destination (OQ-A1) et restaurer une fois depuis celle-ci.

### S-E02-3 — Issue #47 + décision — déploiement bêta TLS

Construit dans `deploy/` : docker-compose avec Caddy pour le TLS, et les images GHCR. Reste : le VPS OVHcloud au Canada, le domaine et le premier vrai déploiement. `deploy.yml` cible encore Azure.

### S-E02-4 — Proposition — publier les images sur GHCR

Décision 2026-12-23. `ci.yml` pousse vers GHCR, fait avec #58. Pas d’issue dédiée dans la liste.

### S-E02-5 — Issue #47 + décision — SMTP invitations et reset

Même SMTP Brevo que le digest. EmailService MailKit déjà présent. MailHog en local.

### S-E02-6 — Issue #47 — suppression de compte utilisateur

Fait : un utilisateur supprime son compte depuis son profil, et un administrateur supprime l’organisation depuis ses paramètres, avec toutes ses données et tous ses fichiers. Les deux demandent le mot de passe.

## E03 — Rappels et digest

- covers: CAP-3
- issues: [#48](https://github.com/Sxwxdx10/LeadTracker/issues/48)
- after: E02 (SMTP/TLS e-mail)
- risk: medium

**Outcome :** un rappel dû n’atteint que son organisation ; le digest part par e-mail.

**Done when :** « Still missing » de #48.

Déjà fait par PR #59 : jobs planifiés dashboard off ; lecture des tâches hors filtre tenant pour le traitement.

### S-E03-1 — Issue #48 — preuve d’isolation des rappels

Verify: une tâche due dans l’org A notifie A seulement, pas B.

### S-E03-2 — Issue #48 + décision — digest e-mail Brevo

Notification dans l’app et e-mail à 7:00. Reste à vérifier l’envoi réel par Brevo une fois E02 en place.

### S-E03-3 — Issue #48 — fuseau du digest

Le digest suit le fuseau de l’organisation, repris du navigateur à l’inscription et modifiable dans les paramètres.

## E04 — Produit restant et marque Relansly

- covers: CAP-4
- issues: [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46), [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49)
- after: E01 ; ordre propriétaire après E03
- risk: medium

**Outcome :** l’UI restante parle aux API live ; le produit s’appelle Relansly dans l’interface, bilingue, CAD.

**Done when :** restes #49.

Déjà fait par PR #59 pour #46 : étapes, commentaires, filtres enregistrés, changement d’étape, tap-to-call, seed répétable. Pour #49 : marque pipeline temporaire, favicon, image de partage, manifeste ; indexation off sauf `NEXT_PUBLIC_ALLOW_INDEXING=true`.

### S-E04-1 — Issue #46 — suggestions de recherche

Fait. La recherche propose des noms, emails et sociétés, sans tenir compte des majuscules.

### S-E04-2 — Issue #46 — activités et pièces jointes sur la fiche lead

Fait. La fiche affiche activités, commentaires avec réponses et pièces jointes (tests API : #77).

### S-E04-3 — Issue #49 — marque UI Relansly

Fait. Le nom est décidé depuis le 2026-12-23. Logo choisi le 2026-12-26 : un y qui monte en flèche, découpé dans un cercle, et « Relansly » dont le trait souligne le nom puis remonte par le y (`web/src/components/ui/logo.tsx`) ; écusson : `web/public/badge-fr.svg` et `badge-en.svg`.

### S-E04-4 — Issue #49 + décision — UI bilingue, français d’abord

Fait. L’interface est en français, et chacun peut passer à l’anglais (`LanguageSelector`) ; le choix est gardé dans le navigateur. Guide : `web/docs/I18N.md`. Les e-mails d’invitation, de mot de passe et d’adresse suivent la langue de la personne qui les demande. Restent dans une seule langue : les e-mails de rappel et du résumé du jour, les notifications et les messages d’erreur envoyés par l’API.

### S-E04-5 — Issue #49 + décision — devise CAD

Fait. Tous les montants s’affichent en dollars canadiens (`formatAmount`).

### S-E04-6 — Issue #49 — indexation de production

Prêt : construire l’image web avec `NEXT_PUBLIC_ALLOW_INDEXING=true` et `NEXT_PUBLIC_APP_URL`. Rester noindex tant que le nom n’est pas public. Domaine : OQ-P3. USPTO / marques / réseaux : OQ-P4.

## E05 — Capture

- covers: CAP-5
- issues: [#51](https://github.com/Sxwxdx10/LeadTracker/issues/51) parent ; stories [#52](https://github.com/Sxwxdx10/LeadTracker/issues/52)–[#57](https://github.com/Sxwxdx10/LeadTracker/issues/57)
- after: E02 (fichiers tenant) ; ordre propriétaire après E04
- risk: high (données personnelles, extraction)

**Outcome :** chaque source produit un lead et une prochaine action après revue.

**Done when :** #51. Ordre interne de #51 : #52, #53, #54, #57, #55, #56.

### S-E05-1 — Issue #52 — revue partagée avant enregistrement

Fait, avec la capture d’écran comme première source (`CaptureReview`). Rien n’est sauvé avant confirmation. Confirmation crée le lead et une tâche liée.

### S-E05-2 — Issue #53 — capture d’écran vers la revue

Fait. Le navigateur lit l’image (`tesseract.js`), avec des fichiers servis par l’app : l’image n’est envoyée nulle part pour être lue. Sources : contact téléphone, Maps, LinkedIn, chat. Une lecture qui échoue ou ne trouve rien garde l’image, et les champs se remplissent à la main.

### S-E05-3 — Issue #54 — revue des lignes tableur

Fait, sur l’import CSV/Sheets existant (`ImportReview`). L’aperçu montre les premières lignes et chaque ligne ignorée (jusqu’à 200) avec sa raison, doublons compris. L’utilisateur corrige ce que remplit chaque colonne, et l’aperçu suit. Un lead reçoit une prochaine étape seulement par la date de sa ligne ou par le choix par défaut fait pour l’import.

### S-E05-4 — Issue #57 — isolation des captures

Fait pour la capture d’écran et la note vocale. Chacune est une pièce jointe du lead : seuls les membres de l’organisation peuvent l’ouvrir, et elle est supprimée avec le lead. La revue le dit, et une case permet de ne pas garder le fichier. Le texte lu dans une image n’est pas enregistré. Le corps d’un courriel et le texte d’une note vocale sont dans les notes du lead. Rien n’est jamais envoyé au contact capturé.

### S-E05-5 — Issue #55 — e-mail transféré

Collage : fait. La revue montre l’expéditeur, l’objet, le contact et le message, lus dans le navigateur. Le message est gardé dans les notes du lead (10 000 caractères au maximum), et l’utilisateur peut le modifier avant. À faire : une adresse de capture par organisation, avec les expéditeurs inconnus rejetés. Il faut un domaine et un fournisseur d’entrée : OQ-P5.

### S-E05-6 — Issue #56 — note vocale

Fait. L’utilisateur enregistre jusqu’à 5 minutes dans le navigateur, ou choisit un fichier audio (10 Mo). L’API envoie l’audio à OVHcloud pour en faire du texte, et n’enregistre rien. La revue montre le texte, le lead et la prochaine étape qui a été dite (« la rappeler jeudi »). Le texte est gardé dans les notes du lead, et l’enregistrement dans ses pièces jointes sauf si l’utilisateur le refuse. Sans texte, l’enregistrement reste là pour être écouté, et le lead est rempli à la main. Chaque utilisateur peut envoyer 30 notes par heure. À faire avant la bêta : créer la clé (`Transcription__ApiKey`) et essayer de vraies voix.

## Stories proposées (écarts)

| ID | Pourquoi | Epic |
| --- | --- | --- |
| S-E01-1 | Ordre propriétaire sans issue dans la liste | E01 |
| S-E02-4 | Décision GHCR sans issue dédiée | E02 |
| — | Pointer `_bmad/config.toml` vers `docs/product` | hors backlog produit ; suggestion PR seulement |

## Couverture des issues ouvertes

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

## Questions ouvertes

Reprendre OQ-B*, OQ-P*, OQ-A* des autres documents. Pour le backlog :

- OQ-E1 — Créer des issues GitHub pour S-E01-1 et S-E02-4 ?
- OQ-E2 — #38 reste-t-il l’umbrella jusqu’à la capture, ou se ferme-t-il à la porte bêta ?
