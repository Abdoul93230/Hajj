import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAgencySession } from "@/lib/permissions";
import { getTutorial } from "@/lib/training";
import { getCompletedSlugs } from "@/lib/training/progress";

/**
 * Progression du Centre de formation, propre à chaque membre de l'agence.
 * Lecture seule pour l'agence : n'exige pas d'abonnement actif (on doit
 * pouvoir se former même en période de lecture seule).
 */
export async function GET() {
  const { session, error } = await requireAgencySession();
  if (error) return error;
  return NextResponse.json({ completed: await getCompletedSlugs(session) });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAgencySession();
  if (error) return error;

  const body = (await req.json().catch(() => null)) as { slug?: unknown; done?: unknown } | null;
  const slug = typeof body?.slug === "string" ? body.slug : "";
  if (!getTutorial(slug)) {
    return NextResponse.json({ error: "Tutoriel inconnu" }, { status: 400 });
  }
  if (!session.tenantId) {
    // Superadmin en visite : rien à mémoriser
    return NextResponse.json({ completed: [] });
  }

  if (body?.done === false) {
    await prisma.trainingProgress.deleteMany({ where: { userId: session.id, slug } });
  } else {
    await prisma.trainingProgress.upsert({
      where: { userId_slug: { userId: session.id, slug } },
      create: { tenantId: session.tenantId, userId: session.id, slug },
      update: {},
    });
  }
  return NextResponse.json({ completed: await getCompletedSlugs(session) });
}
