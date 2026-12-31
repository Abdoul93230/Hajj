import { NextResponse } from "next/server";
import type { SessionPayload } from "@/lib/session";
import { hasPermission } from "@/lib/permissions";
import { normalizeE164 } from "@/lib/phone";
import {
  PARTNER_KINDS,
  PARTNER_TX_TYPES,
  parseRule,
  type PartnerKind,
  type PartnerRules,
  type PartnerTxType,
} from "@/lib/partners";

const METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHECK", "OTHER"] as const;
type Method = (typeof METHODS)[number];

/** 403 si la session n'a pas la permission (agents sans droit « apporteurs »). */
export function denyUnless(session: SessionPayload, write: boolean): NextResponse | null {
  const ok = hasPermission(session, write ? "partners:write" : "partners:read");
  return ok ? null : NextResponse.json({ error: "Accès aux apporteurs non autorisé" }, { status: 403 });
}

function str(v: unknown, max = 200): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  return t || null;
}

export type PartnerInput = {
  name?: string;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  kind?: PartnerKind;
  notes?: string | null;
  active?: boolean;
  rules?: PartnerRules | null;
};

/**
 * Champs d'un apporteur. `partial` = PATCH (seuls les champs présents).
 * rules : { HAJJ: {type,value} | null, UMRAH: … } — null = barème de l'agence.
 */
export function parsePartnerInput(
  body: Record<string, unknown>,
  partial: boolean,
): { data: PartnerInput; error?: never } | { data?: never; error: string } {
  const data: PartnerInput = {};
  if (!partial || "name" in body) {
    const name = str(body.name, 120);
    if (!name) return { error: "Le nom de l'apporteur est requis" };
    data.name = name;
  }
  if ("phone" in body) {
    const raw = str(body.phone, 40);
    data.phone = raw ? (normalizeE164(raw) ?? raw) : null;
  }
  if ("email" in body) {
    const email = str(body.email, 160);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Adresse e-mail invalide" };
    data.email = email?.toLowerCase() ?? null;
  }
  if ("city" in body) data.city = str(body.city, 80);
  if ("notes" in body) data.notes = str(body.notes, 2000);
  if ("kind" in body) {
    if (!PARTNER_KINDS.includes(body.kind as PartnerKind)) return { error: "Type d'apporteur invalide" };
    data.kind = body.kind as PartnerKind;
  }
  if ("active" in body) data.active = body.active === true;
  if ("rules" in body) {
    if (body.rules == null) data.rules = null;
    else if (typeof body.rules === "object") {
      const r = body.rules as Record<string, unknown>;
      const out: PartnerRules = {};
      for (const kind of ["HAJJ", "UMRAH"] as const) {
        if (r[kind] == null) continue;
        const rule = parseRule(r[kind]);
        if (!rule) return { error: "Barème invalide (montant positif, pourcentage ≤ 100)" };
        out[kind] = rule;
      }
      data.rules = out.HAJJ || out.UMRAH ? out : null;
    } else return { error: "Barème invalide" };
  }
  return { data };
}

export type TransactionInput = {
  type: PartnerTxType;
  amount: number;
  method: Method;
  reference: string | null;
  receiptUrl: string | null;
  notes: string | null;
  occurredAt: Date;
};

export function parseTransactionInput(
  body: Record<string, unknown>,
): { data: TransactionInput; error?: never } | { data?: never; error: string } {
  if (!PARTNER_TX_TYPES.includes(body.type as PartnerTxType)) return { error: "Type d'opération invalide" };
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Montant invalide" };
  const method = METHODS.includes(body.method as Method) ? (body.method as Method) : "CASH";
  let occurredAt = new Date();
  if (typeof body.occurredAt === "string" && body.occurredAt) {
    const d = new Date(body.occurredAt);
    if (Number.isNaN(d.getTime())) return { error: "Date invalide" };
    // Date seule (AAAA-MM-JJ) : midi pour ne pas basculer de jour selon le fuseau
    if (/^\d{4}-\d{2}-\d{2}$/.test(body.occurredAt)) d.setUTCHours(12, 0, 0, 0);
    occurredAt = d;
  }
  return {
    data: {
      type: body.type as PartnerTxType,
      amount: Math.round(amount),
      method,
      reference: str(body.reference, 80),
      receiptUrl: str(body.receiptUrl, 500),
      notes: str(body.notes, 1000),
      occurredAt,
    },
  };
}
