# Système de Seeding LeadTracker

Ce système permet de créer facilement des données de test pour tester l'application LeadTracker.

## 🎬 Préparer une démonstration

Avec l'application démarrée sur votre ordinateur :

```bash
./api/scripts/demo.sh             # un paysagiste
./api/scripts/demo.sh painting    # un peintre en bâtiment
```

Le script crée une nouvelle organisation fictive avec 20 leads et leurs prochaines actions, puis affiche le courriel et
le mot de passe pour s'y connecter. Vos autres organisations ne changent pas. Relancez-le le jour de la démonstration :
« Ma journée » part de la date du jour.

## 🚀 Utilisation Rapide

### 1. Authentification
D'abord, obtenez un token JWT en vous connectant via l'API d'authentification :

```bash
# Exemple de connexion
curl -X POST "http://localhost:8080/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "votre-email@example.com",
    "password": "votre-mot-de-passe",
    "organizationDomain": "votre-domaine-org",
    "rememberMe": false
  }'
```

### 2. Seeding des Données

#### Option A: Seeding Complet (Recommandé)
```bash
# Seeding de tout (stages + utilisateurs + leads)
curl -X POST "http://localhost:8080/api/seed/all?leadCount=20" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"
```

#### Option B: Seeding Séparé
```bash
# 1. Créer les stages par défaut
curl -X POST "http://localhost:8080/api/seed/stages" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"

# 2. Créer des utilisateurs de test
curl -X POST "http://localhost:8080/api/seed/users" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"

# 3. Créer des leads de test
curl -X POST "http://localhost:8080/api/seed/leads?count=20" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"
```

## 📋 Scripts de Test

### Script Bash (Linux/Mac)
```bash
# Rendre le script exécutable
chmod +x scripts/test-seeding.sh

# Exécuter les tests
./scripts/test-seeding.sh "http://localhost:8080" "VOTRE_TOKEN" "VOTRE_ORG_ID"
```

### Script PowerShell (Windows)
```powershell
# Exécuter les tests
.\scripts\test-seeding.ps1 -BaseUrl "http://localhost:8080" -Token "VOTRE_TOKEN" -OrgId "VOTRE_ORG_ID"
```

## 🎯 Données Créées

### Stages par Défaut
- **Nouveau** - Lead nouvellement créé
- **Qualifié** - Lead qualifié et intéressé  
- **Proposition** - Proposition envoyée
- **Négociation** - En cours de négociation
- **Fermé - Gagné** - Deal conclu avec succès
- **Fermé - Perdu** - Deal perdu

### Utilisateurs de Test
- Marie-Ève Gagnon (Estimatrice)
- Patrick Bouchard (Chef d'équipe)
- Sonia Lavoie (Adjointe administrative)

### Leads de Test
- **20 leads** par défaut (configurable), toujours les mêmes, assignés à la personne qui fait la demande
- Des clients fictifs d'un paysagiste de la région de Montréal, ou d'un peintre avec `trade=painting`
- Téléphones en 555-01xx et adresses `example.com` : personne ne peut être joint par erreur
- Des prochaines actions en retard, aujourd'hui et cette semaine

## 🔧 Configuration

### Paramètres Disponibles
- `count` : Nombre de leads à créer (défaut: 20)
- `trade` : `painting` pour un peintre, sinon un paysagiste
- `leadCount` : Alias pour `count` dans l'endpoint `/all`

### Exemples
```bash
# Créer 50 leads
curl -X POST "http://localhost:8080/api/seed/leads?count=50" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"

# Seeding complet avec 100 leads
curl -X POST "http://localhost:8080/api/seed/all?leadCount=100" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"
```

## 🛡️ Sécurité

- **Authentification requise** : Tous les endpoints nécessitent un token JWT valide
- **Isolation par organisation** : Les données sont créées uniquement pour l'organisation de l'utilisateur connecté
- **Pas de données sensibles** : Toutes les données sont fictives et sécurisées

## 🐛 Dépannage

### Erreur 401 (Non autorisé)
- Vérifiez que votre token JWT est valide
- Assurez-vous d'inclure le header `Authorization: Bearer VOTRE_TOKEN`
- Vérifiez que le token n'a pas expiré

### Erreur 400 (Mauvaise requête)
- Vérifiez que l'organisation de l'utilisateur est correctement configurée
- Assurez-vous d'inclure le header `X-Org-Id: VOTRE_ORG_ID`
- Vérifiez que l'utilisateur a les permissions nécessaires

### Erreur 500 (Erreur serveur)
- Vérifiez les logs de l'application
- Assurez-vous que la base de données est accessible
- Vérifiez que les migrations sont appliquées

## 📊 Vérification

Après le seeding, vous pouvez vérifier les données via l'API :

```bash
# Lister les leads
curl -X GET "http://localhost:8080/api/leads" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"

# Lister les stages
curl -X GET "http://localhost:8080/api/stages" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"

# Lister les utilisateurs
curl -X GET "http://localhost:8080/api/users" \
  -H "Authorization: Bearer VOTRE_TOKEN" \
  -H "X-Org-Id: VOTRE_ORG_ID"
```
