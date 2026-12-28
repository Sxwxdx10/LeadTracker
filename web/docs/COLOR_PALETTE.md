# Couleurs de Relansly

Deux couleurs, deux rôles. Le reste est neutre.

| Rôle | Couleur | Classes |
| --- | --- | --- |
| **Agir** : bouton principal, lien, page active | Vert | `brand-700` (`#047857`) pour les boutons, `brand-800` pour les liens et les textes, `brand-50` pour un fond |
| **Ce qui vient ensuite** : la prochaine action | Or | `gold-50` et `gold-300` pour la carte, `gold-800` pour le texte |
| Texte, bordures, fonds | Gris légèrement vert | `gray-900`, `gray-600`, `gray-200`, `gray-50` |
| En retard, supprimer, erreur | Rouge | `red-700` sur `red-50` |

## Règles

- Une seule carte dorée par page (`GoldCard`) : la seule chose à faire maintenant. Si tout est doré, rien ne l'est.
- Un seul bouton vert plein par zone. Les autres boutons sont `outline` ou `ghost`.
- Pas de bleu, de violet ni d'orange, même dans les graphiques : verts, or et gris.
- Le texte blanc va sur `brand-700` ou plus foncé (5,5:1). Sur `brand-600`, il n'est pas assez lisible (3,8:1).
- La couleur ne porte jamais l'information seule : un texte ou une forme la dit aussi.

## Composants communs

- `components/layout/Page` : le titre, un fait court et les boutons de chaque page.
- `components/layout/SettingsNav` : les pages de paramètres côte à côte.
- `components/tasks/NextActionCard` et `components/tasks/TaskRow` : la prochaine action et les autres tâches.
