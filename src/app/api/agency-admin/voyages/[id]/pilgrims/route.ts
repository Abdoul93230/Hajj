import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

/** Même règle que le registre des pèlerins : soldé / acompte versé / rien versé. */
function paymentStatus(
  total: number | null,
  deposit: number | null,
  payments: { amount: number; type: string; status: string }[]
): "paid" | "partial" | "none" {
  const paid =
    payments.length > 0
      ? payments.reduce(
          (sum, p) => (p.status !== "COMPLETED" ? sum : p.type === "REFUND" ? sum - p.amount : sum + p.amount),
          0
        )
      : deposit ?? 0;
  if ((total ?? 0) > 0 && paid >= (total ?? 0)) return "paid";
  return paid > 0 ? "partial" : "none";
}

// GET /api/agency-admin/voyages/[id]/pilgrims
// Retourne les pèlerins inscrits + les pèlerins disponibles pour ce voyage/année
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAgencySession();
  if (error) return error;
  const tenantId = session.tenantId;
  const { id: offerId } = await params;

  // Vérifier que le voyage appartient au tenant
  const offer = await prisma.offer.findFirst({ where: { id: offerId, tenantId } });
  if (!offer) return NextResponse.json({ error: "Voyage introuvable" }, { status: 404 });

  // Année sélectionnée
  const cookieStore = await cookies();
  const cookieYear = cookieStore.get("zam_selected_year")?.value;
  const currentYear = new Date().getFullYear();
  const parsedYear = cookieYear ? parseInt(cookieYear, 10) : NaN;
  const selectedYear = !isNaN(parsedYear) ? parsedYear : currentYear;
  const from = new Date(selectedYear, 0, 1);
  const to   = new Date(selectedYear + 1, 0, 1);

  // Pèlerins inscrits sur CE voyage
  const enrolledReservations = await prisma.reservation.findMany({
    where: { tenantId, offerId, status: "CONFIRMED" },
    include: {
      payments: { select: { amount: true, type: true, status: true } },
      user: {
        select: {
          id: true,
          name: true,
          phone: true,
          gender: true,
          pilgrimStatus: true,
          hasPassport: true,
          hasCni: true,
          hasVaccine: true,
          photoUrl: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Pèlerins de l'année sans réservation sur ce voyage (disponibles)
  // Récupérer IDs des pèlerins déjà inscrits
  const enrolledUserIds = enrolledReservations
    .map((r) => r.userId)
    .filter((id): id is string => !!id);

  const available = await prisma.user.findMany({
    where: {
      tenantId,
      role: "PILGRIM",
      active: true,
      createdAt: { gte: from, lt: to },
      id: { notIn: enrolledUserIds },
    },
    select: {
      id: true,
      name: true,
      phone: true,
      gender: true,
      pilgrimStatus: true,
      hasPassport: true,
      hasCni: true,
      hasVaccine: true,
      photoUrl: true,
    },
    orderBy: { name: "asc" },
  });

  // N° de passeport connu ? (le manifeste en a besoin pour chaque passager)
  const passports = await prisma.pilgrimDocument.findMany({
    where: {
      tenantId,
      type: "PASSPORT",
      status: { not: "REJECTED" },
      number: { not: null },
      userId: { in: enrolledUserIds },
    },
    select: { userId: true },
  });
  const withPassport = new Set(passports.map((p) => p.userId));

  return NextResponse.json({
    enrolled: enrolledReservations.map((r) => ({
      reservationId: r.id,
      totalAmount: r.totalAmount,
      outboundFlightId: r.outboundFlightId,
      returnFlightId: r.returnFlightId,
      ticketNumber: r.ticketNumber,
      pnr: r.pnr,
      passportNumberKnown: r.userId ? withPassport.has(r.userId) : false,
      paymentStatus: paymentStatus(r.totalAmount, r.deposit, r.payments),
      ...r.user,
    })),
    available,
  });
}
