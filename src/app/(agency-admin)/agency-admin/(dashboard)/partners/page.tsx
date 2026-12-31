import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { hasPermission, isAgencyAdmin, isAgencyMember } from "@/lib/permissions";
import { parsePartnerRules, type PartnerKind } from "@/lib/partners";
import { emptyLedger, loadPartnerLedgers } from "@/lib/partners-server";
import PartnersClient from "./PartnersClient";
import type { PartnerRow } from "./types";

export const metadata: Metadata = { title: "Apporteurs" };

export default async function PartnersPage() {
  const session = await getSession();
  if (!session || !isAgencyMember(session)) redirect("/agency-admin/login");
  if (!hasPermission(session, "partners:read")) redirect("/agency-admin");

  const tenantId = session.tenantId;
  const [partners, { settings, ledgers }] = await Promise.all([
    prisma.partner.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
    loadPartnerLedgers(tenantId),
  ]);

  const rows: PartnerRow[] = partners.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    phone: p.phone,
    email: p.email,
    city: p.city,
    kind: p.kind as PartnerKind,
    active: p.active,
    notes: p.notes,
    rules: parsePartnerRules(p.rules),
    createdAt: p.createdAt.toISOString(),
    totals: (ledgers.get(p.id) ?? emptyLedger()).totals,
  }));

  return (
    <PartnersClient
      partners={rows}
      settings={settings}
      canWrite={hasPermission(session, "partners:write")}
      canEditSettings={isAgencyAdmin(session)}
    />
  );
}
