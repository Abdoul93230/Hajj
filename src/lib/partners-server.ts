import "server-only";
import { prisma } from "@/lib/prisma";
import { tenantPublicUrl } from "@/lib/tenant-slug";
import {
  commissionAmount,
  commissionStatus,
  emptyTotals,
  finalizeTotals,
  netPaid,
  parsePartnerRules,
  parsePartnerSettings,
  resolveRule,
  type CommissionStatus,
  type LedgerTotals,
  type OfferKind,
  type PartnerSettings,
  type PartnerTxType,
} from "@/lib/partners";

export async function getPartnerSettings(tenantId: string): Promise<PartnerSettings> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { partnerSettings: true },
  });
  return parsePartnerSettings(tenant?.partnerSettings);
}

/**
 * Règle à figer sur une réservation rattachée à `partnerId`.
 * null = apporteur introuvable dans cette agence.
 */
export async function commissionSnapshotFor(
  tenantId: string,
  partnerId: string,
  offerType: OfferKind,
): Promise<{ commissionType: string; commissionValue: number } | null> {
  const [partner, settings] = await Promise.all([
    prisma.partner.findFirst({ where: { id: partnerId, tenantId }, select: { rules: true } }),
    getPartnerSettings(tenantId),
  ]);
  if (!partner) return null;
  const rule = resolveRule(offerType, parsePartnerRules(partner.rules), settings);
  return { commissionType: rule.type, commissionValue: rule.value };
}

