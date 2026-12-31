import "server-only";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";
import { TUTORIALS } from "./index";

/**
 * Tutoriels terminés par l'utilisateur connecté (slugs encore existants).
 * La progression est un confort : en cas d'échec de lecture, on renvoie une
 * liste vide plutôt que de faire tomber le tableau de bord.
 */
export async function getCompletedSlugs(session: SessionPayload): Promise<string[]> {
  if (!session.id) return [];
  try {
    const rows = await prisma.trainingProgress.findMany({
      where: { userId: session.id },
      select: { slug: true },
    });
    const known = new Set(TUTORIALS.map((t) => t.slug));
    return rows.map((r) => r.slug).filter((s) => known.has(s));
  } catch (err) {
    console.error("[formation] progression illisible :", err);
    return [];
  }
}
