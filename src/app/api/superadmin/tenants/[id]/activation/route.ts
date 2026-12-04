import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isSuperAdmin } from "@/lib/permissions";
import { logAction } from "@/lib/audit";
import { parseActivationInput } from "@/lib/subscription-input";

const ACTIVATION_SELECT = {
  activationPrice: true,
  activationPaidAt: true,
  activationPaymentMethod: true,
  activationPaymentRef: true,
  activationWaived: true,
  activationNote: true,
} as const;

// PATCH — mise en service de l'agence (frais uniques, à vie) :
//   { status: "PAID", amount?, paymentMethod, paymentRef?, paidAt? }  encaissée
//   { status: "WAIVED", note? }                                       offerte
//   { status: "DUE", amount? }                                        à encaisser
// N'agit jamais sur l'accès de l'agence : c'est un suivi commercial.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !isSuperAdmin(session)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
  }
  const { id } = await params;

  const existing = await prisma.tenant.findUnique({
    where: { id },
    select: { status: true, ...ACTIVATION_SELECT },
  });
  if (!existing || existing.status === "PLATFORM") {
    return NextResponse.json({ error: "Agence introuvable" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parseActivationInput(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const updated = await prisma.tenant.update({
    where: { id },
    data: parsed.data,
    select: ACTIVATION_SELECT,
  });

  await logAction({
    session,
    tenantId: id,
    action: "tenant.activation_updated",
    resource: "tenant",
    resourceId: id,
    before: { ...existing, status: undefined },
    after: updated,
  });

  return NextResponse.json({
    ...updated,
    activationPaidAt: updated.activationPaidAt?.toISOString() ?? null,
  });
}
