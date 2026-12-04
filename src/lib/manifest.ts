import "server-only";
import { prisma } from "@/lib/prisma";
import { normalizeProgram, type ProgramFlight } from "@/lib/offer-program";
import { checkPassportValidity } from "@/lib/documents";
import { effectiveFlight, flightDirection, flightKind, type ManifestRow } from "@/lib/flights";

// ─── Manifeste passagers d'un vol ────────────────────────────────────────────
// Source unique pour la page imprimable ET l'export Excel : mêmes lignes, mêmes
// alertes. Pèlerins = réservations CONFIRMÉES du voyage dont le vol effectif
// (affecté, ou unique vol du sens) est ce segment.

function fmt(d: Date | null | undefined) {
  return d ? d.toLocaleDateString("fr-FR") : "";
}

const GENDER: Record<string, string> = { M: "M", MALE: "M", HOMME: "M", F: "F", FEMALE: "F", FEMME: "F" };

export async function buildManifest(tenantId: string, offerId: string, flightId: string) {
  const offer = await prisma.offer.findFirst({ where: { id: offerId, tenantId } });
  if (!offer) return null;

  const flights = normalizeProgram(offer.data).flights ?? [];
  const flight = flights.find((f) => f.id === flightId);
  if (!flight) return null;
  const direction = flightDirection(flight);

  const reservations = await prisma.reservation.findMany({
    where: { tenantId, offerId, status: "CONFIRMED" },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          gender: true,
          birthDate: true,
          country: true,
          phone: true,
          active: true,
        },
      },
    },
  });
  const onBoard = reservations
    .filter((r) => r.user?.active && effectiveFlight(flights, r, direction)?.id === flightId)
    .sort((a, b) => a.user!.name.localeCompare(b.user!.name, "fr"));

  const passports = await prisma.pilgrimDocument.findMany({
    where: {
      tenantId,
      type: "PASSPORT",
      status: { not: "REJECTED" },
      userId: { in: onBoard.map((r) => r.userId!) },
    },
    orderBy: { createdAt: "desc" },
    select: { userId: true, number: true, expiresAt: true },
  });
  const passportOf = new Map<string, (typeof passports)[number]>();
  for (const p of passports) if (!passportOf.has(p.userId)) passportOf.set(p.userId, p);

  const rows: ManifestRow[] = onBoard.map((r, i) => {
    const u = r.user!;
    const passport = passportOf.get(u.id);
    const issues: string[] = [];
    if (!passport?.number) issues.push("N° de passeport manquant");
    const verdict = checkPassportValidity(passport?.expiresAt ?? null, offer);
    if (passport?.number && !verdict.ok) issues.push(verdict.message);
    if (flightKind(flight) === "REGULAR" && !r.ticketNumber && !r.pnr) issues.push("Billet non émis");
    return {
      index: i + 1,
      name: u.name.toUpperCase(),
      gender: GENDER[(u.gender ?? "").toUpperCase()] ?? u.gender ?? "",
      birthDate: fmt(u.birthDate),
      nationality: u.country ?? "",
      passportNumber: passport?.number ?? "",
      passportExpiry: fmt(passport?.expiresAt),
      phone: u.phone ?? "",
      ticket: [r.ticketNumber, r.pnr].filter(Boolean).join(" / "),
      issues,
    };
  });

  return { offer, flight, rows };
}

export function manifestFileName(offerTitle: string, flight: ProgramFlight) {
  const slug = (s: string) =>
    s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `manifeste-${slug(offerTitle)}-${slug(flightDirection(flight) === "RETURN" ? "retour" : "aller")}${
    flight.flightNo ? `-${slug(flight.flightNo)}` : ""
  }.csv`;
}
