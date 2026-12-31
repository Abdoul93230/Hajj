import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { isAgencyAdmin, isAgencyMember } from "@/lib/permissions";
import { getTutorial } from "@/lib/training";
import { getCompletedSlugs } from "@/lib/training/progress";
import TutorialView from "./TutorialView";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = getTutorial(slug);
  return { title: t ? `${t.title} · Formation` : "Formation" };
}

export default async function TutorialPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await getSession();
  if (!session || !isAgencyMember(session)) redirect("/agency-admin/login");

  const { slug } = await params;
  const tutorial = getTutorial(slug);
  if (!tutorial) notFound();

  return (
    <TutorialView
      slug={slug}
      completed={await getCompletedSlugs(session)}
      isAdmin={isAgencyAdmin(session)}
    />
  );
}
