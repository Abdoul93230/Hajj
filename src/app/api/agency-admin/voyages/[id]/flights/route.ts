import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { normalizeProgram } from "@/lib/offer-program";
import { flightDirection, flightLabel, seatsTaken } from "@/lib/flights";
import { logAction } from "@/lib/audit";

type Assignment = {
  reservationId: string;
  /** undefined = inchangé · null = retour à l'affectation automatique */
  outboundFlightId?: string | null;
  returnFlightId?: string | null;
  ticketNumber?: string;
  pnr?: string;
};

const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().toUpperCase() : null);

// PATCH /api/agency-admin/voyages/[id]/flights
// Affecte des pèlerins à des vols (un ou plusieurs à la fois) et/ou enregistre
// leur billet. Refuse de dépasser le contingent de sièges d'un vol.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const tenantId = session.tenantId;
  const { id: offerId } = await params;

  const offer = await prisma.offer.findFirst({ where: { id: offerId, tenantId } });
  if (!offer) return NextResponse.json({ error: "Voyage introuvable" }, { status: 404 });
  const flights = normalizeProgram(offer.data).flights ?? [];

  const body = (await req.json().catch(() => ({}))) as { assignments?: Assignment[] };
  const assignments = Array.isArray(body.assignments) ? body.assignments : [];
  if (assignments.length === 0) {
    return NextResponse.json({ error: "Aucune affectation à enregistrer" }, { status: 400 });
  }

  // Un vol aller ne peut pas être choisi comme retour (et inversement)
  for (const a of assignments) {
    for (const [key, dir] of [["outboundFlightId", "OUTBOUND"], ["returnFlightId", "RETURN"]] as const) {
      const fid = a[key];
      if (fid === undefined || fid === null) continue;
      const f = flights.find((x) => x.id === fid);
      if (!f || flightDirection(f) !== dir) {
        return NextResponse.json({ error: "Vol inconnu pour ce voyage" }, { status: 400 });
      }
    }
  }

  const reservations = await prisma.reservation.findMany({
    where: { tenantId, offerId, status: "CONFIRMED" },
  });
  const byId = new Map(reservations.map((r) => [r.id, r]));
  if (assignments.some((a) => !byId.has(a.reservationId))) {
    return NextResponse.json({ error: "Pèlerin non inscrit sur ce voyage" }, { status: 404 });
  }

  // Simulation de l'état final pour contrôler les contingents
  const next = reservations.map((r) => {
    const a = assignments.find((x) => x.reservationId === r.id);
    return {
      outboundFlightId: a?.outboundFlightId !== undefined ? a.outboundFlightId : r.outboundFlightId,
      returnFlightId: a?.returnFlightId !== undefined ? a.returnFlightId : r.returnFlightId,
    };
  });
  const taken = seatsTaken(flights, next);
  for (const f of flights) {
    if (f.id && f.seats && (taken[f.id] ?? 0) > f.seats) {
      return NextResponse.json(
        {
          error: `Contingent dépassé : ${flightLabel(f)} n'a que ${f.seats} sièges (${taken[f.id]} pèlerins demandés).`,
        },
        { status: 409 }
      );
    }
  }

  await prisma.$transaction(
    assignments.map((a) =>
      prisma.reservation.update({
        where: { id: a.reservationId },
        data: {
          ...(a.outboundFlightId !== undefined && { outboundFlightId: a.outboundFlightId }),
          ...(a.returnFlightId !== undefined && { returnFlightId: a.returnFlightId }),
          ...(a.ticketNumber !== undefined && { ticketNumber: clean(a.ticketNumber) }),
          ...(a.pnr !== undefined && { pnr: clean(a.pnr) }),
        },
      })
    )
  );

  await logAction({
    session,
    action: "reservation.flights_assigned",
    resource: "offer",
    resourceId: offerId,
    after: { count: assignments.length },
  });

  return NextResponse.json({ ok: true, updated: assignments.length });
}
