/**
 * Centre de formation — format des tutoriels.
 *
 * Un tutoriel = quelques ÉTAPES courtes. Chaque étape porte :
 *   · un texte (affiché, imprimé dans le PDF) ;
 *   · une narration (lue à voix haute par le lecteur « vidéo ») ;
 *   · une SCÈNE : maquette d'écran animée (curseur, surbrillance, toast).
 *
 * Les scènes sont décrites en données (pas d'image ni de vidéo à produire) :
 * elles restent justes quand l'interface évolue et se traduisent facilement.
 * Un tutoriel peut aussi recevoir une vraie capture vidéo (`videoUrl`).
 */

export type ThemeKey =
  | "demarrage"
  | "voyages"
  | "pelerins"
  | "documents"
  | "paiements"
  | "apporteurs"
  | "messages"
  | "agence";

export type Theme = {
  key: ThemeKey;
  title: string;
  description: string;
  /** Emoji d'illustration (pas d'image à charger). */
  icon: string;
  /** Classe Tailwind de couleur d'accent. */
  color: string;
};

export type SceneView = "table" | "form" | "cards" | "detail" | "modal" | "print" | "phone";

export type Scene = {
  /** Entrée du menu latéral mise en évidence. */
  menu?: string;
  /** Titre de la page dans la maquette. */
  title?: string;
  /** Boutons en haut à droite. */
  actions?: string[];
  view: SceneView;
  /** Tableau : 1re ligne = en-têtes. */
  rows?: string[][];
  /** Champs de formulaire / modale. */
  fields?: { label: string; value?: string }[];
  /** Cartes de chiffres. */
  cards?: { label: string; value: string; tone?: "green" | "amber" | "red" | "blue" | "violet" }[];
  /** Onglets affichés (le 1er actif sauf si `focus` en désigne un). */
  tabs?: string[];
  /** Libellé EXACT de l'élément vers lequel le curseur se déplace. */
  focus?: string;
  /** Message de confirmation affiché après le « clic ». */
  toast?: string;
  /** Bulle d'explication posée sur la maquette. */
  note?: string;
};

export type Step = {
  title: string;
  /** Texte lu dans la page et dans le PDF. */
  text: string;
  /** Narration orale (par défaut : le texte). */
  say?: string;
  scene: Scene;
};

export type Tutorial = {
  slug: string;
  theme: ThemeKey;
  title: string;
  /** Une phrase : le résultat obtenu. */
  summary: string;
  minutes: number;
  level: "essentiel" | "courant" | "avancé";
  /** Réservé à l'administrateur de l'agence. */
  adminOnly?: boolean;
  /** Page de l'outil où l'on pratique (bouton « Essayer maintenant »). */
  href: string;
  /** Préfixes de chemins où l'aide contextuelle le propose. */
  paths: string[];
  keywords: string[];
  steps: Step[];
  tips?: string[];
  pitfalls?: string[];
  /** Vraie capture vidéo (YouTube, Cloudinary…) : remplace le lecteur animé. */
  videoUrl?: string;
};
