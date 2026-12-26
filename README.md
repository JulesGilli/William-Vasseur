# William Vasseur — 3D Artist

Portfolio et boutique de William Vasseur, artiste 3D. Le site présente ses projets, avec des modèles 3D manipulables dans la page, et une boutique. William gère lui-même son contenu depuis un éditeur intégré.

**Voir le site : [julesgilli.github.io/William-Vasseur](https://julesgilli.github.io/William-Vasseur/)**

## Fonctionnalités

- **Projets** : galeries d'images, vidéos et modèles 3D en temps réel
- **Boutique** : produits, choix du visuel et panier
- **Éditeur** (`/admin/`) : projets, page d'accueil, boutique, commandes et messages
- **Quatre langues** : français, anglais, espagnol et allemand
- **Thème clair ou sombre**

## Stack

- React 18, TypeScript, Vite et Tailwind CSS
- three.js avec React Three Fiber pour les modèles 3D, PlayCanvas pour le gaussian splatting
- Framer Motion pour les animations
- Supabase pour la base de données, le stockage et les Edge Functions
- Stripe pour le paiement

## Lancer le projet

```bash
npm install
npm run dev
```

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm run content` | Récupère le contenu publié par William |
| `npm run build` | Récupère le contenu, puis construit le site |
| `npm run preview` | Sert le site construit |
| `npm run lint` | Vérifie le code |

## Comment le contenu arrive sur le site

Le site public est statique. Avant chaque build, `tools/pull-content.mjs` récupère les projets et les textes publiés, les écrit dans `src/data/content.json` et prépare les images, vidéos et modèles 3D pour le web.

Chaque push sur `main` déploie le site sur GitHub Pages.

## Structure

```
admin/       Page d'entrée de l'éditeur
docs/        Guide de l'éditeur et notes techniques
src/         Site public et éditeur (src/admin)
supabase/    Migrations et Edge Functions
tools/       Préparation du contenu et des médias
```
