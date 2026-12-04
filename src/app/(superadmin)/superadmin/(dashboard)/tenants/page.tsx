import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import TenantsClient from "./TenantsClient";
import { computeAccess } from "@/lib/subscription";

export const metadata: Metadata = { title: "Agences" };

export default async function TenantsPage() {
  const tenants = await prisma.tenant.findMany({
    where: { status: { not: "PLATFORM" } },
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: {
          users: { where: { role: { not: "SUPER_ADMIN" }, active: true } },
          reservations: true,
        },
      },
    },
  });

  // Une requête pour toutes les agences, regroupée en mémoire
  const subscriptions = await prisma.subscription.findMany({
    where: { tenantId: { in: tenants.map((t) => t.id) } },
  });

  const serialized = tenants.map((t) => {
    const access = computeAccess(
      t.status,
      subscriptions.filter((s) => s.tenantId === t.id)
    );
    const reference = access.current ?? access.lastEnded;
    return {
    ...t,
    access: {
      state: access.state,
      renewalDue: access.renewalDue,
      daysLeft: access.daysLeft,
      seasonYear: reference?.seasonYear ?? null,
      endsAt: reference?.endsAt.toISOString() ?? null,
    },
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    trialEndsAt: t.trialEndsAt?.toISOString() ?? null,
    theme: t.theme as Record<string, string> | null,
    };
  });

  return <TenantsClient initialTenants={serialized} />;
}
