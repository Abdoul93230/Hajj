import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { denyUnless, parsePartnerInput } from "@/lib/partners-input";
import { generatePartnerCode } from "@/lib/partners-server";

// GET — liste légère pour les sélecteurs (inscription, versement).
// Tout membre de l'agence peut la lire : choisir l'apporteur d'un pèlerin ne
// donne accès à aucun montant.
export async function GET() {
  const { session, error } = await requireAgencySession();
  if (error) return error;

  const partners = await prisma.partner.findMany({
    where: { tenantId: session.tenantId },
    select: { id: true, code: true, name: true, phone: true, city: true, active: true },
    orderBy: { name: "asc" },
  });
  return NextResponse.json({ partners });
}

// POST — créer un apporteur
export async function POST(req: Request) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const denied = denyUnless(session, true);
  if (denied) return denied;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parsePartnerInput(body, false);
  if (!parsed.data) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const d = parsed.data;

  const code = await generatePartnerCode(session.tenantId, d.name!);
  const partner = await prisma.partner.create({
    data: {
      tenantId: session.tenantId,
      code,
      name: d.name!,
      phone: d.phone ?? null,
      email: d.email ?? null,
      city: d.city ?? null,
      kind: d.kind ?? "INDIVIDUAL",
      notes: d.notes ?? null,
      rules: d.rules ?? undefined,
      active: d.active ?? true,
      createdBy: session.id,
    },
  });

  await logAction({
    session,
    action: "partner.created",
    resource: "partner",
    resourceId: partner.id,
    after: { code, name: partner.name, kind: partner.kind, rules: d.rules ?? null },
  });

  return NextResponse.json({ partner }, { status: 201 });
}
