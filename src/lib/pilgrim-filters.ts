// ─── Filtres pèlerins partagés (registre + panneau d'un voyage) ──────────────
// Mêmes règles, mêmes libellés aux deux endroits : un chiffre affiché dans un
// compteur correspond toujours exactement à la liste obtenue en cliquant dessus.
// Fichier sans dépendance serveur : importable côté client.

export type Gender = "M" | "F" | "UNKNOWN";
export type GenderFilter = "ALL" | Gender;

export type PaymentState = "paid" | "partial" | "none";
/** « unpaid » = tout pèlerin qui doit encore de l'argent (acompte versé OU rien versé). */
export type PaymentFilter = "ALL" | "paid" | "unpaid" | "partial" | "none";

export type FlightFilter = "ALL" | "CHARTER" | "REGULAR" | "NONE";

export function normalizeGender(g: string | null | undefined): Gender {
  const v = (g ?? "").trim().toUpperCase();
  if (v === "M" || v.startsWith("MASC") || v === "HOMME" || v === "MALE") return "M";
  if (v === "F" || v.startsWith("FÉM") || v.startsWith("FEM") || v === "FEMME" || v === "FEMALE") return "F";
  return "UNKNOWN";
}

export function matchGender(filter: GenderFilter, g: string | null | undefined) {
  return filter === "ALL" || normalizeGender(g) === filter;
}

export function matchPayment(filter: PaymentFilter, state: PaymentState) {
  if (filter === "ALL") return true;
  if (filter === "unpaid") return state !== "paid";
  return state === filter;
}

/** `kinds` = types des vols effectifs du pèlerin (vide = aucun vol). */
export function matchFlight(filter: FlightFilter, kinds: ("CHARTER" | "REGULAR")[]) {
  if (filter === "ALL") return true;
  if (filter === "NONE") return kinds.length === 0;
  return kinds.includes(filter);
}

export const GENDER_OPTIONS: { value: GenderFilter; label: string }[] = [
  { value: "ALL", label: "Hommes et femmes" },
  { value: "M", label: "Hommes" },
  { value: "F", label: "Femmes" },
  { value: "UNKNOWN", label: "Sexe non renseigné" },
];

export const PAYMENT_OPTIONS: { value: PaymentFilter; label: string }[] = [
  { value: "ALL", label: "Tous les paiements" },
  { value: "paid", label: "Soldé (tout payé)" },
  { value: "unpaid", label: "Impayé (reste à payer)" },
  { value: "partial", label: "— dont acompte versé" },
  { value: "none", label: "— dont rien versé" },
];

export const FLIGHT_OPTIONS: { value: FlightFilter; label: string }[] = [
  { value: "ALL", label: "Tous les vols" },
  { value: "CHARTER", label: "Vol charter" },
  { value: "REGULAR", label: "Vol régulier" },
  { value: "NONE", label: "Sans vol renseigné" },
];

/** Compteurs d'une liste : sexe et paiement. */
export function countBy<T>(
  items: T[],
  gender: (x: T) => string | null | undefined,
  payment: (x: T) => PaymentState
) {
  const c = { total: items.length, M: 0, F: 0, UNKNOWN: 0, paid: 0, unpaid: 0 };
  for (const x of items) {
    c[normalizeGender(gender(x))]++;
    if (payment(x) === "paid") c.paid++;
    else c.unpaid++;
  }
  return c;
}
