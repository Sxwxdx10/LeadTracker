# Relansly — documents produit / product documents

Index des documents de planification BMAD, versionnés dans le dépôt.  
Index of the BMAD planning documents, versioned in the repository.

Le produit s’appelle **Relansly**. Le dépôt, les dossiers, les projets .NET et une partie de l’UI utilisent encore LeadTracker / Lead Tracker.  
The product is named **Relansly**. The repository, folders, .NET projects, and some UI copy still use LeadTracker / Lead Tracker.

Chaque document existe en français (`*.fr.md`) puis en anglais (`*.en.md`).  
Each document exists in French (`*.fr.md`) and English (`*.en.md`).

| Document | FR | EN | Rôle / role |
| --- | --- | --- | --- |
| Brief produit / Product brief | [brief.fr.md](brief.fr.md) | [brief.en.md](brief.en.md) | Pourquoi Relansly existe, pour qui, et ce que la v1 vise. / Why Relansly exists, who it serves, and what v1 aims to deliver. |
| PRD | [prd.fr.md](prd.fr.md) | [prd.en.md](prd.en.md) | Résultats, invariants, capacités et carte des epics. / Outcomes, invariants, capabilities, and the epic map. |
| Architecture | [architecture.fr.md](architecture.fr.md) | [architecture.en.md](architecture.en.md) | Spine technique : stack réelle, décisions, hébergement bêta cible. / Technical spine: live stack, decisions, target beta hosting. |
| Epics et stories | [epics.fr.md](epics.fr.md) | [epics.en.md](epics.en.md) | Backlog aligné sur les issues GitHub ouvertes. / Backlog mapped to the open GitHub issues. |

## Sources

- [`AGENTS.md`](../../AGENTS.md)
- [`README.md`](../../README.md)
- [`docs/`](../)
- Code dans `api/` et `web/`
- Workflows [`.github/workflows/`](../../.github/workflows/)
- Issues GitHub ouvertes : [#37](https://github.com/Sxwxdx10/LeadTracker/issues/37), [#38](https://github.com/Sxwxdx10/LeadTracker/issues/38), [#46](https://github.com/Sxwxdx10/LeadTracker/issues/46)–[#49](https://github.com/Sxwxdx10/LeadTracker/issues/49), [#51](https://github.com/Sxwxdx10/LeadTracker/issues/51)–[#58](https://github.com/Sxwxdx10/LeadTracker/issues/58)
- Décisions du propriétaire datées du 2026-12-23, enregistrées dans ces documents

## Règle de lecture / reading rule

Le code vivant l’emporte sur la documentation lorsqu’ils divergent.  
Live code wins over documentation when they disagree.

Les chiffres, utilisateurs, dates ou décisions absents des sources sont listés comme **questions ouvertes**. Ils ne sont pas inventés.  
Numbers, users, dates, or decisions missing from the sources are listed as **open questions**. They are not invented.

## BMAD

BMAD 7.3.0 est installé (`_bmad/`, `.agents/skills/bmad-*`).  
`_bmad/config.toml` pointe encore `output_folder` vers `_bmad-output/` (gitignoré) et `project_name` vers `LeadTracker`. Ces documents vivent dans `docs/product/` pour être versionnés. Un changement de config BMAD n’est pas inclus ici.
