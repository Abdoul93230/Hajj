import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { isAgencyAdmin, isAgencyMember } from "@/lib/permissions";
import { getCompletedSlugs } from "@/lib/training/progress";
import FormationHub from "./FormationHub";

export const metadata: Metadata = { title: "Centre de formation" };

export default async function FormationPage() {
  const session = await getSession();
  if (!session || !isAgencyMember(session)) redirect("/agency-admin/login");

  return (
    <FormationHub
      completed={await getCompletedSlugs(session)}
      isAdmin={isAgencyAdmin(session)}
      firstName={session.name?.split(" ")[0] ?? ""}
    />
  );
}
