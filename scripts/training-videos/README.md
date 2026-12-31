# Vidéos de formation (YouTube)

Fabrique une vidéo MP4 1080p par tutoriel du Centre de formation
(`src/lib/training/content-*.ts`), filmée dans le **vrai logiciel** sur une
agence de démonstration locale (« Votre Agence », données fictives : aucune
donnée réelle n'apparaît) :
- un écran-titre ;
- chaque étape : capture réelle de l'écran, curseur, clic, zoom, sous-titres ;
- un écran de fin avec une astuce ;
- la voix off (edge-tts, voix Henri ou Denise) ;
- la musique originale atténuée sous la voix ;
- une miniature YouTube.

## Prérequis

- ffmpeg et ffprobe dans le PATH ;
- Python avec `pip install edge-tts` ;
- Google Chrome ;
- le `.env` local, pour la base de données de dev.

## Agence de démonstration

```bash
npx tsx --env-file=.env scripts/training-videos/seed-demo.ts          # crée / remet à zéro « votre-agence »
npx tsx --env-file=.env scripts/training-videos/seed-demo.ts --clean  # la supprime
```

Base locale `hadj_oumra` uniquement (le script refuse toute autre base).
Connexion : `admin@votre-agence.ne` / `Demo-2026`. Relancez-le avant une
fabrication complète : il remet toutes les données dans leur état de départ.

## Plans de tournage

`shots.ts` décrit, pour chaque tutoriel, une prise de vue par étape (page,
actions, élément visé, clic réel ou non). Règle : on ne clique jamais un bouton
qui enregistre ; on le montre. Pour contrôler les prises sans fabriquer de
vidéo (serveur de production lancé sur le port 3100, voir plus bas) :

```bash
MSYS_NO_PATHCONV=1 npx tsx --env-file=.env scripts/training-videos/review.ts [slug…]
```

Planches de contrôle : `videos-formation/.work/review/<slug>/planche.jpg`.
`explore.ts` sert au repérage (capture + inventaire des boutons d'une page).

Sous Git Bash, préfixez par `MSYS_NO_PATHCONV=1` : sinon les chemins
`/agency-admin/…` sont transformés en chemins Windows.

## Fabriquer

```bash
npx next build
npx tsx --env-file=.env scripts/training-videos/build.ts                   # toutes les vidéos manquantes
npx tsx --env-file=.env scripts/training-videos/build.ts --force           # tout refaire
npx tsx --env-file=.env scripts/training-videos/build.ts inscrire-pelerin  # une seule vidéo
```

Options : `--voice denise` (voix féminine), `--music chemin/vers/musique.mp3`.

Le script démarre lui-même un serveur de production local sur le port 3100, avec
`TRAINING_STUDIO=1` et `DEV_DEFAULT_TENANT=votre-agence` (pour un serveur lancé
à la main : `TRAINING_STUDIO=1 DEV_DEFAULT_TENANT=votre-agence npx next start -p 3100`). La page studio n'existe qu'avec cette variable, jamais en
production.

Fichiers produits dans `videos-formation/` (ignoré par git) :
- `NN-slug.mp4` : les vidéos ;
- `NN-slug.jpg` : les miniatures ;
- `youtube.md` : titre, description avec chapitres, et tags à copier pour chaque vidéo.

## Après publication sur YouTube

Collez chaque lien dans `src/lib/training/videos.ts`. Le tutoriel affiche alors
la vidéo YouTube à la place de l'animation intégrée.

Quand une fonctionnalité change : modifiez le tutoriel concerné dans
`content-*.ts` et sa prise de vue dans `shots.ts`, refaites sa vidéo (`… build.ts <slug> --force`), puis remplacez
la vidéo sur YouTube.
