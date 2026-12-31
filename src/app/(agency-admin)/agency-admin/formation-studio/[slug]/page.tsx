import { notFound } from "next/navigation";
import { getTutorial } from "@/lib/training";
import Studio from "./Studio";

/**
 * Studio d'enregistrement des vidéos de formation (outil interne).
 *
 * Page pilotée image par image par scripts/training-videos/build.ts : elle
 * n'existe que si le serveur est lancé avec TRAINING_STUDIO=1, donc jamais en
 * production.
 */
export default async function StudioPage({ params }: { params: Promise<{ slug: string }> }) {
  if (process.env.TRAINING_STUDIO !== "1") notFound();
  const { slug } = await params;
  if (!getTutorial(slug)) notFound();
  return <Studio slug={slug} />;
}
