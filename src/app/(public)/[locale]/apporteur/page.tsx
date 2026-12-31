import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { getTenantBySlug } from "@/lib/tenant-data";
import { emptyLedger, loadPartnerLedgers, partnerLinks } from "@/lib/partners-server";
import ForcePasswordChange from "../compte/(portal)/ForcePasswordChange";
import PartnerLogin from "./PartnerLogin";
import PartnerPortal from "./PartnerPortal";

export const metadata: Metadata = { title: "Espace apporteur", robots: { index: false } };

/**
 * /apporteur — espace en LECTURE SEULE de l'apporteur d'affaires :
 * connexion par code + mot de passe (remis par l'agence), puis ses pèlerins,
 * ses commissions, ses opérations et son lien de recommandation.
 */
export default async function PartnerPortalPage() {
  const headersList = await headers();
  const tenant = await getTenantBySlug(headersList.get("x-tenant-slug") ?? "");
  const session = await getSession();

  if (!tenant || !session || session.role !== "PARTNER" || session.tenantId !== tenant.id) {
    return <PartnerLogin />;
  }

  const [partner, account] = await Promise.all([
    prisma.partner.findFirst({ where: { tenantId: tenant.id, accountId: session.id } }),
    prisma.user.findUnique({ where: { id: session.id }, select: { active: true, mustChangePassword: true } }),
  ]);
  if (!partner || !partner.active || !account?.active) {
    return <PartnerLogin disabled />;
  }

  const { settings, ledgers } = await loadPartnerLedgers(tenant.id, { partnerId: partner.id });
  const ledger = ledgers.get(partner.id) ?? emptyLedger();
  const links = partnerLinks(tenant, partner.code);
  const qr = links.signup
    ? await QRCode.toDataURL(links.signup, { margin: 1, width: 320, errorCorrectionLevel: "M" })
    : null;

  return (
    <>
      <PartnerPortal
        agencyName={tenant.name}
        partner={{ name: partner.name, code: partner.code }}
        trigger={settings.trigger}
        totals={ledger.totals}
        // Le pèlerin n'est montré que par son nom et l'avancement de ses
        // paiements : pas de téléphone ni de montants détaillés.
        pilgrims={ledger.lines.map((l) => ({
          id: l.reservationId,
          name: l.pilgrimName,
          trip: l.offerTitle,
          season: l.season,
          pct: l.total > 0 ? Math.min(100, Math.round((l.paid / l.total) * 100)) : 0,
          commission: l.commission,
          status: l.status,
        }))}
        operations={ledger.transactions.map((t) => ({
          id: t.id,
          type: t.type,
          amount: t.amount,
          date: t.occurredAt,
          reference: t.reference,
        }))}
        signupUrl={links.signup}
        qr={qr}
      />
      {account.mustChangePassword && <ForcePasswordChange />}
    </>
  );
}
