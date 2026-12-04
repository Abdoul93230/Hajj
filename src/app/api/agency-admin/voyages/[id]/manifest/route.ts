import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { buildManifest, manifestFileName } from "@/lib/manifest";
import { manifestCsv } from "@/lib/flights";

// GET /api/agency-admin/voyages/[id]/manifest?flight=<id>
// Manifeste passagers d'un vol au format Excel (CSV « ; » + BOM UTF-8).
// Lecture : reste disponible même si l'espace est en lecture seule.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAgencySession();
  if (error) return error;
  const { id } = await params;
  const flightId = new URL(req.url).searchParams.get("flight") ?? "";

  const manifest = await buildManifest(session.tenantId, id, flightId);
  if (!manifest) return NextResponse.json({ error: "Vol introuvable" }, { status: 404 });

  return new NextResponse(manifestCsv(manifest.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${manifestFileName(manifest.offer.titleFr, manifest.flight)}"`,
      "Cache-Control": "no-store",
    },
  });
}
