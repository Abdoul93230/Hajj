import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { isSuperAdmin } from "@/lib/permissions";
import { logAction } from "@/lib/audit";
import { parseSubscriptionInput } from "@/lib/subscription-input";
import {
  computeAccess,
  countPeriodPilgrims,
  findOverlap,
  formatPeriod,
  serializeAccess,
  serializeSubscription,
  syncTenantPlan,
} from "@/lib/subscription";

async function loadTenant(id: string) {
  const tenant = await prisma.tenant.findUnique({ where: { id }, select: { id: true, status: true } });
  return tenant && tenant.status !== "PLATFORM" ? tenant : null;
}

// GET — abonnements, état d'accès et consommation par période
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !isSuperAdmin(session)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
  }
  const { id } = await params;
  const tenant = await loadTenant(id);
  if (!tenant) return NextResponse.json({ error: "Agence introuvable" }, { status: 404 });

  const subscriptions = await prisma.subscription.findMany({
    where: { tenantId: id },
    orderBy: { startsAt: "desc" },
  });
  const usage = Object.fromEntries(
    await Promise.all(subscriptions.map(async (s) => [s.id, await countPeriodPilgrims(id, s)] as const))
  );

  return NextResponse.json({
    access: serializeAccess(computeAccess(tenant.status, subscriptions)),
    subscriptions: subscriptions.map(serializeSubscription),
    usage,
  });
}

// POST — enregistrer un abonnement (vente, renouvellement anticipé, essai,
// période offerte). Les périodes d'une même agence ne se chevauchent jamais.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !isSuperAdmin(session)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
  }
  const { id } = await params;
  const tenant = await loadTenant(id);
  if (!tenant) return NextResponse.json({ error: "Agence introuvable" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const parsed = parseSubscriptionInput(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  // Renouvellement : le navigateur envoie « minuit » dans SON fuseau (Niger,
  // UTC+1) alors que la fin de l'abonnement précédent a pu être calculée dans un
  // autre (serveur en UTC). Un début qui tombe moins de 24 h AVANT la fin d'un
  // abonnement en cours est recalé exactement sur cette fin : pas de faux
  // chevauchement, pas de trou, et la date de fin saisie reste inchangée.
  const DAY_MS = 24 * 60 * 60 * 1000;
  const previous = await prisma.subscription.findFirst({
    where: {
      tenantId: id,
      status: "ACTIVE",
      startsAt: { lt: parsed.data.startsAt },
      endsAt: { gt: parsed.data.startsAt, lte: new Date(parsed.data.startsAt.getTime() + DAY_MS) },
    },
    orderBy: { endsAt: "desc" },
  });
  if (previous && previous.endsAt < parsed.data.endsAt) {
    parsed.data.startsAt = previous.endsAt;
    parsed.data.seasonYear = previous.endsAt.getFullYear();
  }

  const overlap = await findOverlap(id, parsed.data.startsAt, parsed.data.endsAt);
  if (overlap) {
    return NextResponse.json(
      {
        error: `Cette période chevauche l'abonnement ${formatPeriod(overlap)}. Faites démarrer le nouvel abonnement à sa fin, ou modifiez l'existant (formule, quota, dates).`,
      },
      { status: 409 }
    );
  }

  const created = await prisma.subscription.create({
    data: { ...parsed.data, tenantId: id, createdBy: session.id },
  });
  await syncTenantPlan(id);
  await logAction({
    session,
    tenantId: id,
    action: "subscription.created",
    resource: "subscription",
    resourceId: created.id,
    after: serializeSubscription(created),
  });

  return NextResponse.json(serializeSubscription(created), { status: 201 });
}
