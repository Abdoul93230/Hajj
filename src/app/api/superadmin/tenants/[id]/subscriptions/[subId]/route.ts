import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isSuperAdmin } from "@/lib/permissions";
import { logAction } from "@/lib/audit";
import { DEFAULT_PERIOD_MONTHS, PLANS, addMonths, isPlanCode } from "@/lib/plans";
import { parseDate, parsePayment } from "@/lib/subscription-input";
import {
  findOverlap,
  formatPeriod,
  paidAmount,
  serializeSubscription,
  syncTenantPlan,
} from "@/lib/subscription";

// PATCH — faire vivre un abonnement :
//   · { plan }                    changement de pack (quotas et crédit SMS recopiés ;
//                                  le prix est saisi par la console = prix du
//                                  nouveau pack, le reste dû apparaît aussitôt)
//   · { extraPilgrims }           extension du quota (valeur totale accordée)
//   · { smsIncluded, extraSms }   crédit SMS (pack sur devis) / crédit offert en plus
//   · { startsAt, endsAt }        prolongation, report d'échéance
//   · { kind: "PAID" }            conversion d'un essai : 12 mois à partir
//                                  d'aujourd'hui (les jours d'essai sont offerts)
//   · { paid: true, … }           encaissement du reste dû (mode, référence, date)
//   · { paid: false }             annulation de l'encaissement saisi par erreur
//   · { price, notes }
//   · { status: "CANCELLED", cancelReason } / { status: "ACTIVE" } (réactivation)
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; subId: string }> }
) {
  const session = await getSession();
  if (!session || !isSuperAdmin(session)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
  }
  const { id, subId } = await params;

  const existing = await prisma.subscription.findFirst({ where: { id: subId, tenantId: id } });
  if (!existing) return NextResponse.json({ error: "Abonnement introuvable" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // Montant déjà encaissé figé AVANT tout changement de prix (les abonnements
  // antérieurs à `amountPaid` n'ont que `paidAt` = réglés en totalité).
  const data: Prisma.SubscriptionUpdateInput = { amountPaid: paidAmount(existing) };

  if (body.plan !== undefined) {
    if (!isPlanCode(body.plan)) return NextResponse.json({ error: "Formule invalide." }, { status: 400 });
    const plan = PLANS[body.plan];
    data.plan = plan.code;
    data.pilgrimQuota = plan.pilgrimQuota;
    data.smsIncluded = plan.smsIncluded;
  }

  if (body.smsIncluded !== undefined && body.smsIncluded !== "" && body.smsIncluded !== null) {
    const sms = Number(body.smsIncluded);
    if (!Number.isInteger(sms) || sms < 0) {
      return NextResponse.json({ error: "Crédit SMS invalide." }, { status: 400 });
    }
    data.smsIncluded = sms;
  }

  if (body.extraSms !== undefined) {
    const extraSms = Number(body.extraSms);
    if (!Number.isInteger(extraSms) || extraSms < 0) {
      return NextResponse.json({ error: "Crédit SMS offert invalide." }, { status: 400 });
    }
    data.extraSms = extraSms;
  }

  if (body.extraPilgrims !== undefined) {
    const extra = Number(body.extraPilgrims);
    if (!Number.isInteger(extra) || extra < 0) {
      return NextResponse.json({ error: "Extension de quota invalide." }, { status: 400 });
    }
    data.extraPilgrims = extra;
  }

  if (body.kind !== undefined) {
    if (!["TRIAL", "PAID", "COMPLIMENTARY"].includes(String(body.kind))) {
      return NextResponse.json({ error: "Type d'abonnement invalide." }, { status: 400 });
    }
    data.kind = body.kind as "TRIAL" | "PAID" | "COMPLIMENTARY";
  }

  const convertingTrial = existing.kind === "TRIAL" && body.kind !== undefined && body.kind !== "TRIAL";
  const startsAt = body.startsAt !== undefined ? parseDate(body.startsAt) : existing.startsAt;
  const endsAt =
    body.endsAt !== undefined
      ? parseDate(body.endsAt)
      : convertingTrial
        ? addMonths(new Date(), DEFAULT_PERIOD_MONTHS)
        : existing.endsAt;
  if (!startsAt || !endsAt || endsAt.getTime() <= startsAt.getTime()) {
    return NextResponse.json({ error: "Période invalide." }, { status: 400 });
  }
  if (endsAt.getTime() > addMonths(startsAt, 36).getTime()) {
    return NextResponse.json({ error: "Un abonnement ne peut pas dépasser 36 mois." }, { status: 400 });
  }
  if (startsAt.getTime() !== existing.startsAt.getTime()) {
    data.startsAt = startsAt;
    data.seasonYear = startsAt.getFullYear();
  }
  if (endsAt.getTime() !== existing.endsAt.getTime()) data.endsAt = endsAt;

  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: "Montant invalide." }, { status: 400 });
    }
    data.price = price;
  }

  if (body.paid !== undefined) {
    const payment = parsePayment(body);
    if ("error" in payment) return NextResponse.json({ error: payment.error }, { status: 400 });
    Object.assign(data, payment);
    // Encaissement = le montant total (après changement de pack éventuel) est réglé
    const finalPrice = typeof data.price === "number" ? data.price : existing.price;
    data.amountPaid = payment.paidAt ? finalPrice : 0;
  }

  if (body.notes !== undefined) {
    data.notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
  }

  if (body.status === "CANCELLED") {
    data.status = "CANCELLED";
    data.cancelledAt = new Date();
    data.cancelReason =
      typeof body.cancelReason === "string" && body.cancelReason.trim() ? body.cancelReason.trim() : null;
  } else if (body.status === "ACTIVE" && existing.status === "CANCELLED") {
    data.status = "ACTIVE";
    data.cancelledAt = null;
    data.cancelReason = null;
  }

  // Les périodes d'une agence ne se chevauchent jamais (un seul quota en vigueur)
  const willBeActive = data.status ? data.status === "ACTIVE" : existing.status === "ACTIVE";
  if (willBeActive) {
    const overlap = await findOverlap(id, startsAt, endsAt, subId);
    if (overlap) {
      return NextResponse.json(
        { error: `Cette période chevauche l'abonnement ${formatPeriod(overlap)}.` },
        { status: 409 }
      );
    }
  }

  const updated = await prisma.subscription.update({ where: { id: subId }, data });
  await syncTenantPlan(id);
  await logAction({
    session,
    tenantId: id,
    action: body.status === "CANCELLED" ? "subscription.cancelled" : "subscription.updated",
    resource: "subscription",
    resourceId: subId,
    before: serializeSubscription(existing),
    after: serializeSubscription(updated),
  });

  return NextResponse.json(serializeSubscription(updated));
}