/** Code court unique dans l'agence : 3 lettres du nom + 2 chiffres (ALI-23). */
export async function generatePartnerCode(tenantId: string, name: string): Promise<string> {
  const letters =
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z]/g, "")
      .toUpperCase()
      .slice(0, 3) || "APP";
  for (let attempt = 0; attempt < 20; attempt++) {
    const digits = attempt < 15 ? 2 : 4;
    const n = Math.floor(Math.random() * 10 ** digits)
      .toString()
      .padStart(digits, "0");
    const code = `${letters.padEnd(3, "X")}-${n}`;
    const exists = await prisma.partner.findFirst({ where: { tenantId, code }, select: { id: true } });
    if (!exists) return code;
  }
  return `${letters}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

// ─── Grand livre ─────────────────────────────────────────────────────────────

export type LedgerLine = {
  reservationId: string;
  partnerId: string;
  pilgrimId: string | null;
  pilgrimName: string;
  pilgrimPhone: string | null;
  offerTitle: string;
  offerType: OfferKind;
  season: number;
  total: number;
  paid: number;
  commission: number;
  ruleType: string | null;
  ruleValue: number | null;
  manual: boolean;
  status: CommissionStatus;
  createdAt: string;
};

export type LedgerCollection = {
  id: string;
  partnerId: string;
  pilgrimId: string | null;
  pilgrimName: string;
  amount: number;
  type: string;
  status: string;
  reference: string | null;
  paidAt: string;
};

export type LedgerTransaction = {
  id: string;
  partnerId: string;
  type: PartnerTxType;
  amount: number;
  method: string;
  reference: string | null;
  receiptUrl: string | null;
  notes: string | null;
  occurredAt: string;
  createdAt: string;
};

export type PartnerLedger = {
  totals: LedgerTotals;
  lines: LedgerLine[];
  collections: LedgerCollection[];
  transactions: LedgerTransaction[];
};

/**
 * Recalcule les soldes de tous les apporteurs de l'agence (ou d'un seul).
 * Toujours sur TOUTES les saisons : une dette ne disparaît pas au 1er janvier.
 */
export async function loadPartnerLedgers(
  tenantId: string,
  opts: { partnerId?: string } = {},
): Promise<{ settings: PartnerSettings; ledgers: Map<string, PartnerLedger> }> {
  const partnerFilter = opts.partnerId ?? { not: null };

  const [settings, reservations, collections, transactions] = await Promise.all([
    getPartnerSettings(tenantId),
    prisma.reservation.findMany({
      where: { tenantId, partnerId: partnerFilter },
      select: {
        id: true,
        partnerId: true,
        totalAmount: true,
        status: true,
        createdAt: true,
        commissionType: true,
        commissionValue: true,
        commissionManual: true,
        offer: { select: { titleFr: true, type: true, priceAdult: true, seasonYear: true } },
        user: { select: { id: true, name: true, phone: true, pilgrimStatus: true } },
        payments: { select: { amount: true, type: true, status: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.payment.findMany({
      where: { tenantId, collectedByPartnerId: partnerFilter },
      select: {
        id: true,
        collectedByPartnerId: true,
        amount: true,
        type: true,
        status: true,
        reference: true,
        paidAt: true,
        pilgrim: { select: { id: true, name: true } },
      },
      orderBy: { paidAt: "desc" },
    }),
    prisma.partnerTransaction.findMany({
      where: { tenantId, ...(opts.partnerId ? { partnerId: opts.partnerId } : {}) },
      orderBy: { occurredAt: "desc" },
    }),
  ]);

  const ledgers = new Map<string, PartnerLedger>();
  const ledgerOf = (id: string) => {
    let l = ledgers.get(id);
    if (!l) {
      l = { totals: emptyTotals(), lines: [], collections: [], transactions: [] };
      ledgers.set(id, l);
    }
    return l;
  };

  for (const r of reservations) {
    if (!r.partnerId) continue;
    const l = ledgerOf(r.partnerId);
    const total = r.totalAmount ?? r.offer.priceAdult ?? 0;
    const paid = netPaid(r.payments);
    const cancelled = r.status === "CANCELLED" || r.user?.pilgrimStatus === "CANCELLED";
    const status = commissionStatus({ cancelled, paid, total, trigger: settings.trigger });
    const commission = commissionAmount(r, total);

    if (status === "CANCELLED") l.totals.cancelled++;
    else l.totals.pilgrims++;
    if (status === "EARNED") l.totals.earned += commission;
    if (status === "PENDING") l.totals.pending += commission;

    l.lines.push({
      reservationId: r.id,
      partnerId: r.partnerId,
      pilgrimId: r.user?.id ?? null,
      pilgrimName: r.user?.name ?? "Pèlerin supprimé",
      pilgrimPhone: r.user?.phone ?? null,
      offerTitle: r.offer.titleFr,
      offerType: r.offer.type,
      season: r.offer.seasonYear ?? r.createdAt.getFullYear(),
      total,
      paid,
      commission,
      ruleType: r.commissionType,
      ruleValue: r.commissionValue,
      manual: r.commissionManual != null,
      status,
      createdAt: r.createdAt.toISOString(),
    });
  }

  for (const p of collections) {
    if (!p.collectedByPartnerId) continue;
    const l = ledgerOf(p.collectedByPartnerId);
    if (p.status === "COMPLETED") {
      l.totals.collected += p.type === "REFUND" ? -p.amount : p.amount;
    }
    l.collections.push({
      id: p.id,
      partnerId: p.collectedByPartnerId,
      pilgrimId: p.pilgrim?.id ?? null,
      pilgrimName: p.pilgrim?.name ?? "—",
      amount: p.amount,
      type: p.type,
      status: p.status,
      reference: p.reference,
      paidAt: p.paidAt.toISOString(),
    });
  }

  for (const t of transactions) {
    const l = ledgerOf(t.partnerId);
    if (t.type === "PAYOUT" || t.type === "OFFSET") l.totals.paidOut += t.amount;
    if (t.type === "REMITTANCE" || t.type === "OFFSET") l.totals.remitted += t.amount;
    l.transactions.push({
      id: t.id,
      partnerId: t.partnerId,
      type: t.type,
      amount: t.amount,
      method: t.method,
      reference: t.reference,
      receiptUrl: t.receiptUrl,
      notes: t.notes,
      occurredAt: t.occurredAt.toISOString(),
      createdAt: t.createdAt.toISOString(),
    });
  }

  for (const l of ledgers.values()) finalizeTotals(l.totals);
  return { settings, ledgers };
}

export function emptyLedger(): PartnerLedger {
  return { totals: finalizeTotals(emptyTotals()), lines: [], collections: [], transactions: [] };
}

// ─── Lien de parrainage (?ref=CODE) et espace apporteur ─────────────────────

/** Cookie posé par le middleware quand un visiteur arrive avec ?ref=CODE. */
export const REF_COOKIE = "zam_ref";

/**
 * Adresses publiques d'un apporteur sur le site de l'agence :
 *   signup = inscription pèlerin avec son code (rattachement automatique)
 *   portal = son espace de connexion
 */
export function partnerLinks(
  tenant: { slug: string; customDomain?: string | null },
  code: string,
): { signup: string | null; portal: string | null } {
  let base = tenant.customDomain ? `https://${tenant.customDomain}` : tenantPublicUrl(tenant.slug);
  if (!base) return { signup: null, portal: null };
  base = base.replace(/\/+$/, "");
  if (!/\/(fr|en|ar)$/.test(base)) base += "/fr";
  return {
    signup: `${base}/compte?ref=${encodeURIComponent(code)}`,
    portal: `${base}/apporteur`,
  };
}

/** Apporteur ACTIF de l'agence correspondant à un code saisi / reçu en lien. */
export async function findActivePartnerByCode(tenantId: string, rawCode: string | null | undefined) {
  const code = (rawCode ?? "").trim().toUpperCase().slice(0, 20);
  if (!code) return null;
  return prisma.partner.findFirst({
    where: { tenantId, code, active: true },
    select: { id: true, name: true, code: true },
  });
}

/**
 * Rattachement automatique d'une NOUVELLE réservation à l'apporteur qui a
 * recommandé le pèlerin (User.referredByPartnerId). null = rien à rattacher.
 */
export async function referralAttachment(
  tenantId: string,
  userId: string,
  offerType: OfferKind,
): Promise<{ partnerId: string; commissionType: string; commissionValue: number } | null> {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: { referredByPartnerId: true },
  });
  if (!user?.referredByPartnerId) return null;
  const partner = await prisma.partner.findFirst({
    where: { id: user.referredByPartnerId, tenantId, active: true },
    select: { id: true },
  });
  if (!partner) return null;
  const snap = await commissionSnapshotFor(tenantId, partner.id, offerType);
  return snap ? { partnerId: partner.id, ...snap } : null;
}
