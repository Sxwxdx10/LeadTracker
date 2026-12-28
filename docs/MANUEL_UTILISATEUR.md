# Manuel Utilisateur - Relansly

**Version:** 1.0  
**Date:** Décembre 2025  
**Équipe:** Relansly (EQ24)

---

## Table des matières

1. [Introduction](#introduction)
2. [Premiers pas](#premiers-pas)
3. [Gestion des leads](#gestion-des-leads)
4. [Pipeline Kanban](#pipeline-kanban)
5. [Tâches et rappels](#tâches-et-rappels)
6. [Recherche et filtres](#recherche-et-filtres)
7. [Rapports et analyses](#rapports-et-analyses)
8. [Import et export](#import-et-export)
9. [Gestion des utilisateurs](#gestion-des-utilisateurs)
10. [Paramètres](#paramètres)
11. [FAQ](#faq)

---

## Introduction

### Qu'est-ce que Relansly ?

Relansly est une application web de gestion de leads (prospects) conçue spécialement pour les petites organisations (PME, associations, clubs). Elle vous permet de suivre vos prospects, gérer votre pipeline de ventes, planifier des tâches et générer des rapports simples.

### Fonctionnalités principales

- ✅ **Gestion multi-tenant** : Chaque organisation a son propre espace isolé
- ✅ **Pipeline Kanban** : Visualisez et gérez vos leads avec un tableau Kanban interactif
- ✅ **CRUD complet** : Créez, modifiez, supprimez et consultez vos leads facilement
- ✅ **Tâches et rappels** : Planifiez des actions et recevez des rappels
- ✅ **Recherche avancée** : Trouvez rapidement vos leads avec des filtres puissants
- ✅ **Rapports** : Visualisez vos performances avec des graphiques et statistiques
- ✅ **Import/Export CSV** : Importez vos données existantes ou exportez pour analyse
- ✅ **Assistants IA** : Demandez à votre assistant de chercher ou d'ajouter un lead

---

## Premiers pas

### Créer un compte

1. Sur la page d'accueil, cliquez sur **"Commencer"**
2. Remplissez le formulaire : prénom, nom, nom de l'entreprise, adresse email et mot de passe. Les règles du mot de passe se cochent pendant que vous l'écrivez, et l'œil l'affiche
3. Cliquez sur **"Créer le compte"** : vous êtes connecté

Ensuite, votre adresse email et votre mot de passe suffisent pour vous connecter.

### Première connexion

Tant que vous n'avez aucun lead, la page **Leads** propose toutes les façons d'en ajouter : importer une liste, ajouter à la main, lire une photo, coller un courriel, dicter une note vocale ou lire une feuille Google Sheets. Votre pipeline est juste en dessous, avec ses étapes par défaut.

### Interface principale

Relansly s'ouvre sur **Ma journée** : la prochaine chose à faire est sur fond doré, avec les boutons pour appeler ou écrire. Une fois faite, cliquez sur **"C'est fait"** : si rien d'autre n'est prévu avec ce lead, la prochaine relance vous est proposée, déjà remplie.

Les autres pages sont en haut de l'écran, ou en bas sur un téléphone : **Leads**, **Tâches**, **Statistiques** et, pour les administrateurs, **Paramètres**.

---

## Gestion des leads

### Créer un lead

#### Méthode 1 : Création manuelle

1. Cliquez sur le bouton **"Nouveau lead"** (en haut à droite)
2. Entrez un nom ou une entreprise : c'est tout ce qui est obligatoire. Le téléphone s'écrit comme vous voulez, par exemple `514 555-1234`
3. Au besoin, ouvrez **"Plus de détails"** pour le titre, le poste, la source, la valeur estimée et la probabilité
4. Choisissez la date où Relansly doit vous rappeler de relancer ce lead, ou décochez la case
5. Cliquez sur **"Créer le lead"**

#### Méthode 2 : Importer une liste Excel ou CSV

Voir la section [Import et export](#import-et-export)

### Consulter un lead

1. Dans la liste des leads ou le tableau Kanban, cliquez sur un lead
2. La page de détail s'ouvre avec :
   - **La prochaine action**, sur fond doré, et les étapes du pipeline : cliquez sur une étape pour y déplacer le lead
   - **Les informations** du lead, à droite (en dessous sur un téléphone)
   - **Onglet Tâches** : Tâches associées au lead
   - **Onglet Activités** : Appels, emails, réunions et notes. Cliquez sur **"Terminer"** pour noter le résultat et la durée
   - **Onglet Commentaires** : Commentaires et réponses. Vous pouvez modifier ou supprimer les vôtres ; un commentaire qui a des réponses ne peut pas être supprimé
   - **Onglet Pièces jointes** : PDF, images, texte, CSV, Word, Excel ou PowerPoint, 10 Mo au maximum par fichier

### Modifier un lead

1. Ouvrez la page de détail du lead
2. Cliquez sur le bouton **"Modifier"** (en haut à droite)
3. Modifiez les champs souhaités
4. Cliquez sur **"Enregistrer"**

### Supprimer un lead

⚠️ **Attention** : Cette action est irréversible !

1. Ouvrez la page de détail du lead
2. Cliquez sur le bouton **"Supprimer"** (en haut de la page)
3. Si le lead a des tâches, elles seront supprimées avec lui : vérifiez la liste affichée, puis cliquez sur **"Continuer"**
4. Cliquez sur **"Supprimer définitivement"**

### Assigner un lead

Pour assigner un lead à un membre de votre équipe :

1. Ouvrez la page de détail du lead
2. Dans la section **"Assigné à"**, sélectionnez un utilisateur
3. Le lead apparaîtra dans la liste des leads de cette personne

---

## Pipeline Kanban

### Vue d'ensemble

Le tableau Kanban vous permet de visualiser vos leads organisés par étapes du pipeline de ventes. Chaque colonne représente une étape (ex: "Nouveau", "Qualifié", "Négociation", "Fermé").

Chaque carte dit quand la prochaine tâche du lead est prévue, en rouge si elle est en retard. **"À planifier"**, en doré, veut dire que rien n'est prévu avec ce lead.

Le bouton **"…"** permet de choisir plusieurs leads à la fois, d'afficher les métriques, de changer la taille des cartes et d'exporter en CSV.

### Déplacer un lead

1. Dans le tableau Kanban, trouvez le lead à déplacer
2. Cliquez et maintenez sur la carte du lead
3. Faites glisser la carte vers la colonne de destination
4. Relâchez pour confirmer

Le lead changera automatiquement d'étape et sera mis à jour dans la base de données.

### Personnaliser les étapes

Les administrateurs peuvent personnaliser les étapes du pipeline :

1. Allez dans **Paramètres** > **Étapes**
2. Cliquez sur le nom d'une étape pour le changer : il est enregistré quand vous quittez le champ
3. Écrivez le nom d'une nouvelle étape en bas de la liste, puis cliquez sur **"Ajouter"**
4. La corbeille supprime une étape. Celles des ventes gagnées et perdues restent toujours

### Statistiques par étape

Chaque colonne du Kanban affiche :
- Le nombre de leads dans cette étape
- La valeur totale des leads (si renseignée)

---

## Tâches et rappels

### Créer une tâche

#### Depuis un lead

1. Ouvrez la page de détail d'un lead
2. Allez dans l'onglet **"Tâches"**
3. Cliquez sur **"Nouvelle tâche"**
4. Remplissez le formulaire :
   - **Titre** : Description courte de la tâche
   - **Description** : Détails (optionnel)
   - **Type** : Appel, Email, Réunion, Suivi
   - **Priorité** : Basse, Moyenne, Haute, Urgente
   - **Date d'échéance** : Date limite pour accomplir la tâche
   - **Rappel** : Cochez si vous voulez recevoir un rappel
   - **Date du rappel** : Quand recevoir le rappel (avant l'échéance)
   - **Assigné à** : Vous ou un membre de l'équipe
5. Cliquez sur **"Créer"**

#### Tâche indépendante

1. Allez dans **Tâches**
2. Cliquez sur **"Nouvelle tâche"**
3. Remplissez le formulaire (identique à ci-dessus)
4. Vous pouvez optionnellement lier la tâche à un lead

### Gérer les rappels

À la date et heure spécifiées, la personne assignée à la tâche reçoit une notification dans l'application et un email. Si la tâche est déplacée, le rappel part au nouveau moment. Une tâche terminée, annulée ou supprimée n'envoie plus de rappel. Pour activer/désactiver les rappels :

1. Ouvrez la tâche
2. Cochez/décochez **"Activer le rappel"**
3. Modifiez la date du rappel si nécessaire
4. Enregistrez

### Résumé du jour

Chaque matin à 7 h, vous recevez une notification et un email avec vos tâches de la journée. Si vous n'avez rien de prévu, rien n'est envoyé. L'heure suit le fuseau horaire de l'organisation, qu'un administrateur peut changer dans **Paramètres** > **Organisation**.

### Répéter une tâche

En créant une tâche, activez **"Récurrence"** et choisissez la fréquence, l'intervalle et, si besoin, la date de fin (ce jour est inclus). Les tâches de la semaine à venir sont ajoutées chaque nuit, chacune avec son propre rappel. Une tâche ajoutée que vous déplacez ou supprimez n'est pas créée à nouveau, et déplacer la première tâche ne change pas les suivantes.

### Marquer une tâche comme terminée

Cliquez sur le cercle devant la tâche. Elle passe dans les tâches terminées.

### Filtrer les tâches

Dans la page **Tâches**, vous pouvez filtrer par :
- **Statut** : En attente, En cours, Terminée, Annulée
- **Priorité** : Toutes, Basse, Moyenne, Haute, Urgente
- **Assigné à** : Moi, Tous, ou un utilisateur spécifique
- **Date d'échéance** : Aujourd'hui, Cette semaine, Ce mois, En retard

---

## Recherche et filtres

### Recherche simple

1. Dans la barre de recherche (en haut de la liste des leads), tapez :
   - Un nom ou un titre de lead
   - Un email
   - Un nom d'entreprise
   - Un mot des notes
2. Les résultats s'affichent en temps réel, avec ou sans majuscules
3. Dès deux caractères, des noms, emails et entreprises vous sont proposés : cliquez dessus, ou choisissez avec les flèches et **Entrée**

### Filtres

Cliquez sur **"Filtres"**. Les plus utiles sont en haut : **Mes leads**, **Qualifiés**, **Fort potentiel**, vos filtres sauvegardés et les étapes. **"Plus de critères"** ouvre les propriétaires, les entreprises, la période de création, la valeur et la probabilité.

### Combiner les filtres

Vous pouvez combiner plusieurs filtres pour affiner votre recherche. Par exemple :
- Leads "Qualifiés" créés "Ce mois-ci" avec une valeur "Supérieure à 5000$"

### Sauvegarder un filtre

1. Configurez vos filtres
2. Cliquez sur **"Sauvegarder"**
3. Donnez un nom au filtre (ex: "Leads qualifiés ce mois")
4. Le filtre apparaîtra en haut des filtres

---

## Rapports et analyses

### Ouvrir les statistiques

Cliquez sur **"Statistiques"** dans le menu. Choisissez une période (7, 30 ou 90 derniers jours, 12 derniers mois, ou vos propres dates) et, si vous êtes plusieurs, une personne. Tout ce qui est sur la page suit ces choix, et l'adresse de la page les garde.

### Ce que comptent les chiffres

- **Nouveaux leads** : les leads ajoutés pendant la période
- **Ventes** et **Revenus** : les leads gagnés pendant la période, même s'ils ont été ajoutés avant. Le montant est la valeur estimée du lead
- **Taux de conversion** : parmi les nouveaux leads de la période, la part de ceux qui sont déjà gagnés

Les jours sont ceux du fuseau horaire de votre organisation. Pour les ventes conclues avant la mise à jour de décembre 2026, la date est celle de la dernière modification du lead.

### Les quatre onglets

1. **Parcours des leads** : combien de leads sont arrivés à chaque étape, la part venue de l'étape précédente, et combien y sont maintenant. Cliquez sur ce dernier nombre pour voir ces leads. Un lead perdu ne compte qu'à la première étape
2. **Sources** : leads, ventes et revenus de chaque source, y compris les leads sans source
3. **Équipe** : les mêmes chiffres par personne, avec la vente moyenne et le nombre de jours jusqu'à la vente
4. **Tendances** : leads, ventes, revenus et taux de conversion par jour, semaine ou mois

### Télécharger les statistiques

Cliquez sur **PDF**, **Excel** ou **CSV** en haut de la page. Le fichier contient les chiffres des quatre onglets, pour la période et la personne choisies.

---

## Import et export

### Importer une liste Excel ou CSV

1. Dans **Leads**, cliquez sur **"Nouveau lead"**, puis sur l'onglet **Excel ou CSV**
2. Déposez votre fichier (.xlsx, .xls ou .csv), ou copiez les cellules de votre tableur et collez-les dans la case : l'aperçu s'affiche
3. Vérifiez les noms, les montants et les erreurs, indiquées avec leur numéro de ligne
4. Cliquez sur **"Importer"** : seules les lignes valides sont importées

#### Format du fichier

La première ligne peut contenir les titres des colonnes, en français ou en anglais. Sans titres, Relansly devine les colonnes d'après leur contenu, et vous corrigez au besoin. Dans un fichier Excel, la première feuille qui contient des données est lue.

Chaque ligne doit contenir :
- **Courriel** ou **Téléphone**
- **Entreprise**, **Prénom**, **Nom** ou **Nom complet** : un seul suffit

Colonnes optionnelles :
- **Titre** (poste)
- **Montant** ou **Valeur** : `1234,56`, `1 234,56 $` et `$1,234.56` donnent le même montant. `1,234` vaut mille deux cent trente-quatre, et `1.234`, ambigu, est signalé
- **Probabilité** : un nombre entier de 0 à 100, avec ou sans `%`
- **Source**
- **Notes**

Une ligne en erreur n'est pas importée, et son numéro est affiché. Un lead déjà présent dans vos leads, ou plus haut dans le fichier, est un doublon : sa ligne est ignorée. Relansly le reconnaît à son courriel ou, sans courriel, à son téléphone et à son nom. Si l'import est interrompu, aucun lead n'est enregistré et vous pouvez recommencer avec le même fichier.

#### Exemple de CSV

```csv
Prénom;Nom;Courriel;Téléphone;Nom de l'entreprise;Montant
Jean;Dupont;jean.dupont@example.com;514-123-4567;Acme Inc;5 000,00 $
Marie;Martin;marie.martin@example.com;418-987-6543;TechCorp;1234,56
```

### Exporter des leads

1. Dans la liste des leads, configurez vos filtres si nécessaire
2. Cliquez sur **"Exporter"** (en haut à droite)
3. Choisissez le format : **CSV** ou **Excel**
4. Le fichier sera téléchargé avec tous les leads visibles (selon les filtres)

---

## Gestion des utilisateurs

### Inviter un utilisateur

Seuls les administrateurs peuvent inviter des utilisateurs :

1. Allez dans **Paramètres** > **Utilisateurs**
2. Cliquez sur **"Inviter un utilisateur"**
3. Entrez l'email de la personne à inviter
4. Choisissez le rôle :
   - **Utilisateur** : Peut créer/modifier des leads et tâches
   - **Administrateur** : Accès complet, peut gérer les utilisateurs et paramètres
5. Cliquez sur **"Envoyer l'invitation"**
6. La personne recevra un email avec un lien d'activation

### Gérer les utilisateurs

Dans **Paramètres** > **Utilisateurs**, vous pouvez :
- Voir la liste de tous les utilisateurs
- Modifier le rôle d'un utilisateur
- Désactiver un utilisateur (il ne pourra plus se connecter)

### Rôles et permissions

#### Utilisateur standard
- Créer, modifier, supprimer ses propres leads
- Voir tous les leads de l'organisation
- Créer et gérer des tâches
- Accéder aux rapports
- Importer/Exporter des données

#### Administrateur
- Toutes les permissions utilisateur
- Gérer les utilisateurs (inviter, modifier, désactiver)
- Modifier les paramètres de l'organisation
- Personnaliser le pipeline
- Accéder aux paramètres avancés

---

## Paramètres

### Paramètres du profil

1. Cliquez sur votre nom/avatar (en haut à droite)
2. Sélectionnez **"Profil"**
3. Modifiez :
   - Prénom et nom
   - Email (nécessite confirmation)
   - Mot de passe
   - Photo de profil
4. Cliquez sur **"Enregistrer"**

### Supprimer son compte

1. Ouvrez votre **Profil**, cliquez sur **"Options du compte"**, puis sur **"Supprimer mon compte"**
2. Entrez votre mot de passe

Votre nom, votre email et vos notifications sont effacés pour toujours. Ce que vous avez ajouté reste à l'organisation, sous le nom « Compte supprimé ». Vos leads en cours, vos activités prévues et vos tâches à faire passent à un administrateur.

- Si vous êtes le seul administrateur, nommez-en d'abord un autre dans **Paramètres** > **Organisation** > **Membres**.
- Si vous êtes la dernière personne, l'organisation est supprimée avec votre compte, après une deuxième confirmation, avec votre mot de passe.

Un administrateur peut aussi supprimer toute l'organisation, avec ses données et ses comptes, dans **Paramètres** > **Organisation** > **"Options de l'organisation"**.

### Paramètres de l'organisation

Disponibles uniquement pour les administrateurs :

1. Allez dans **Paramètres** > **Organisation**
2. Modifiez :
   - **Nom de l'organisation**
   - **Domaine** (identifiant unique)
   - **Logo** (optionnel)
   - **Adresse** (optionnel)
   - **Téléphone** (optionnel)
   - **Fuseau horaire** : pour les dates des notifications, les rappels et le résumé du jour

### Paramètres du pipeline

1. Allez dans **Paramètres** > **Pipeline**
2. **Ajouter une étape** :
   - Cliquez sur **"Nouvelle étape"**
   - Entrez le nom
   - Choisissez une couleur
   - Définissez l'ordre
3. **Modifier une étape** :
   - Cliquez sur l'étape
   - Modifiez le nom, la couleur ou l'ordre
4. **Supprimer une étape** :
   - Cliquez sur la corbeille de l'étape, puis confirmez
   - ⚠️ Si l'étape a des leads, ils sont tous affichés et vous confirmez deux fois. Ils sont alors déplacés vers l'étape "Non assigné", avec le même statut : une vente reste comptée dans les rapports
   - "Non assigné" est créée au besoin, et ne peut être supprimée que lorsqu'elle est vide

### Connecter un assistant IA

Votre assistant IA peut chercher vos leads, en ajouter avec leur prochaine étape, et vous dire quelles relances sont dues.

1. Cliquez sur votre nom (en haut à droite), puis sur **"Assistants IA"**
2. Donnez un nom à l'assistant, puis cliquez sur **"Créer une clé"**
3. Copiez la commande dans votre terminal si vous utilisez Claude Code. Sinon, donnez l'adresse et l'en-tête à un assistant qui accepte un serveur MCP
4. Essayez : « Quelles sont mes relances en retard ? »

- La clé n'est affichée qu'une fois. Gardez-la secrète, comme un mot de passe : qui l'a peut lire vos leads.
- L'assistant voit les mêmes leads que vous. Il ne peut ni contacter un lead, ni modifier ou supprimer ce qui existe.
- Un lead déjà présent (même email, ou même téléphone et même nom) n'est pas ajouté une deuxième fois, sauf si vous le confirmez.
- Pour retirer l'accès, cliquez sur la corbeille de la clé. L'effet est immédiat.
- Tant que Relansly n'est pas en ligne, seul un assistant installé sur le même ordinateur peut s'y connecter. Les assistants utilisés dans le navigateur, comme claude.ai, demandent aussi une connexion par OAuth, qui n'est pas encore faite.

### Notifications

Configurez comment vous recevez les notifications :

1. Allez dans **Paramètres** > **Notifications**
2. Activez/désactivez :
   - **Email** : Recevoir des emails pour les rappels et notifications importantes
   - **Notifications in-app** : Afficher des notifications dans l'application

---

## FAQ

### Questions générales

**Q: Combien de leads puis-je créer ?**  
R: Il n'y a pas de limite au nombre de leads que vous pouvez créer.

**Q: Puis-je utiliser Relansly avec plusieurs organisations ?**  
R: Non, chaque compte est lié à une seule organisation. Si vous travaillez pour plusieurs organisations, vous devrez créer un compte séparé pour chacune.

**Q: Mes données sont-elles sécurisées ?**  
R: Oui, chaque organisation a son propre espace isolé. Vos données ne sont accessibles qu'aux membres de votre organisation.

### Questions techniques

**Q: Puis-je accéder à Relansly depuis mon téléphone ?**  
R: Oui, Relansly est une application web responsive qui fonctionne sur mobile, tablette et ordinateur.

**Q: Puis-je synchroniser mes données avec d'autres outils ?**  
R: Relansly importe les fichiers Excel et CSV, les lignes copiées d'un tableur et les feuilles Google Sheets partagées, et exporte en CSV.

**Q: Que se passe-t-il si j'oublie mon mot de passe ?**  
R: Cliquez sur "Mot de passe oublié" sur la page de connexion. Vous recevrez un email avec un lien pour réinitialiser votre mot de passe.

### Questions sur les fonctionnalités

**Q: Puis-je personnaliser les champs d'un lead ?**  
R: Actuellement, les champs sont fixes. La personnalisation des champs est prévue pour une version future.

**Q: Puis-je créer des rapports personnalisés ?**  
R: Les rapports disponibles sont prédéfinis. La création de rapports personnalisés est prévue pour une version future.

**Q: Comment fonctionnent les rappels ?**  
R: Les rappels sont envoyés par email à la date et heure spécifiées. Assurez-vous que les notifications email sont activées dans vos paramètres.

---

## Support

### Besoin d'aide ?

- **Documentation** : Consultez ce manuel utilisateur
- **Contact** : Pour toute question, contactez votre administrateur système

### Signaler un problème

Si vous rencontrez un bug ou un problème :
1. Notez les étapes pour reproduire le problème
2. Faites une capture d'écran si possible
3. Contactez votre administrateur avec ces informations

---

**Dernière mise à jour :** Décembre 2025  
**Version du manuel :** 1.0  
**Équipe Relansly (EQ24)**

