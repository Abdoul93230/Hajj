import { NextResponse } from "next/server";
import { requireAgencySession, isAgencyAdmin } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/audit";
import { parsePartnerSettings, parseRule } from "@/lib/partners";

// PATCH — barème de commission de l'agence + moment où elle devient due.
// Réservé à l'admin. Ne s'applique qu'aux FUTURS rattachements (sauf pour le
// moment de la commission, qui se lit à chaque calcul).
export async function PATCH(req: Request) {
  const { session, error } = await requireAgencySession({ write: true });
  if (error) return error;
  if (!isAgencyAdmin(session)) {
    return NextResponse.json({ error: "Réservé à l'administrateur de l'agence" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const rules = (body.rules ?? {}) as Record<string, unknown>;
  for (const kind of ["HAJJ", "UMRAH"]) {
    if (rules[kind] != null && !parseRule(rules[kind])) {
      return NextResponse.json(
        { error: "Barème invalide (montant positif, pourcentage ≤ 100)" },
        { status: 400 },
      );
    }
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.tenantId },
    select: { partnerSettings: true },
  });
  const before = parsePartnerSettings(tenant?.partnerSettings);
  const settings = parsePartnerSettings({ trigger: body.trigger ?? before.trigger, rules: { ...before.rules, ...rules } });

  await prisma.tenant.update({ where: { id: session.tenantId }, data: { partnerSettings: settings } });
  await logAction({
    session,
    action: "partner.settings_updated",
    resource: "tenant",
    resourceId: session.tenantId,
    before,
    after: settings,
  });

  return NextResponse.json({ settings });
}
