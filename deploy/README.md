# Mettre Relansly en ligne

Un seul serveur, avec Docker : l'application web, l'API, la base de données, le https et une sauvegarde chiffrée chaque nuit. `test.sh` refait tout ce guide à chaque changement du code (démarrage, mise à jour, perte du serveur, restauration), sauf le vrai certificat, le vrai fournisseur de courriels et le vrai stockage des sauvegardes.

## Ce qu'il faut

- Un serveur Linux avec Docker 25 et Compose 2.24, ou plus récents, et seulement les ports 22, 80 et 443 ouverts.
- Un nom de domaine dont le DNS pointe vers ce serveur, avec un enregistrement A seulement. Avec un AAAA (IPv6), les visiteurs en IPv6 pourraient partager une seule limite d'essais de connexion.
- Un compte pour envoyer des courriels (SMTP).
- Un stockage compatible S3 **ailleurs que sur ce serveur**, pour les sauvegardes.

## Première installation

1. **Sur votre ordinateur, pas sur le serveur**, créez la clé des sauvegardes avec [age](https://github.com/FiloSottile/age) :

   ```bash
   age-keygen -o relansly-private.key
   ```

   Gardez ce fichier à deux endroits sûrs. **Sans lui, aucune sauvegarde ne peut être relue.** La ligne `public key: age1...` va dans `BACKUP_PUBLIC_KEY`.

2. Sur le serveur, copiez ce dépôt, puis remplissez les deux fichiers de réglages :

   ```bash
   cd LeadTracker/deploy
   cp .env.example .env
   cp backup.env.example backup.env
   chmod 600 .env backup.env
   ```

3. Démarrez. Le certificat https est demandé tout seul.

   ```bash
   docker compose up -d --wait
   ```

4. Ouvrez `https://votre-domaine`, créez votre organisation, demandez un nouveau mot de passe pour vérifier les courriels, puis vérifiez la première sauvegarde :

   ```bash
   docker compose exec backup backup.sh
   ```

**Faites une restauration d'essai avant d'inviter quelqu'un**, sur un autre serveur ou sur celui-ci tant qu'il est vide de vraies données. Sur un autre, mettez un autre `DOMAIN` et `SMTP_HOST=localhost`, sinon il enverrait de vrais courriels à vos utilisateurs, et donnez à `restore.sh` le nom de la sauvegarde.

## Mettre à jour

```bash
git pull
./update.sh
```

Le script fait une sauvegarde, puis remplace les conteneurs. Les fichiers envoyés, la base, les certificats et les clés sont dans des volumes et restent en place. Ne lancez jamais `docker compose down -v` : le `-v` efface ces volumes.

Pour choisir une version, mettez son étiquette dans `IMAGE_TAG`. Revenir à une version plus ancienne peut demander de restaurer la sauvegarde faite avant la mise à jour, car la base a pu changer.

## Sauvegardes

- Chaque nuit à 3 h, heure de Toronto (`BACKUP_HOUR`, `BACKUP_TIME_ZONE`). La base et les fichiers sont dans la même archive.
- L'archive est chiffrée avant de quitter le serveur, qui n'a pas la clé pour la relire.
- Les copies sont gardées 30 jours dans le stockage (`BACKUP_KEEP_DAYS`) et 7 jours sur le serveur (`BACKUP_KEEP_DAYS_HERE`).
- `docker compose ps` montre `backup` en `unhealthy` si la dernière sauvegarde réussie a plus de 28 heures. `docker compose logs backup` dit pourquoi. Personne n'est encore averti automatiquement.

`.env`, `backup.env` et la clé privée ne sont pas dans les sauvegardes. Gardez-en une copie ailleurs.

## Restaurer

Sur ce serveur, ou sur un nouveau après les étapes 2 et 3 :

```bash
./restore.sh /chemin/relansly-private.key                # la dernière sauvegarde
./restore.sh /chemin/relansly-private.key NOM_DU_FICHIER  # une autre, parmi celles affichées
```

Une restauration ramène aussi les comptes et les organisations supprimés après la sauvegarde : supprimez-les de nouveau.

Effacez ensuite la clé privée du serveur. L'application est arrêtée pendant la restauration. Rien n'est remplacé avant que l'archive soit lue au complet ; si la lecture échoue, les données actuelles restent en place. Les données remplacées restent sur le serveur, sous les noms affichés à la fin. Quand vous êtes certain de ne plus en avoir besoin, libérez la place avec ces noms :

```bash
docker compose exec postgres dropdb -U relansly relansly_before_DATE
docker compose exec backup rm -r /uploads/.before_DATE
```
