import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { normalizeProgram } from "@/lib/offer-program";
import { flightsByDirection } from "@/lib/flights";

// PATCH /api/agency-admin/voyages/[id]/program
// Met à jour le programme détaillé du voyage dans offer.data :
// { highlights?, flights?, hotels?, program?, included?, notIncluded?,
//   documents?, maxCapacity? } — les blocs absents sont préservés, ainsi que
//   les autres clés de offer.data.
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const tenantId = session.tenantId;
  const { id } = await params;

  const existing = await prisma.offer.findFirst({ where: { id, tenantId } });
  if (!existing) {
    return NextResponse.json({ error: "Voyage introuvable" }, { status: 404 });
  }

  const body = await req.json();
  const { flights, hotels, program, included, notIncluded, documents, highlights, maxCapacity } =
    body;

  const current = (existing.data ?? {}) as Record<string, unknown>;

  // Vols : id stable, type charter/régulier et sièges validés (voir lib/flights)
  const cleanFlights = flights !== undefined ? normalizeProgram({ flights }).flights ?? [] : undefined;

  // Capacité non renseignée : on la déduit des contingents charter (aller) —
  // l'agence n'a pas à saisir deux fois le même nombre.
  const currentCap = Number(current.maxCapacity);
  const charterSeats = (cleanFlights ? flightsByDirection(cleanFlights, "OUTBOUND") : [])
    .filter((f) => f.kind === "CHARTER")
    .reduce((sum, f) => sum + (f.seats ?? 0), 0);
  const autoCapacity =
    maxCapacity === undefined && !(currentCap > 0) && charterSeats > 0 ? charterSeats : undefined;

  const updated = await prisma.offer.update({
    where: { id },
    data: {
      data: {
        ...current,
        ...(cleanFlights !== undefined && { flights: cleanFlights }),
        ...(hotels       !== undefined && { hotels }),
        ...(program      !== undefined && { program }),
        ...(included     !== undefined && { included }),
        ...(notIncluded  !== undefined && { notIncluded }),
        ...(documents    !== undefined && { documents }),
        ...(highlights   !== undefined && { highlights }),
        ...(maxCapacity  !== undefined && { maxCapacity }),
        ...(autoCapacity !== undefined && { maxCapacity: autoCapacity }),
      },
    },
  });

  return NextResponse.json({ offer: updated });
}