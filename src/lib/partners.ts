/**
 * Apporteurs d'affaires — règles de commission et calculs (sans accès base :
 * importable côté client). Les requêtes vivent dans `partners-server.ts`.
 *
 * Principe : RIEN n'est stocké en total. La commission naît sur la réservation
 * (règle figée au rattachement), son statut se déduit des versements du
 * pèlerin, et les soldes de l'apporteur se recalculent à chaque lecture.
 *
 *   commissions acquises  = Σ commissions des réservations « acquises »
 *   reste à lui payer     = acquises − (PAYOUT + OFFSET)
 *   argent qu'il détient  = versements encaissés par lui − (REMITTANCE + OFFSET)
 *   position nette        = reste à lui payer − argent qu'il détient
 *                           (> 0 : l'agence lui doit ; < 0 : il doit à l'agence)
 */

export type CommissionType = "FIXED" | "PERCENT";
export type CommissionRule = { type: CommissionType; value: number };

/** Moment où la commission devient due à l'apporteur. */
export type CommissionTrigger = "RESERVATION" | "FIRST_PAYMENT" | "FULL_PAYMENT";

export type OfferKind = "HAJJ" | "UMRAH";

/** Barème : une règle par type de voyage. */
export type CommissionRules = Record<OfferKind, CommissionRule>;
/** Barème propre à un apporteur : chaque type peut reprendre celui de l'agence. */
export type PartnerRules = Partial<Record<OfferKind, CommissionRule | null>>;

export type PartnerSettings = {
  trigger: CommissionTrigger;
  rules: CommissionRules;
};

export const DEFAULT_PARTNER_SETTINGS: PartnerSettings = {
  trigger: "FULL_PAYMENT",
  rules: {
    HAJJ: { type: "FIXED", value: 0 },
    UMRAH: { type: "FIXED", value: 0 },
  },
};

export const COMMISSION_TRIGGER_LABELS: Record<CommissionTrigger, { label: string; hint: string }> = {
  FULL_PAYMENT: {
    label: "Au solde du pèlerin",
    hint: "Recommandé : on ne doit rien tant que le pèlerin n'a pas tout payé.",
  },
  FIRST_PAYMENT: {
    label: "Au premier versement",
    hint: "Dès que le pèlerin a versé un acompte.",
  },
  RESERVATION: {
    label: "À l'inscription",
    hint: "Dès que le pèlerin est inscrit sur un voyage.",
  },
};

export const OFFER_KIND_LABELS: Record<OfferKind, string> = { HAJJ: "Hajj", UMRAH: "Oumra" };

export const PARTNER_KINDS = ["INDIVIDUAL", "RELIGIOUS", "ASSOCIATION", "SUB_AGENCY", "OTHER"] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];

export const PARTNER_KIND_LABELS: Record<PartnerKind, string> = {
  INDIVIDUAL: "Particulier",
  RELIGIOUS: "Imam / mosquée",
  ASSOCIATION: "Association",
  SUB_AGENCY: "Sous-agence",
  OTHER: "Autre",
};

export const PARTNER_TX_TYPES = ["PAYOUT", "REMITTANCE", "OFFSET"] as const;
export type PartnerTxType = (typeof PARTNER_TX_TYPES)[number];

export const PARTNER_TX_LABELS: Record<PartnerTxType, { label: string; hint: string; sign: "out" | "in" | "both" }> = {
  PAYOUT: {
    label: "Paiement à l'apporteur",
    hint: "L'agence lui verse sa commission (ou une avance).",
    sign: "out",
  },
  REMITTANCE: {
    label: "Remise d'argent à l'agence",
    hint: "Il remet l'argent qu'il a encaissé auprès des pèlerins.",
    sign: "in",
  },
  OFFSET: {
    label: "Compensation",
    hint: "Il garde sa commission sur l'argent encaissé : vaut paiement et remise à la fois.",
    sign: "both",
  },
};

