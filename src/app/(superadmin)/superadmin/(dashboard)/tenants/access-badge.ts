import { normalizePlan, planName } from "@/lib/plans";

// Libellés et couleurs (console sombre) des états d'accès d'une agence.
export const ACCESS_BADGE: Record<string, { label: string; cls: string }> = {
  ACTIVE:      { label: "Abonnement actif", cls: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" },
  TRIAL:       { label: "Essai en cours",   cls: "bg-blue-500/15 text-blue-400 border border-blue-500/30" },
  GRACE:       { label: "Délai de grâce",   cls: "bg-amber-500/15 text-amber-400 border border-amber-500/30" },
  EXPIRED:     { label: "Échu — lecture seule", cls: "bg-red-500/15 text-red-400 border border-red-500/30" },
  UNREGULATED: { label: "À régulariser",    cls: "bg-gray-500/15 text-gray-300 border border-gray-500/30" },
  SUSPENDED:   { label: "Suspendue",        cls: "bg-red-500/15 text-red-400 border border-red-500/30" },
};

// Couleurs (console sombre) des packs — les codes de l'ancienne grille prennent
// la couleur du pack actuel correspondant.
const PLAN_TONE: Record<string, { pill: string; text: string }> = {
  PACK_50:  { pill: "bg-gray-700 text-gray-300",          text: "text-gray-400" },
  PACK_100: { pill: "bg-amber-500/15 text-amber-400",     text: "text-amber-400" },
  PACK_250: { pill: "bg-emerald-500/15 text-emerald-400", text: "text-emerald-400" },
  PACK_500: { pill: "bg-sky-500/15 text-sky-400",         text: "text-sky-400" },
  NETWORK:  { pill: "bg-purple-500/15 text-purple-400",   text: "text-purple-400" },
};

export function planBadge(code: string): { label: string; pill: string; text: string } {
  return { label: planName(code), ...PLAN_TONE[normalizePlan(code)] };
}
