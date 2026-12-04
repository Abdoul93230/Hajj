import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isAgencyMember } from "@/lib/permissions";
import { resolveLogoUrl, themeStyleTag } from "@/lib/tenant-theme";
import BadgeView from "./BadgeView";
import { normalizeProgram, type ProgramFlight } from "@/lib/offer-program";
import { FLIGHT_KIND_LABEL, effectiveFlight, flightKind } from "@/lib/flights";

/** « Charter · KP 123 · 12/05/2027 » — ce que le pèlerin montre à l'aéroport. */
function badgeFlight(f: ProgramFlight | null) {
  if (!f) return null;
  return [FLIGHT_KIND_LABEL[flightKind(f)], f.flightNo, f.date].filter(Boolean).join(" · ");
}

export default async function BadgePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session || !isAgencyMember(session)) redirect("/agency-admin/login");

  const { id } = await params;
  const tenantId = session.tenantId;

  const pilgrim = await prisma.user.findFirst({
    where: { id, tenantId, role: "PILGRIM" },
    include: {
      reservations: {
        include: { offer: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!pilgrim) notFound();

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { name: true, email: true, phone: true, address: true, theme: true },
  });

  const res = pilgrim.reservations[0] ?? null;
  const flights = res ? normalizeProgram(res.offer.data).flights ?? [] : [];

  // Passeport du pèlerin : n° + expiration affichés sur le badge
  const passportDoc = await prisma.pilgrimDocument.findFirst({
    where: { tenantId, userId: id, type: "PASSPORT" },
    orderBy: { createdAt: "desc" },
    select: { number: true, expiresAt: true },
  });

  const qrData = `${process.env.NEXT_PUBLIC_APP_URL ?? "https://zamvoyages.com"}/agency-admin/pilgrims/${id}`;
  const qrDataUrl = await QRCode.toDataURL(qrData, {
    width: 180, margin: 1,
    color: { dark: "#000000", light: "#ffffff" },
  });

  // Même résolution de logo que le portail public (theme → défaut ZAM)
  const logoUrl = resolveLogoUrl(tenant?.theme);

  const data = {
    pilgrim: {
      id:             pilgrim.id,
      name:           pilgrim.name,
      phone:          pilgrim.phone,
      photoUrl:       pilgrim.photoUrl,
      gender:         pilgrim.gender,
      birthDate:      pilgrim.birthDate?.toISOString() ?? null,
      city:           pilgrim.city,
      country:        pilgrim.country,
      address:        pilgrim.address,
      profession:     pilgrim.profession,
      emergencyName:  pilgrim.emergencyName,
      emergencyPhone: pilgrim.emergencyPhone,
      hasPassport:    pilgrim.hasPassport,
      hasCni:         pilgrim.hasCni,
      pilgrimStatus:  pilgrim.pilgrimStatus,
      createdAt:      pilgrim.createdAt.toISOString(),
    },
    offer: res ? {
      titleFr:       res.offer.titleFr,
      type:          res.offer.type,
      currency:      res.offer.currency,
      departureDate: res.offer.departureDate?.toISOString() ?? null,
      returnDate:    res.offer.returnDate?.toISOString()    ?? null,
      outboundFlight: badgeFlight(effectiveFlight(flights, res, "OUTBOUND")),
      returnFlight:   badgeFlight(effectiveFlight(flights, res, "RETURN")),
    } : null,
    agency: {
      name:    tenant?.name    ?? "Agence",
      email:   tenant?.email   ?? "",
      phone:   tenant?.phone   ?? null,
      address: tenant?.address ?? null,
    },
    passport: passportDoc
      ? {
          number:    passportDoc.number,
          expiresAt: passportDoc.expiresAt?.toISOString() ?? null,
        }
      : null,
    logoUrl,
    qrDataUrl,
  };

  return (
    <>
      {/* Couleurs de marque de l'agence (hors layout dashboard) */}
      <style id="tenant-theme" dangerouslySetInnerHTML={{ __html: themeStyleTag(tenant?.theme) }} />
      <BadgeView {...JSON.parse(JSON.stringify(data))} />
    </>
  );
}
