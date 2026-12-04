import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isSuperAdmin } from "@/lib/permissions";
import { logAction } from "@/lib/audit";
import { generateTempPassword, validateNewPassword } from "@/lib/password";

/**
 * POST /api/superadmin/tenants/[id]/admins/[userId]/reset-password
 * Le superadmin réinitialise le mot de passe d'un administrateur d'agence.
 *
 * - sans corps ou `password` vide → mot de passe provisoire généré (crypto)
 * - avec `password` (≥ 8 car.)   → mot de passe saisi par le superadmin
 * Dans les deux cas, changement imposé à la prochaine connexion
 * (`mustChangePassword`, modale bloquante de l'espace agence). `passwordChangedAt`
 * révoque aussi les sessions déjà ouvertes (voir getSession). Le clair n'est
 * renvoyé qu'UNE fois dans la réponse : ni stocké, ni journalisé, ni envoyé.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; userId: string }> }
) {
  const session = await getSession();
  if (!session || !isSuperAdmin(session)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
  }

  const { id, userId } = await params;

  const body = await req.json().catch(() => ({}));
  const custom = typeof body?.password === "string" && body.password.trim() ? body.password : null;
  if (custom) {
    const strengthError = validateNewPassword(custom);
    if (strengthError) {
      return NextResponse.json({ error: strengthError }, { status: 400 });
    }
  }

  const target = await prisma.user.findFirst({
    where: {
      id: userId,
      tenantId: id,
      role: "AGENCY_ADMIN",
      active: true,
      tenant: { status: { not: "PLATFORM" } },
    },
    select: { id: true },
  });
  if (!target) {
    return NextResponse.json({ error: "Administrateur introuvable" }, { status: 404 });
  }

  const tempPassword = custom ?? generateTempPassword();
  const hashedPassword = await bcrypt.hash(tempPassword, 12);

  await prisma.user.update({
    where: { id: target.id },
    data: {
      password: hashedPassword,
      mustChangePassword: true,
      passwordChangedAt: new Date(),
      passwordChangedBy: session.id,
    },
  });

  await logAction({
    session,
    tenantId: id,
    action: "agency_admin.password_reset",
    resource: "user",
    resourceId: target.id,
  });

  return NextResponse.json({ ok: true, tempPassword, mustChangePassword: true });
}
