import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAgencySession, hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { commissionSnapshotFor, referralAttachment } from "@/lib/partners-server";

// POST — créer ou remplacer la réservation d'un pèlerin sur un voyage
export async function POST(req: Request) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const tenantId = session.tenantId;
  const body = await req.json();
  const { pilgrimId, offerId, status = "CONFIRMED", totalAmount } = body;
  // Apporteur : absent = inchangé, "" / null = aucun, id = rattacher
  const partnerProvided = "partnerId" in body;
  const partnerId: string | null =
    typeof body.partnerId === "string" && body.partnerId ? body.partnerId : null;
  if (partnerProvided && !hasPermission(session, "partners:write")) {
    return NextResponse.json({ error: "Accès aux apporteurs non autorisé" }, { status: 403 });
  }

  if (!pilgrimId || !offerId) {
    return NextResponse.json({ error: "pilgrimId et offerId sont requis" }, { status: 400 });
  }

  // Vérifier que le pèlerin et l'offre appartiennent au tenant
  const [pilgrim, offer] = await Promise.all([
    prisma.user.findFirst({ where: { id: pilgrimId, tenantId, role: "PILGRIM" } }),
    prisma.offer.findFirst({ where: { id: offerId, tenantId, active: true } }),
  ]);
  if (!pilgrim) return NextResponse.json({ error: "Pèlerin introuvable" }, { status: 404 });
  if (!offer)   return NextResponse.json({ error: "Voyage introuvable" }, { status: 404 });

  // Inscriptions fermées si la date de départ est atteinte (départ aujourd'hui inclus)
  if (offer.departureDate) {
    const departStart = new Date(offer.departureDate);
    departStart.setHours(0, 0, 0, 0);
    if (new Date() >= departStart) {
      return NextResponse.json(
        { error: "Les inscriptions à ce voyage sont fermées (date de départ atteinte)." },
        { status: 410 }
      );
    }
  }

  const amount = totalAmount ?? offer.priceAdult;

  // Barème figé au rattachement (voir src/lib/partners.ts)
  let partnerSnap: { commissionType: string; commissionValue: number } | null = null;
  if (partnerId) {
    partnerSnap = await commissionSnapshotFor(tenantId, partnerId, offer.type);
    if (!partnerSnap) return NextResponse.json({ error: "Apporteur introuvable" }, { status: 404 });
  }

  // Dater dans l'année sélectionnée
  const cookieStore = await cookies();
  const cookieYear = cookieStore.get("zam_selected_year")?.value;
  const currentYear = new Date().getFullYear();
  const parsedYear = cookieYear ? parseInt(cookieYear, 10) : NaN;
  const selectedYear = !isNaN(parsedYear) ? parsedYear : currentYear;
  const createdAt = selectedYear === currentYear ? new Date() : new Date(selectedYear, 0, 2);

  // Chercher une réservation existante pour ce pèlerin sur cette saison
  const from = new Date(selectedYear, 0, 1);
  const to   = new Date(selectedYear + 1, 0, 1);
  const existing = await prisma.reservation.findFirst({
    where: { tenantId, userId: pilgrimId, createdAt: { gte: from, lt: to } },
  });

  let reservation;
  if (existing) {
    // Mettre à jour sans toucher aux paiements liés
    // Changement de voyage : les vols et le billet appartenaient à l'ancien.
    const offerChanged = existing.offerId !== offerId;
    const partnerChanged = partnerProvided && partnerId !== existing.partnerId;
    // Commission à re-figer : nouvel apporteur, ou voyage changé (Hajj ↔ Oumra
    // n'ont pas le même barème) tant qu'aucun montant n'a été saisi à la main.
    let partnerData = {};
    if (partnerProvided && !partnerId) {
      partnerData = { partnerId: null, commissionType: null, commissionValue: null, commissionManual: null };
    } else if (partnerChanged && partnerSnap) {
      partnerData = { partnerId, ...partnerSnap, commissionManual: null };
    } else if (offerChanged && existing.partnerId && existing.commissionManual == null) {
      const snap = await commissionSnapshotFor(tenantId, existing.partnerId, offer.type);
      if (snap) partnerData = snap;
    }
    reservation = await prisma.reservation.update({
      where: { id: existing.id },
      data: {
        offerId,
        status,
        totalAmount: amount,
        ...partnerData,
        ...(offerChanged && { outboundFlightId: null, returnFlightId: null, ticketNumber: null, pnr: null }),
      },
      include: { offer: true },
    });
    if (partnerChanged) {
      await logAction({
        session,
        action: "reservation.partner_updated",
        resource: "reservation",
        resourceId: existing.id,
        before: { partnerId: existing.partnerId },
        after: { partnerId, ...partnerSnap },
      });
    }
  } else {
    // Sans choix explicite : l'apporteur qui a recommandé le pèlerin (lien ?ref)
    const referral = partnerProvided ? null : await referralAttachment(tenantId, pilgrimId, offer.type);
    reservation = await prisma.reservation.create({
      data: {
        tenantId,
        userId: pilgrimId,
        offerId,
        status,
        totalAmount: amount,
        category: "ADULT",
        createdAt,
        ...(partnerId && partnerSnap && { partnerId, ...partnerSnap }),
        ...(referral ?? {}),
      },
      include: { offer: true },
    });
    if (partnerId) {
      await logAction({
        session,
        action: "reservation.partner_updated",
        resource: "reservation",
        resourceId: reservation.id,
        after: { partnerId, ...partnerSnap },
      });
    }
  }

  return NextResponse.json({ reservation }, { status: 201 });
}

// DELETE — retirer un pèlerin d'un voyage
export async function DELETE(req: Request) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const tenantId = session.tenantId;
  const { pilgrimId, reservationId } = await req.json();

  if (reservationId) {
    const res = await prisma.reservation.findFirst({ where: { id: reservationId, tenantId } });
    if (!res) return NextResponse.json({ error: "Réservation introuvable" }, { status: 404 });
    await prisma.reservation.delete({ where: { id: reservationId } });
  } else if (pilgrimId) {
    await prisma.reservation.deleteMany({ where: { tenantId, userId: pilgrimId } });
  } else {
    return NextResponse.json({ error: "reservationId ou pilgrimId requis" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
