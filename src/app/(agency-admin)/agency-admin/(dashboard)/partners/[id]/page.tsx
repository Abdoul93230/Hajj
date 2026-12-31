import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { hasPermission, isAgencyMember } from "@/lib/permissions";
import { parsePartnerRules, type PartnerKind } from "@/lib/partners";
import QRCode from "qrcode";
import { emptyLedger, loadPartnerLedgers, partnerLinks } from "@/lib/partners-server";
import PartnerDetailClient from "./PartnerDetailClient";
import type { PartnerDetail } from "../types";

export const metadata: Metadata = { title: "Apporteur" };

export default async function PartnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !isAgencyMember(session)) redirect("/agency-admin/login");
  if (!hasPermission(session, "partners:read")) redirect("/agency-admin");

  const { id } = await params;
  const tenantId = session.tenantId;

  const partner = await prisma.partner.findFirst({ where: { id, tenantId } });
  if (!partner) notFound();

  const [{ settings, ledgers }, tenant, account, referredCount] = await Promise.all([
    loadPartnerLedgers(tenantId, { partnerId: id }),
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, slug: true, customDomain: true } }),
    partner.accountId
      ? prisma.user.findFirst({
          where: { id: partner.accountId, tenantId, role: "PARTNER" },
          select: { active: true, lastLoginAt: true, mustChangePassword: true },
        })
      : null,
    prisma.user.count({ where: { tenantId, referredByPartnerId: id } }),
  ]);
  const ledger = ledgers.get(id) ?? emptyLedger();
  const links = tenant ? partnerLinks(tenant, partner.code) : { signup: null, portal: null };
  const qr = links.signup ? await QRCode.toDataURL(links.signup, { margin: 1, width: 240 }) : null;

  const detail: PartnerDetail = {
    id: partner.id,
    code: partner.code,
    name: partner.name,
    phone: partner.phone,
    email: partner.email,
    city: partner.city,
    kind: partner.kind as PartnerKind,
    active: partner.active,
    notes: partner.notes,
    rules: parsePartnerRules(partner.rules),
    createdAt: partner.createdAt.toISOString(),
    ...ledger,
  };

  return (
    <PartnerDetailClient
      partner={detail}
      settings={settings}
      canWrite={hasPermission(session, "partners:write")}
      accessCard={{
        agencyName: tenant?.name ?? "",
        signupUrl: links.signup,
        portalUrl: links.portal,
        qr,
        referredCount,
        access: {
          enabled: !!account?.active,
          lastLoginAt: account?.lastLoginAt?.toISOString() ?? null,
          mustChangePassword: !!account?.mustChangePassword,
        },
      }}
    />
  );
}
