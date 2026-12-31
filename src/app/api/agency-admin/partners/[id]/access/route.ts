import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { requireAgencySession } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { generateTempPassword } from "@/lib/password";
import { denyUnless } from "@/lib/partners-input";
import { partnerLinks } from "@/lib/partners-server";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST — ouvrir l'espace apporteur, ou réinitialiser son mot de passe.
 * Identifiant de connexion = code de l'apporteur. Le mot de passe provisoire
 * n'est renvoyé qu'UNE fois (jamais stocké en clair) et doit être changé à la
 * première connexion. Une réinitialisation déconnecte les sessions ouvertes.
 */
export async function POST(_req: Request, { params }: Ctx) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const denied = denyUnless(session, true);
  if (denied) return denied;
  const { id } = await params;
  const tenantId = session.tenantId;

  const [partner, tenant] = await Promise.all([
    prisma.partner.findFirst({ where: { id, tenantId } }),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { slug: true, customDomain: true } }),
  ]);
  if (!partner || !tenant) return NextResponse.json({ error: "Apporteur introuvable" }, { status: 404 });
  if (!partner.active) {
    return NextResponse.json({ error: "Réactivez d'abord cet apporteur." }, { status: 409 });
  }

  const tempPassword = generateTempPassword();
  const password = await bcrypt.hash(tempPassword, 12);
  const now = new Date();

  const existing = partner.accountId
    ? await prisma.user.findFirst({ where: { id: partner.accountId, tenantId, role: "PARTNER" } })
    : null;

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        password,
        active: true,
        name: partner.name,
        phone: partner.phone,
        mustChangePassword: true,
        passwordChangedAt: now, // révoque les sessions déjà ouvertes
        passwordChangedBy: session.id,
      },
    });
  } else {
    const user = await prisma.user.create({
      data: {
        tenantId,
        role: "PARTNER",
        // Adresse technique (jamais utilisée pour écrire) : la connexion se fait par le code
        email: `apporteur-${partner.id}@${tenant.slug}.nomail`,
        name: partner.name,
        phone: partner.phone,
        password,
        mustChangePassword: true,
        createdBy: session.id,
      },
    });
    await prisma.partner.update({ where: { id }, data: { accountId: user.id } });
  }

  await logAction({
    session,
    action: existing ? "partner.access_reset" : "partner.access_created",
    resource: "partner",
    resourceId: id,
    after: { code: partner.code },
  });

  return NextResponse.json({
    code: partner.code,
    tempPassword,
    portal: partnerLinks(tenant, partner.code).portal,
  });
}

// DELETE — couper l'accès (le compte est désactivé, l'historique reste).
export async function DELETE(_req: Request, { params }: Ctx) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  const denied = denyUnless(session, true);
  if (denied) return denied;
  const { id } = await params;

  const partner = await prisma.partner.findFirst({ where: { id, tenantId: session.tenantId } });
  if (!partner) return NextResponse.json({ error: "Apporteur introuvable" }, { status: 404 });
  if (partner.accountId) {
    await prisma.user.updateMany({
      where: { id: partner.accountId, tenantId: session.tenantId, role: "PARTNER" },
      data: { active: false, passwordChangedAt: new Date() },
    });
  }

  await logAction({
    session,
    action: "partner.access_revoked",
    resource: "partner",
    resourceId: id,
    before: { code: partner.code },
  });
  return NextResponse.json({ ok: true });
}
