---
title: "Relansly — brief produit"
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
  - Décisions propriétaire 2026-12-23
---

# Relansly — brief produit

## Résumé exécutif

Relansly est une application web multi-tenant de suivi de prospects. Une petite organisation y enregistre ses leads, les fait avancer dans un pipeline Kanban, planifie la prochaine action, et garde les données isolées par organisation.

Le nom vient du français « relance ». L’idée de slogan est « Chaque prospect, une prochaine action. » / « Every lead, a next step. » L’interface visée est entièrement bilingue, français d’abord, avec la devise CAD.

Le dépôt contient déjà un chemin testeur : inscription, connexion, leads, Kanban, tâches, import CSV. La bêta privée reste bloquée tant que le déploiement, les sauvegardes, les e-mails réels, la langue, la marque Relansly et les portes CI/sécurité listées dans les issues ouvertes ne sont pas clos. Aucune date de bêta n’est fixée.

## Problème

Le manuel utilisateur décrit le besoin des petites organisations (PME, associations, clubs) : suivre des prospects, un pipeline, des tâches et des rapports simples.

L’audit du 23 décembre 2026 (issue [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38)) a conclu que la bêta privée et le lancement public étaient alors no-go. Les PR [#50](https://github.com/Sxwxdx10/LeadTracker/pull/50) et [#59](https://github.com/Sxwxdx10/LeadTracker/pull/59) ont ensuite rendu un premier chemin testeur utilisable. Les issues encore ouvertes montrent ce qui manque pour inviter des testeurs : images Docker, contournements CI, porte de déploiement, rappels et digest, câblage restant de l’UI, nom et langue, puis la capture (capture d’écran, tableur, e-mail, note vocale) vers un lead et une prochaine action.

Le coût du statu quo n’est pas mesuré dans les sources. Aucun entretien utilisateur, volume de leads ou taux de conversion n’est documenté ici.

## Solution

Relansly est une application web. Une organisation s’inscrit, isole ses données, crée ou importe des leads, les déplace sur un Kanban, et attache des tâches.

La promesse produit écrite dans l’issue [#51](https://github.com/Sxwxdx10/LeadTracker/issues/51) et reprise dans [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49) : une capture d’écran, une note vocale, un e-mail transféré ou un tableur devient un lead et une prochaine action, après revue humaine. Cette capture n’est pas encore livrée.

Hors de cette promesse, le produit actuel couvre déjà l’authentification JWT, le Kanban, les tâches, la recherche partielle, les rapports, et l’import/export CSV, avec des écarts listés dans les issues.

## Ce qui le distingue

Les sources ne documentent pas d’étude concurrentielle complète. L’issue [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49) note seulement que des produits existants occupent déjà des noms proches (Relance CRM, PisteCRM, et d’autres noms écartés). Relanzo et Suivly ont ensuite été écartés le 2026-12-23.

L’avantage réel, d’après le code et les issues, est le focus : isolation multi-tenant déjà en place, pipeline et prochaine action, capture revue avant enregistrement. Aucune taille de marché, citation client ou métrique d’adoption n’est disponible.

## À qui il s’adresse

Le manuel utilisateur vise les petites organisations : PME, associations, clubs. Un Admin d’organisation crée le compte, gère les utilisateurs et les étapes, et travaille les leads. Les membres travaillent le pipeline et les tâches.

Les sources ne nomment aucun testeur, persona interviewé, ni volume d’organisations. Ces éléments restent des questions ouvertes.

## Critères de succès

Aucun OKR chiffré n’a été fixé par le propriétaire. Les barres observables déjà écrites dans les issues sont :

- Un Admin nouvellement inscrit peut se connecter, voir Utilisateurs et Paramètres, créer ou importer un lead, enregistrer une tâche, sans écran factice sur ce chemin ([#38](https://github.com/Sxwxdx10/LeadTracker/issues/38)).
- La porte bêta de [#47](https://github.com/Sxwxdx10/LeadTracker/issues/47) est close : fichiers persistants, sauvegarde et restauration, déploiement avec TLS et e-mail, suppression de compte.
- Les rappels restent dans une organisation, et le digest quotidien envoie un vrai e-mail ([#48](https://github.com/Sxwxdx10/LeadTracker/issues/48)).
- Le nom Relansly est appliqué à l’UI, le logo, l’indexation et la langue sont tranchés ([#49](https://github.com/Sxwxdx10/LeadTracker/issues/49)).
- Un testeur peut capturer depuis les quatre sources, revoir le lead et la prochaine action, corriger, puis enregistrer ([#51](https://github.com/Sxwxdx10/LeadTracker/issues/51)).

## Périmètre

**Dans la v1 / bêta, d’après le code et les issues encore ouvertes :**

- Chemin testeur déjà livré (auth, leads, Kanban, tâches, import CSV de base).
- Corrections e2e multi-navigateurs sur `main`, image web Docker ([#58](https://github.com/Sxwxdx10/LeadTracker/issues/58)), contournements CI ([#37](https://github.com/Sxwxdx10/LeadTracker/issues/37)).
- Porte bêta ([#47](https://github.com/Sxwxdx10/LeadTracker/issues/47)), y compris SMTP Brevo pour invitations et réinitialisation.
- Rappels et digest e-mail réel via Brevo ([#48](https://github.com/Sxwxdx10/LeadTracker/issues/48)).
- Reste de [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46) et [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49), y compris la marque Relansly dans l’UI, le bilinguisme et le CAD.
- Epic capture, en commençant par la revue partagée ([#52](https://github.com/Sxwxdx10/LeadTracker/issues/52)).

**Hors périmètre déjà écrit :**

- Envoi automatique d’e-mail, SMS ou appel au lead ([#51](https://github.com/Sxwxdx10/LeadTracker/issues/51), [#55](https://github.com/Sxwxdx10/LeadTracker/issues/55), [#57](https://github.com/Sxwxdx10/LeadTracker/issues/57)).
- Boîte de réception partagée, composeur, séquences marketing ([#55](https://github.com/Sxwxdx10/LeadTracker/issues/55)).
- Enregistrement d’appel en direct ([#56](https://github.com/Sxwxdx10/LeadTracker/issues/56)).

**Plus tard, sans date :** lancement public, indexation de production une fois le nom public.

## Vision

Si la capture revue fonctionne, Relansly peut devenir l’outil où chaque prospect arrive avec une prochaine action, quelle que soit la source. Cette vision reste bornée par l’isolation tenant et par l’interdiction de contacter le lead sans action humaine.

## Questions ouvertes

- OQ-B1 — Quels testeurs, combien d’organisations, et quel critère d’invitation pour la bêta ?
- OQ-B2 — Quel domaine public sera enregistré pour Relansly ?
- OQ-B3 — Le slogan reste-t-il une idée, ou devient-il le texte UI officiel ?
- OQ-B4 — Quels signaux chiffrés le propriétaire veut-il pour juger la bêta ?
- OQ-B5 — Recherche USPTO, marques canadiennes proches, et identifiants sociaux : encore ouverts selon le commentaire de [#49](https://github.com/Sxwxdx10/LeadTracker/issues/49).
