import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { hasPermission, isAgencyMember } from "@/lib/permissions";
import { resolveLogoUrl, themeStyleTag } from "@/lib/tenant-theme";
import { formatPhoneDisplay } from "@/lib/phone";
import { PAYMENT_METHOD_LABELS } from "@/lib/plans";
import {
  COMMISSION_STATUS_LABELS,
  COMMISSION_TRIGGER_LABELS,
  OFFER_KIND_LABELS,
  PARTNER_KIND_LABELS,
  PARTNER_TX_LABELS,
  formatAmount,
  type PartnerKind,
} from "@/lib/partners";
import { emptyLedger, loadPartnerLedgers } from "@/lib/partners-server";
import PrintButton from "./PrintButton";

export const metadata: Metadata = { title: "Relevé apporteur" };

function d(date: string | Date) {
  return new Date(date).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/**
 * Relevé de compte d'un apporteur : à imprimer, remettre ou faire signer lors
 * d'un règlement. Toutes saisons confondues (les soldes ne se remettent jamais
 * à zéro), du plus récent au plus ancien.
 */
export default async function PartnerStatementPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !isAgencyMember(session)) redirect("/agency-admin/login");
  if (!hasPermission(session, "partners:read")) redirect("/agency-admin");

  const { id } = await params;
  const tenantId = session.tenantId;
  const [partner, tenant] = await Promise.all([
    prisma.partner.findFirst({ where: { id, tenantId } }),
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true, phone: true, email: true, address: true, theme: true },
    }),
  ]);
  if (!partner || !tenant) notFound();

  const { settings, ledgers } = await loadPartnerLedgers(tenantId, { partnerId: id });
  const { totals: t, lines, transactions, collections } = ledgers.get(id) ?? emptyLedger();

  const th = "text-left text-[10px] uppercase tracking-wider text-gray-500 font-bold py-1.5 px-2 border-b border-gray-300";
  const td = "py-1.5 px-2 border-b border-gray-100 align-top";

  return (
    <>
      <style id="tenant-theme" dangerouslySetInnerHTML={{ __html: themeStyleTag(tenant.theme) }} />
      <style
        dangerouslySetInnerHTML={{
          __html: `@media print { .no-print { display: none !important; } body { background: #fff !important; } @page { margin: 14mm; } }`,
        }}
      />
      <div className="min-h-screen bg-gray-100 print:bg-white py-8 print:py-0">
        <div className="no-print max-w-4xl mx-auto mb-4 flex justify-end">
          <PrintButton />
        </div>

        <div className="max-w-4xl mx-auto bg-white shadow-sm print:shadow-none p-10 print:p-0 text-sm text-gray-800">
          {/* En-tête agence */}
          <div className="flex items-start justify-between gap-6 pb-5 border-b-2 border-gray-800">
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resolveLogoUrl(tenant.theme)} alt={tenant.name} className="h-14 w-auto object-contain" />
              <div>
                <p className="text-lg font-black">{tenant.name}</p>
                <p className="text-xs text-gray-500">
                  {[tenant.phone ? formatPhoneDisplay(tenant.phone) : null, tenant.email, tenant.address].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-base font-black uppercase tracking-wide">Relevé de compte</p>
              <p className="text-xs text-gray-500">Apporteur d&apos;affaires</p>
              <p className="text-xs text-gray-500 mt-1">Édité le {d(new Date())}</p>
            </div>
          </div>

          {/* Apporteur */}
          <div className="grid grid-cols-2 gap-6 py-5">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-gray-400 font-bold">Apporteur</p>
              <p className="text-base font-bold">{partner.name}</p>
              <p className="text-xs text-gray-500">
                Code {partner.code} · {PARTNER_KIND_LABELS[partner.kind as PartnerKind]}
              </p>
              <p className="text-xs text-gray-500">
                {[partner.phone ? formatPhoneDisplay(partner.phone) : null, partner.city].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-gray-400 font-bold">Synthèse</p>
              <table className="w-full text-xs mt-1">
                <tbody>
                  <tr><td className="py-0.5 text-gray-500">Commissions acquises</td><td className="text-right font-semibold">{formatAmount(t.earned)}</td></tr>
                  <tr><td className="py-0.5 text-gray-500">Déjà payé</td><td className="text-right font-semibold">{formatAmount(t.paidOut)}</td></tr>
                  <tr><td className="py-0.5 text-gray-500">{t.toPay < 0 ? "Avance versée" : "Reste à payer"}</td><td className="text-right font-bold">{formatAmount(Math.abs(t.toPay))}</td></tr>
                  <tr><td className="py-0.5 text-gray-500 pt-2">Argent encaissé des pèlerins</td><td className="text-right font-semibold pt-2">{formatAmount(t.collected)}</td></tr>
                  <tr><td className="py-0.5 text-gray-500">Remis à l&apos;agence</td><td className="text-right font-semibold">{formatAmount(t.remitted)}</td></tr>
                  <tr><td className="py-0.5 text-gray-500">Encore détenu</td><td className="text-right font-bold">{formatAmount(t.cashHeld)}</td></tr>
                  <tr className="border-t border-gray-300">
                    <td className="pt-1.5 font-bold">{t.net >= 0 ? "L'agence lui doit" : "Il doit à l'agence"}</td>
                    <td className="text-right font-black pt-1.5">{formatAmount(Math.abs(t.net))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-[11px] text-gray-500 mb-2">
            Commission due : {COMMISSION_TRIGGER_LABELS[settings.trigger].label.toLowerCase()}. En attente :{" "}
            {formatAmount(t.pending)}.
          </p>

          {/* Pèlerins */}
          <h2 className="text-xs font-black uppercase tracking-wider mt-4 mb-1">Pèlerins apportés ({lines.length})</h2>
          {lines.length === 0 ? (
            <p className="text-xs text-gray-400">Aucun.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className={th}>Pèlerin</th>
                  <th className={th}>Voyage</th>
                  <th className={`${th} text-right`}>Forfait</th>
                  <th className={`${th} text-right`}>Payé</th>
                  <th className={`${th} text-right`}>Commission</th>
                  <th className={th}>Statut</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.reservationId}>
                    <td className={td}>{l.pilgrimName}</td>
                    <td className={td}>
                      {l.offerTitle} <span className="text-gray-400">({OFFER_KIND_LABELS[l.offerType]} {l.season})</span>
                    </td>
                    <td className={`${td} text-right`}>{formatAmount(l.total)}</td>
                    <td className={`${td} text-right`}>{formatAmount(l.paid)}</td>
                    <td className={`${td} text-right font-semibold`}>{formatAmount(l.commission)}</td>
                    <td className={td}>{COMMISSION_STATUS_LABELS[l.status].label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Opérations */}
          <h2 className="text-xs font-black uppercase tracking-wider mt-6 mb-1">Paiements, remises et compensations</h2>
          {transactions.length === 0 ? (
            <p className="text-xs text-gray-400">Aucune opération.</p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>Opération</th>
                  <th className={th}>Mode</th>
                  <th className={th}>Référence</th>
                  <th className={`${th} text-right`}>Montant</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((x) => (
                  <tr key={x.id}>
                    <td className={td}>{d(x.occurredAt)}</td>
                    <td className={td}>{PARTNER_TX_LABELS[x.type].label}</td>
                    <td className={td}>{PAYMENT_METHOD_LABELS[x.method] ?? x.method}</td>
                    <td className={td}>{x.reference ?? "—"}</td>
                    <td className={`${td} text-right font-semibold`}>{formatAmount(x.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Encaissements */}
          {collections.length > 0 && (
            <>
              <h2 className="text-xs font-black uppercase tracking-wider mt-6 mb-1">Versements de pèlerins encaissés par l&apos;apporteur</h2>
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className={th}>Date</th>
                    <th className={th}>Pèlerin</th>
                    <th className={th}>Reçu</th>
                    <th className={`${th} text-right`}>Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {collections.filter((c) => c.status === "COMPLETED").map((c) => (
                    <tr key={c.id}>
                      <td className={td}>{d(c.paidAt)}</td>
                      <td className={td}>{c.pilgrimName}</td>
                      <td className={td}>{c.reference ?? "—"}</td>
                      <td className={`${td} text-right font-semibold`}>
                        {c.type === "REFUND" ? "− " : ""}
                        {formatAmount(c.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-10 mt-12 text-xs">
            <div>
              <p className="font-bold">Pour l&apos;agence</p>
              <div className="h-16 border-b border-gray-400" />
            </div>
            <div>
              <p className="font-bold">L&apos;apporteur (lu et approuvé)</p>
              <div className="h-16 border-b border-gray-400" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
