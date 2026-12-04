import type { PaymentMethod } from "@prisma/client";
import {
  ACTIVATION_FEE,
  DEFAULT_PERIOD_MONTHS,
  DEFAULT_TRIAL_DAYS,
  PLANS,
  addMonths,
  isPlanCode,
  type PlanCode,
} from "@/lib/plans";

// ─── Validation des saisies d'abonnement (console superadmin) ────────────────

const SELLABLE_KINDS = ["TRIAL", "PAID", "COMPLIMENTARY"] as const;
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHECK", "OTHER"];
const DAY_MS = 24 * 60 * 60 * 1000;

type Input = Record<string, unknown>;

export function parseSubscriptionInput(body: Input):
  | { data: {
      seasonYear: number;
      plan: PlanCode;
      kind: (typeof SELLABLE_KINDS)[number];
      startsAt: Date;
      endsAt: Date;
      pilgrimQuota: number | null;
      extraPilgrims: number;
      smsIncluded: number | null;
      extraSms: number;
      price: number;
      amountPaid: number;
      paidAt: Date | null;
      paymentMethod: PaymentMethod | null;
      paymentRef: string | null;
      notes: string | null;
    } }
  | { error: string } {
  if (!isPlanCode(body.plan)) return { error: "Formule invalide." };
  const plan = PLANS[body.plan];

  const kind = (body.kind ?? "PAID") as (typeof SELLABLE_KINDS)[number];
  if (!SELLABLE_KINDS.includes(kind)) return { error: "Type d'abonnement invalide." };

  // Démarrage : la date donnée (renouvellement anticipé = fin de l'abonnement
  // précédent) ou aujourd'hui. Durée : essai en jours, sinon 12 mois pleins —
  // une agence qui s'abonne en octobre est couverte jusqu'en octobre suivant.
  const startsAt = parseDate(body.startsAt) ?? new Date();
  let endsAt: Date;
  if (kind === "TRIAL") {
    const days = Number(body.trialDays ?? DEFAULT_TRIAL_DAYS);
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      return { error: "La durée d'essai doit être comprise entre 1 et 90 jours." };
    }
    endsAt = new Date(startsAt.getTime() + days * DAY_MS);
  } else {
    endsAt = parseDate(body.endsAt) ?? addMonths(startsAt, DEFAULT_PERIOD_MONTHS);
  }
  if (endsAt.getTime() <= startsAt.getTime()) {
    return { error: "La date de fin doit être postérieure à la date de début." };
  }
  const maxEnd = addMonths(startsAt, 36);
  if (endsAt.getTime() > maxEnd.getTime()) {
    return { error: "Un abonnement ne peut pas dépasser 36 mois." };
  }

  const extraPilgrims = Number(body.extraPilgrims ?? 0);
  if (!Number.isInteger(extraPilgrims) || extraPilgrims < 0) {
    return { error: "L'extension de quota doit être un nombre entier positif." };
  }

  const sms = parseSmsInput(body, plan.smsIncluded);
  if ("error" in sms) return sms;

  const defaultPrice = kind === "PAID" ? plan.seasonPrice : 0;
  const price = body.price === undefined || body.price === "" ? defaultPrice : Number(body.price);
  if (!Number.isFinite(price) || price < 0) return { error: "Montant invalide." };

  const payment = parsePayment(body);
  if ("error" in payment) return payment;

  return {
    data: {
      // Année de démarrage : simple repère d'affichage et de tri
      seasonYear: startsAt.getFullYear(),
      plan: plan.code,
      kind,
      startsAt,
      endsAt,
      pilgrimQuota: plan.pilgrimQuota,
      extraPilgrims,
      ...sms,
      price,
      // « Encaissé » = la totalité du montant saisi
      amountPaid: payment.paidAt ? price : 0,
      ...payment,
      notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
    },
  };
}

/**
 * Crédit SMS saisi : `smsIncluded` remplace le crédit du catalogue (pack sur
 * devis), `extraSms` = crédit offert en plus. Valeurs absentes = défauts.
 */
export function parseSmsInput(
  body: Input,
  catalogueSms: number | null
): { smsIncluded: number | null; extraSms: number } | { error: string } {
  let smsIncluded = catalogueSms;
  if (body.smsIncluded !== undefined && body.smsIncluded !== "" && body.smsIncluded !== null) {
    const value = Number(body.smsIncluded);
    if (!Number.isInteger(value) || value < 0) return { error: "Crédit SMS invalide." };
    smsIncluded = value;
  }
  const extraSms = Number(body.extraSms ?? 0);
  if (!Number.isInteger(extraSms) || extraSms < 0) {
    return { error: "Le crédit SMS offert doit être un nombre entier positif." };
  }
  return { smsIncluded, extraSms };
}

export function parsePayment(body: Input):
  | { paidAt: Date | null; paymentMethod: PaymentMethod | null; paymentRef: string | null }
  | { error: string } {
  if (body.paid !== true) return { paidAt: null, paymentMethod: null, paymentRef: null };
  const method = body.paymentMethod;
  if (typeof method !== "string" || !PAYMENT_METHODS.includes(method)) {
    return { error: "Précisez le mode d'encaissement." };
  }
  return {
    paidAt: parseDate(body.paidAt) ?? new Date(),
    paymentMethod: method as PaymentMethod,
    paymentRef: typeof body.paymentRef === "string" && body.paymentRef.trim() ? body.paymentRef.trim() : null,
  };
}

export function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ─── Mise en service (frais uniques par agence) ──────────────────────────────

export type ActivationStatus = "PAID" | "WAIVED" | "DUE";

/**
 * Saisie de la mise en service : { status: "PAID", amount?, paymentMethod,
 * paymentRef?, paidAt? } · { status: "WAIVED", note? } · { status: "DUE" }.
 * Retourne les champs Tenant à écrire.
 */
export function parseActivationInput(body: Input):
  | {
      data: {
        activationPrice: number | null;
        activationPaidAt: Date | null;
        activationPaymentMethod: PaymentMethod | null;
        activationPaymentRef: string | null;
        activationWaived: boolean;
        activationNote: string | null;
      };
    }
  | { error: string } {
  const status = body.status as ActivationStatus;
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim() : null;

  if (status === "WAIVED") {
    return {
      data: {
        activationPrice: 0,
        activationPaidAt: null,
        activationPaymentMethod: null,
        activationPaymentRef: null,
        activationWaived: true,
        activationNote: note,
      },
    };
  }
  if (status === "DUE") {
    const amount = body.amount === undefined || body.amount === "" ? null : Number(body.amount);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) return { error: "Montant invalide." };
    return {
      data: {
        activationPrice: amount,
        activationPaidAt: null,
        activationPaymentMethod: null,
        activationPaymentRef: null,
        activationWaived: false,
        activationNote: note,
      },
    };
  }
  if (status !== "PAID") return { error: "Statut de mise en service invalide." };

  const amount = body.amount === undefined || body.amount === "" ? ACTIVATION_FEE : Number(body.amount);
  if (!Number.isFinite(amount) || amount < 0) return { error: "Montant invalide." };
  const payment = parsePayment({ ...body, paid: true });
  if ("error" in payment) return payment;
  return {
    data: {
      activationPrice: amount,
      activationPaidAt: payment.paidAt,
      activationPaymentMethod: payment.paymentMethod,
      activationPaymentRef: payment.paymentRef,
      activationWaived: false,
      activationNote: note,
    },
  };
}
