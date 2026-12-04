// ─── Catalogue des formules hajj-e ───────────────────────────────────────────
//
// SOURCE UNIQUE des prix et quotas vendus — la landing (platform/page.tsx) lit
// ses montants ICI ; src/messages/*/platform.json ne porte que les textes.
// Les quotas sont COPIÉS dans chaque abonnement au moment de la vente
// (Subscription.pilgrimQuota / smsIncluded) : modifier le catalogue n'affecte
// que les ventes futures, jamais une saison déjà vendue.
//
// Fichier sans dépendance serveur : importable côté client (formulaires).

/** Packs vendus aujourd'hui. */
export type PlanCode = "PACK_50" | "PACK_100" | "PACK_250" | "PACK_500" | "NETWORK";
/** Ancienne grille (oct. 2026) : encore lisible sur les abonnements déjà saisis, plus vendue. */
export type LegacyPlanCode = "STARTER" | "PRO" | "ENTERPRISE";

export type PlanDefinition = {
  code: PlanCode;
  /** Nom commercial (console, espace agence). */
  name: string;
  /** Prix public d'une saison (12 mois), en FCFA. NETWORK : prix « à partir de ». */
  seasonPrice: number;
  /** Pèlerins par saison — null = illimité. */
  pilgrimQuota: number | null;
  /** Crédit SMS inclus par saison — null = illimité. */
  smsIncluded: number | null;
  /** Nom de domaine propre de l'agence inclus. */
  customDomain: boolean;
  /** Prix sur devis (le superadmin saisit le montant et le crédit SMS). */
  onQuote: boolean;
};

// ─── Grille validée le 04/12/2026 ────────────────────────────────────────────
//
// Mise en service UNIQUE (à vie) + un pack de pèlerins PAR SAISON. Grille
// calée environ 30 % au-dessus d'un logiciel de gestion seul : hajj-e livre en
// plus le site public de l'agence et le portail pèlerin trilingue.
//
// SMS : inclus, jamais vendus. Crédit = SMS_PER_PILGRIM × quota du pack (usage
// raisonnable). Les SMS automatiques au pèlerin ne s'arrêtent jamais ; seuls
// les envois manuels/groupés sont bloqués à crédit épuisé.

/** Frais de mise en service, payés une seule fois par agence. */
export const ACTIVATION_FEE = 50_000;
/** Crédit SMS inclus par pèlerin du pack et par saison. */
export const SMS_PER_PILGRIM = 10;
/** Coût d'achat d'un SMS (LAfricaMobile) — indicateur interne de la console. */
export const SMS_UNIT_COST = 15;
/** Seuil d'alerte de consommation du crédit SMS. */
export const SMS_ALERT_RATIO = 0.8;

function pack(code: PlanCode, quota: number, price: number, customDomain = false): PlanDefinition {
  return {
    code,
    name: `Pack ${quota} pèlerins`,
    seasonPrice: price,
    pilgrimQuota: quota,
    smsIncluded: quota * SMS_PER_PILGRIM,
    customDomain,
    onQuote: false,
  };
}

export const PLANS: Record<PlanCode, PlanDefinition> = {
  PACK_50: pack("PACK_50", 50, 40_000),
  PACK_100: pack("PACK_100", 100, 65_000),
  PACK_250: pack("PACK_250", 250, 130_000, true),
  PACK_500: pack("PACK_500", 500, 195_000, true),
  NETWORK: {
    code: "NETWORK",
    name: "Réseau (sur devis)",
    seasonPrice: 250_000,
    pilgrimQuota: null,
    smsIncluded: 10_000,
    customDomain: true,
    onQuote: true,
  },
};

export const PLAN_CODES = Object.keys(PLANS) as PlanCode[];

/** Noms de l'ancienne grille (affichage des abonnements déjà saisis). */
const LEGACY_PLAN_NAMES: Record<LegacyPlanCode, string> = {
  STARTER: "Pack Découverte (ancienne grille)",
  PRO: "Pack Pro Marque (ancienne grille)",
  ENTERPRISE: "Pack Élite Réseau (ancienne grille)",
};

/** Pack actuel le plus proche d'un code de l'ancienne grille. */
export const LEGACY_PLAN_MAP: Record<LegacyPlanCode, PlanCode> = {
  STARTER: "PACK_50",
  PRO: "PACK_100",
  ENTERPRISE: "NETWORK",
};

export function isPlanCode(value: unknown): value is PlanCode {
  return typeof value === "string" && value in PLANS;
}

export function isLegacyPlanCode(value: unknown): value is LegacyPlanCode {
  return typeof value === "string" && value in LEGACY_PLAN_NAMES;
}

/** Code vendable correspondant (ancienne grille → pack actuel). */
export function normalizePlan(code: string): PlanCode {
  if (isPlanCode(code)) return code;
  if (isLegacyPlanCode(code)) return LEGACY_PLAN_MAP[code];
  return "PACK_50";
}

export function planName(code: string): string {
  if (isPlanCode(code)) return PLANS[code].name;
  if (isLegacyPlanCode(code)) return LEGACY_PLAN_NAMES[code];
  return code;
}

/** Prix par pèlerin d'un pack (argument commercial). */
export function pricePerPilgrim(plan: PlanDefinition): number | null {
  return plan.pilgrimQuota ? Math.round(plan.seasonPrice / plan.pilgrimQuota) : null;
}

/**
 * Changement de pack en cours de saison : l'agence paie la différence entre le
 * nouveau pack et ce qui est déjà facturé (jamais de remboursement automatique).
 */
export function upgradeDifference(currentPrice: number, target: PlanCode): number {
  return Math.max(0, PLANS[target].seasonPrice - currentPrice);
}

// ─── Règles d'échéance ───────────────────────────────────────────────────────

/** Jours d'accès complet après la fin de l'abonnement avant la lecture seule. */
export const GRACE_DAYS = 15;
/** Fenêtre de rappel de renouvellement avant l'échéance. */
export const RENEWAL_REMINDER_DAYS = 30;
/** Durée d'essai proposée par défaut à la création d'une agence. */
export const DEFAULT_TRIAL_DAYS = 30;
/** Durée d'un abonnement : 12 mois à partir de la souscription. */
export const DEFAULT_PERIOD_MONTHS = 12;

export const SUBSCRIPTION_KIND_LABELS: Record<string, string> = {
  TRIAL: "Essai gratuit",
  PAID: "Abonnement payé",
  COMPLIMENTARY: "Abonnement offert",
  LEGACY: "Reprise de l'existant",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  MOBILE_MONEY: "Mobile money (Airtel, Moov, Zamani…)",
  BANK_TRANSFER: "Virement bancaire",
  CASH: "Espèces",
  CHECK: "Chèque",
  OTHER: "Autre",
};

/**
 * Même jour, N mois plus tard (borne EXCLUSIVE de la période) : un abonnement
 * du 15/10/2026 sur 12 mois couvre jusqu'au 14/10/2027 inclus. Un 31 sans
 * équivalent retombe sur le dernier jour du mois (31/01 + 1 mois → 28/02).
 */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

/** Bornes d'une année civile — utilisé par la reprise des saisons passées. */
export function seasonBounds(year: number): { start: Date; end: Date } {
  return { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) };
}

export function formatFcfa(amount: number): string {
  return new Intl.NumberFormat("fr-FR").format(amount) + " FCFA";
}
