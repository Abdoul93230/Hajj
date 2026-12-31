import { TUTORIALS_1 } from "./content-1";
import { TUTORIALS_2 } from "./content-2";
import { TRAINING_VIDEOS } from "./videos";
import type { Theme, ThemeKey, Tutorial } from "./types";

export type { Theme, ThemeKey, Tutorial, Step, Scene } from "./types";

export const THEMES: Theme[] = [
  { key: "demarrage", title: "Prise en main", description: "Vos premiers pas dans l'outil", icon: "🚀", color: "from-sky-500 to-blue-600" },
  { key: "voyages", title: "Voyages & vols", description: "Offres, programmes, vols, manifestes", icon: "🕋", color: "from-violet-500 to-purple-600" },
  { key: "pelerins", title: "Pèlerins", description: "Inscriptions, dossiers, statuts", icon: "🧕", color: "from-emerald-500 to-green-600" },
  { key: "documents", title: "Documents & visas", description: "Passeports, pièces, visas", icon: "🛂", color: "from-teal-500 to-cyan-600" },
  { key: "paiements", title: "Paiements", description: "Versements, reçus, remboursements", icon: "💳", color: "from-amber-500 to-orange-600" },
  { key: "apporteurs", title: "Apporteurs", description: "Commissions et partenaires", icon: "🤝", color: "from-rose-500 to-pink-600" },
  { key: "messages", title: "Messages SMS", description: "Prévenir et relancer vos pèlerins", icon: "💬", color: "from-lime-500 to-green-600" },
  { key: "agence", title: "Votre agence", description: "Abonnement, site, personnalisation", icon: "🏢", color: "from-slate-500 to-gray-700" },
];

// Le lien YouTube (videos.ts) prime sur l'animation intégrée
export const TUTORIALS: Tutorial[] = [...TUTORIALS_1, ...TUTORIALS_2].map((t) =>
  TRAINING_VIDEOS[t.slug] ? { ...t, videoUrl: TRAINING_VIDEOS[t.slug] } : t,
);

/** Parcours de démarrage : l'essentiel, dans l'ordre où on le fait. */
export const ONBOARDING: string[] = [
  "decouvrir-espace",
  "creer-hajj",
  "programme-voyage",
  "inscrire-pelerin",
  "deposer-document",
  "enregistrer-versement",
  "recu-paiement",
  "sms-groupe",
];

export function getTutorial(slug: string): Tutorial | undefined {
  return TUTORIALS.find((t) => t.slug === slug);
}

export function getTheme(key: ThemeKey): Theme {
  return THEMES.find((t) => t.key === key)!;
}

export function tutorialsOfTheme(key: ThemeKey): Tutorial[] {
  return TUTORIALS.filter((t) => t.theme === key);
}

/** Tutoriels pertinents pour une page de l'outil (aide contextuelle). */
export function tutorialsForPath(pathname: string): Tutorial[] {
  const clean = pathname.replace(/\/+$/, "") || "/agency-admin";
  // Correspondance la plus précise d'abord (/agency-admin seul = tableau de bord)
  const exact = TUTORIALS.filter((t) =>
    t.paths.some((p) => (p === "/agency-admin" ? clean === p : clean === p || clean.startsWith(p + "/"))),
  );
  return exact.length ? exact : TUTORIALS.filter((t) => t.theme === "demarrage");
}

function normalize(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Recherche plein texte (titre, résumé, mots-clés, étapes). */
export function searchTutorials(query: string): Tutorial[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return TUTORIALS;
  const scored = TUTORIALS.map((t) => {
    const title = normalize(t.title);
    const meta = normalize([t.summary, ...t.keywords].join(" "));
    const body = normalize(t.steps.map((s) => `${s.title} ${s.text}`).join(" "));
    let score = 0;
    for (const w of words) {
      if (title.includes(w)) score += 5;
      else if (meta.includes(w)) score += 3;
      else if (body.includes(w)) score += 1;
      else return { t, score: 0 };
    }
    return { t, score };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.t);
}

/** Suivant dans le même thème (puis premier du thème suivant). */
export function nextTutorial(slug: string): Tutorial | undefined {
  const ordered = THEMES.flatMap((th) => tutorialsOfTheme(th.key));
  const i = ordered.findIndex((t) => t.slug === slug);
  return i >= 0 ? ordered[i + 1] : undefined;
}

export const TOTAL_MINUTES = TUTORIALS.reduce((s, t) => s + t.minutes, 0);
