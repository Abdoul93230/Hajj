import { NextResponse } from "next/server";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { denyUnless, parsePartnerInput } from "@/lib/partners-input";

type Ctx = { params: Promise<{ id: string }> };

// PATCH — modifier la fiche (coordonnées, barème propre, actif/inactif).
// Le barème ne touche que les FUTURS rattachements : les commissions déjà
// figées sur les réservations ne bougent pas.
export async function PATCH(req: Request, { params }: Ctx) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const denied = denyUnless(session, true);
  if (denied) return denied;
  const { id } = await params;

  const existing = await prisma.partner.findFirst({ where: { id, tenantId: session.tenantId } });
  if (!existing) return NextResponse.json({ error: "Apporteur introuvable" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parsePartnerInput(body, true);
  if (!parsed.data) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { rules, ...rest } = parsed.data;

  const partner = await prisma.partner.update({
    where: { id },
    data: {
      ...rest,
      ...(rules !== undefined && { rules: rules ?? null }),
    },
  });

  await logAction({
    session,
    action: "partner.updated",
    resource: "partner",
    resourceId: id,
    before: {
      name: existing.name, phone: existing.phone, city: existing.city, kind: existing.kind,
      active: existing.active, rules: existing.rules,
    },
    after: parsed.data,
  });

  return NextResponse.json({ partner });
}

// DELETE — seulement un apporteur sans historique (sinon : le désactiver).
export async function DELETE(_req: Request, { params }: Ctx) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const denied = denyUnless(session, true);
  if (denied) return denied;
  const { id } = await params;
  const tenantId = session.tenantId;

  const existing = await prisma.partner.findFirst({ where: { id, tenantId } });
  if (!existing) return NextResponse.json({ error: "Apporteur introuvable" }, { status: 404 });

  const [reservations, collections, transactions] = await Promise.all([
    prisma.reservation.count({ where: { tenantId, partnerId: id } }),
    prisma.payment.count({ where: { tenantId, collectedByPartnerId: id } }),
    prisma.partnerTransaction.count({ where: { tenantId, partnerId: id } }),
  ]);
  if (reservations + collections + transactions > 0) {
    return NextResponse.json(
      {
        error:
          "Cet apporteur a déjà des pèlerins ou des opérations : désactivez-le plutôt, son historique reste consultable.",
      },
      { status: 409 },
    );
  }

  await logAction({
    session,
    action: "partner.deleted",
    resource: "partner",
    resourceId: id,
    before: { code: existing.code, name: existing.name },
  });
  // Compte de l'espace apporteur : désactivé (jamais supprimé : journal d'audit)
  if (existing.accountId) {
    await prisma.user.updateMany({
      where: { id: existing.accountId, tenantId, role: "PARTNER" },
      data: { active: false, passwordChangedAt: new Date() },
    });
  }
  await prisma.partner.delete({ where: { id } });

  return NextResponse.json({ ok: true });
}
