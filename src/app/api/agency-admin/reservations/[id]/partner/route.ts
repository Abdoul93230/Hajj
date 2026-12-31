import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { denyUnless } from "@/lib/partners-input";
import { commissionSnapshotFor } from "@/lib/partners-server";

type Ctx = { params: Promise<{ id: string }> };

// PATCH — rattacher / changer / retirer l'apporteur d'une réservation.
// Body :
//   partnerId        : string | null   (null = aucun apporteur)
//   commissionManual : number | null   (montant saisi à la main ; null = règle)
//   refreeze         : true            (ré-appliquer le barème ACTUEL)
// Le barème est figé au rattachement : changer d'apporteur ou demander
// `refreeze` est la seule façon de le recalculer.
export async function PATCH(req: Request, { params }: Ctx) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const denied = denyUnless(session, true);
  if (denied) return denied;
  const { id } = await params;
  const tenantId = session.tenantId;

  const reservation = await prisma.reservation.findFirst({
    where: { id, tenantId },
    select: {
      id: true, partnerId: true, commissionType: true, commissionValue: true, commissionManual: true,
      offer: { select: { type: true } },
      user: { select: { name: true } },
    },
  });
  if (!reservation) return NextResponse.json({ error: "Réservation introuvable" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const data: {
    partnerId?: string | null;
    commissionType?: string | null;
    commissionValue?: number | null;
    commissionManual?: number | null;
  } = {};

  const nextPartnerId =
    "partnerId" in body ? (typeof body.partnerId === "string" && body.partnerId ? body.partnerId : null) : reservation.partnerId;

  if (nextPartnerId === null) {
    Object.assign(data, { partnerId: null, commissionType: null, commissionValue: null, commissionManual: null });
  } else {
    const changed = nextPartnerId !== reservation.partnerId;
    if (changed || body.refreeze === true) {
      const snap = await commissionSnapshotFor(tenantId, nextPartnerId, reservation.offer.type);
      if (!snap) return NextResponse.json({ error: "Apporteur introuvable" }, { status: 404 });
      Object.assign(data, { partnerId: nextPartnerId, ...snap });
      if (changed) data.commissionManual = null;
    }
    if ("commissionManual" in body) {
      if (body.commissionManual === null || body.commissionManual === "") data.commissionManual = null;
      else {
        const v = Number(body.commissionManual);
        if (!Number.isFinite(v) || v < 0) {
          return NextResponse.json({ error: "Montant de commission invalide" }, { status: 400 });
        }
        data.commissionManual = Math.round(v);
      }
    }
  }

  if (Object.keys(data).length === 0) return NextResponse.json({ ok: true });

  const updated = await prisma.reservation.update({
    where: { id },
    data,
    select: { id: true, partnerId: true, commissionType: true, commissionValue: true, commissionManual: true },
  });

  await logAction({
    session,
    action: "reservation.partner_updated",
    resource: "reservation",
    resourceId: id,
    before: {
      pilgrim: reservation.user?.name,
      partnerId: reservation.partnerId,
      commissionType: reservation.commissionType,
      commissionValue: reservation.commissionValue,
      commissionManual: reservation.commissionManual,
    },
    after: updated,
  });

  return NextResponse.json({ reservation: updated });
}