export type CommissionStatus = "PENDING" | "EARNED" | "CANCELLED";

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, { label: string; cls: string }> = {
  PENDING: { label: "En attente", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  EARNED: { label: "Acquise", cls: "bg-green-50 text-green-700 border-green-200" },
  CANCELLED: { label: "Annulée", cls: "bg-gray-100 text-gray-500 border-gray-200" },
};

// ─── Lecture / validation des réglages ───────────────────────────────────────

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Règle valide ou null (montant ≥ 0, pourcentage ≤ 100). */
export function parseRule(raw: unknown): CommissionRule | null {
  if (!isRecord(raw)) return null;
  const type = raw.type === "PERCENT" ? "PERCENT" : raw.type === "FIXED" ? "FIXED" : null;
  const value = typeof raw.value === "number" ? raw.value : Number(raw.value);
  if (!type || !Number.isFinite(value) || value < 0) return null;
  if (type === "PERCENT" && value > 100) return null;
  return { type, value: type === "FIXED" ? Math.round(value) : Math.round(value * 100) / 100 };
}

export function parsePartnerSettings(raw: unknown): PartnerSettings {
  const src = isRecord(raw) ? raw : {};
  const trigger: CommissionTrigger =
    src.trigger === "RESERVATION" || src.trigger === "FIRST_PAYMENT" || src.trigger === "FULL_PAYMENT"
      ? src.trigger
      : DEFAULT_PARTNER_SETTINGS.trigger;
  const rules = isRecord(src.rules) ? src.rules : {};
  return {
    trigger,
    rules: {
      HAJJ: parseRule(rules.HAJJ) ?? DEFAULT_PARTNER_SETTINGS.rules.HAJJ,
      UMRAH: parseRule(rules.UMRAH) ?? DEFAULT_PARTNER_SETTINGS.rules.UMRAH,
    },
  };
}

export function parsePartnerRules(raw: unknown): PartnerRules | null {
  if (!isRecord(raw)) return null;
  const out: PartnerRules = {};
  const hajj = parseRule(raw.HAJJ);
  const umrah = parseRule(raw.UMRAH);
  if (hajj) out.HAJJ = hajj;
  if (umrah) out.UMRAH = umrah;
  return out.HAJJ || out.UMRAH ? out : null;
}

/** Règle applicable : celle de l'apporteur si définie, sinon celle de l'agence. */
export function resolveRule(
  kind: OfferKind,
  partnerRules: PartnerRules | null,
  settings: PartnerSettings,
): CommissionRule {
  return partnerRules?.[kind] ?? settings.rules[kind];
}

export function describeRule(rule: CommissionRule | null | undefined): string {
  if (!rule) return "—";
  return rule.type === "PERCENT"
    ? `${rule.value.toLocaleString("fr-FR")} % du forfait`
    : `${formatAmount(rule.value)} par pèlerin`;
}

// ─── Calculs ─────────────────────────────────────────────────────────────────

export function formatAmount(n: number): string {
  return new Intl.NumberFormat("fr-FR").format(Math.round(n)) + " FCFA";
}

type PaymentLike = { amount: number; type: string; status: string };

/** Net versé par le pèlerin (versements confirmés − remboursements). */
export function netPaid(payments: PaymentLike[]): number {
  return payments.reduce((s, p) => {
    if (p.status !== "COMPLETED") return s;
    return p.type === "REFUND" ? s - p.amount : s + p.amount;
  }, 0);
}

export type CommissionSnapshot = {
  commissionType: string | null;
  commissionValue: number | null;
  commissionManual: number | null;
};

/** Montant de la commission d'une réservation (manuel > règle figée). */
export function commissionAmount(snap: CommissionSnapshot, packageTotal: number): number {
  if (snap.commissionManual != null) return Math.max(0, snap.commissionManual);
  if (snap.commissionValue == null) return 0;
  if (snap.commissionType === "PERCENT") {
    return Math.round((Math.max(0, packageTotal) * snap.commissionValue) / 100);
  }
  return Math.max(0, snap.commissionValue);
}

export function commissionStatus(input: {
  cancelled: boolean;
  paid: number;
  total: number;
  trigger: CommissionTrigger;
}): CommissionStatus {
  if (input.cancelled) return "CANCELLED";
  if (input.trigger === "RESERVATION") return "EARNED";
  if (input.trigger === "FIRST_PAYMENT") return input.paid > 0 ? "EARNED" : "PENDING";
  return input.paid >= input.total ? "EARNED" : "PENDING";
}

export type LedgerTotals = {
  /** Pèlerins rattachés (hors annulés). */
  pilgrims: number;
  cancelled: number;
  /** Commissions acquises (dues). */
  earned: number;
  /** Commissions en attente (pèlerin pas encore assez payé). */
  pending: number;
  /** Déjà payé à l'apporteur (PAYOUT + OFFSET). */
  paidOut: number;
  /** Reste à lui payer (négatif = avance ou trop-perçu). */
  toPay: number;
  /** Versements de pèlerins encaissés par lui. */
  collected: number;
  /** Remis à l'agence (REMITTANCE + OFFSET). */
  remitted: number;
  /** Argent des pèlerins encore entre ses mains. */
  cashHeld: number;
  /** > 0 : l'agence lui doit ; < 0 : il doit à l'agence. */
  net: number;
};

export function emptyTotals(): LedgerTotals {
  return {
    pilgrims: 0, cancelled: 0, earned: 0, pending: 0, paidOut: 0, toPay: 0,
    collected: 0, remitted: 0, cashHeld: 0, net: 0,
  };
}

export function finalizeTotals(t: LedgerTotals): LedgerTotals {
  t.toPay = t.earned - t.paidOut;
  t.cashHeld = t.collected - t.remitted;
  t.net = t.toPay - t.cashHeld;
  return t;
}
