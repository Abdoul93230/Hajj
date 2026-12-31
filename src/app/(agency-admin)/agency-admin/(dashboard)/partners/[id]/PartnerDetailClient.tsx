"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PAYMENT_METHOD_LABELS } from "@/lib/plans";
import { formatPhoneDisplay } from "@/lib/phone";
import {
  COMMISSION_STATUS_LABELS,
  COMMISSION_TRIGGER_LABELS,
  OFFER_KIND_LABELS,
  PARTNER_KIND_LABELS,
  PARTNER_TX_LABELS,
  describeRule,
  formatAmount,
  type PartnerSettings,
  type PartnerTxType,
} from "@/lib/partners";
import PartnerFormModal from "../PartnerFormModal";
import TransactionModal from "../TransactionModal";
import type { PartnerDetail } from "../types";
import PartnerAccessCard, { type PartnerAccess } from "./PartnerAccessCard";

type Tab = "pilgrims" | "transactions" | "collections";

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  DEPOSIT: "Acompte",
  INSTALLMENT: "Versement",
  FINAL: "Solde",
  REFUND: "Remboursement",
};

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

export default function PartnerDetailClient({
  partner,
  settings,
  canWrite,
  accessCard,
}: {
  partner: PartnerDetail;
  settings: PartnerSettings;
  canWrite: boolean;
  accessCard: {
    agencyName: string;
    signupUrl: string | null;
    portalUrl: string | null;
    qr: string | null;
    referredCount: number;
    access: PartnerAccess;
  };
}) {
  const router = useRouter();
  const t = partner.totals;
  const [tab, setTab] = useState<Tab>("pilgrims");
  const [season, setSeason] = useState<string>("all");
  const [showEdit, setShowEdit] = useState(false);
  const [txType, setTxType] = useState<PartnerTxType | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const seasons = useMemo(
    () => [...new Set(partner.lines.map((l) => l.season))].sort((a, b) => b - a),
    [partner.lines],
  );
  const lines = season === "all" ? partner.lines : partner.lines.filter((l) => String(l.season) === season);

  const hasHistory = partner.lines.length + partner.collections.length + partner.transactions.length > 0;

  async function deleteTx(id: string) {
    if (!confirm("Annuler cette opération ? Elle sera retirée des soldes (la trace reste dans le journal).")) return;
    setBusy(id);
    const res = await fetch(`/api/agency-admin/partners/${partner.id}/transactions/${id}`, { method: "DELETE" });
    setBusy(null);
    if (!res.ok) alert((await res.json().catch(() => ({}))).error ?? "Suppression impossible.");
    router.refresh();
  }

  async function deletePartner() {
    if (!confirm(`Supprimer définitivement ${partner.name} ?`)) return;
    const res = await fetch(`/api/agency-admin/partners/${partner.id}`, { method: "DELETE" });
    if (!res.ok) return alert((await res.json().catch(() => ({}))).error ?? "Suppression impossible.");
    router.push("/agency-admin/partners");
    router.refresh();
  }

  // Phrase de synthèse : qui doit quoi à qui
  const position =
    Math.abs(t.net) < 1
      ? { text: "Compte à jour : personne ne doit rien à personne.", cls: "bg-green-50 border-green-200 text-green-800" }
      : t.net > 0
        ? { text: `Vous lui devez ${formatAmount(t.net)}.`, cls: "bg-amber-50 border-amber-200 text-amber-900" }
        : { text: `Il doit ${formatAmount(-t.net)} à l'agence.`, cls: "bg-red-50 border-red-200 text-red-800" };

  return (
    <div className="space-y-6 w-full">
      {/* En-tête */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => router.push("/agency-admin/partners")}
          className="w-9 h-9 rounded-xl flex items-center justify-center text-gray-500 border border-gray-200 hover:bg-gray-50 transition flex-shrink-0"
          aria-label="Retour"
        >
          ‹
        </button>
        <div className="flex-1 min-w-[220px]">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-black text-gray-900" style={{ fontFamily: "var(--font-playfair,serif)" }}>
              {partner.name}
            </h1>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{partner.code}</span>
            {!partner.active && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-500">Inactif</span>}
          </div>
          <p className="text-gray-400 text-sm mt-0.5">
            {[
              PARTNER_KIND_LABELS[partner.kind],
              partner.phone ? formatPhoneDisplay(partner.phone) : null,
              partner.city,
              partner.email,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <a
          href={`/agency-admin/releve-apporteur/${partner.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="px-4 py-2 text-sm font-semibold rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50"
        >
          Relevé imprimable
        </a>
        {canWrite && (
          <button
            onClick={() => setShowEdit(true)}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-primary text-white hover:bg-primary-dark"
          >
            Modifier
          </button>
        )}
      </div>

      <div className={`rounded-2xl border px-5 py-3 text-sm font-semibold ${position.cls}`}>{position.text}</div>

      {/* Soldes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-3">Commissions</p>
          <Row label="Acquises (dues)" value={formatAmount(t.earned)} />
          <Row label="En attente" value={formatAmount(t.pending)} hint={`dues ${COMMISSION_TRIGGER_LABELS[settings.trigger].label.toLowerCase()}`} muted />
          <Row label="Déjà payé" value={formatAmount(t.paidOut)} />
          <Row
            label={t.toPay < 0 ? "Avance versée" : "Reste à lui payer"}
            value={formatAmount(Math.abs(t.toPay))}
            strong
            tone={t.toPay > 0 ? "amber" : t.toPay < 0 ? "red" : undefined}
          />
          {canWrite && (
            <button
              onClick={() => setTxType("PAYOUT")}
              className="mt-4 w-full py-2.5 text-sm font-semibold rounded-xl bg-primary text-white hover:bg-primary-dark"
            >
              Payer l&apos;apporteur
            </button>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-3">Argent encaissé auprès des pèlerins</p>
          <Row label="Encaissé par lui" value={formatAmount(t.collected)} />
          <Row label="Remis à l'agence" value={formatAmount(t.remitted)} />
          <Row
            label="Encore entre ses mains"
            value={formatAmount(t.cashHeld)}
            strong
            tone={t.cashHeld > 0 ? "red" : undefined}
          />
          <p className="text-[11px] text-gray-400 mt-2">
            Quand un pèlerin lui remet de l&apos;argent, enregistrez le versement en choisissant « Encaissé par un apporteur ».
          </p>
          {canWrite && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => setTxType("REMITTANCE")}
                className="py-2.5 text-sm font-semibold rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50"
              >
                Il remet l&apos;argent
              </button>
              <button
                onClick={() => setTxType("OFFSET")}
                className="py-2.5 text-sm font-semibold rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50"
                title={PARTNER_TX_LABELS.OFFSET.hint}
              >
                Compensation
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="text-xs text-gray-500 bg-white rounded-2xl border border-gray-100 px-5 py-3">
        Barème : Hajj {describeRule(partner.rules?.HAJJ ?? settings.rules.HAJJ)} · Oumra{" "}
        {describeRule(partner.rules?.UMRAH ?? settings.rules.UMRAH)}
        {partner.rules ? " (barème particulier)" : " (barème de l'agence)"}
        {partner.notes && <p className="mt-1 text-gray-600 whitespace-pre-line">{partner.notes}</p>}
      </div>

      <PartnerAccessCard
        partnerId={partner.id}
        partnerName={partner.name}
        partnerPhone={partner.phone}
        active={partner.active}
        code={partner.code}
        canWrite={canWrite}
        {...accessCard}
      />

      {/* Onglets */}
      <div className="flex gap-1 bg-white border border-gray-100 rounded-xl p-1 shadow-sm w-fit">
        {([
          ["pilgrims", `Pèlerins (${partner.lines.length})`],
          ["transactions", `Opérations (${partner.transactions.length})`],
          ["collections", `Encaissements (${partner.collections.length})`],
        ] as [Tab, string][]).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm font-semibold rounded-lg transition ${tab === k ? "bg-primary text-white shadow-sm" : "text-gray-500 hover:bg-gray-50"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === "pilgrims" && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          {seasons.length > 1 && (
            <div className="p-4 border-b border-gray-50">
              <select
                value={season}
                onChange={(e) => setSeason(e.target.value)}
                className="px-3 py-2 text-sm border border-gray-200 rounded-xl"
              >
                <option value="all">Toutes les saisons</option>
                {seasons.map((s) => (
                  <option key={s} value={s}>
                    Saison {s}
                  </option>
                ))}
              </select>
            </div>
          )}
          {lines.length === 0 ? (
            <p className="p-10 text-center text-sm text-gray-500">
              Aucun pèlerin rattaché. Choisissez cet apporteur dans le dossier d&apos;un pèlerin (fiche pèlerin → Apporteur) ou à son inscription.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-gray-400">
                    <th className="px-4 py-3 font-bold">Pèlerin</th>
                    <th className="px-4 py-3 font-bold">Voyage</th>
                    <th className="px-4 py-3 font-bold text-right">Payé par le pèlerin</th>
                    <th className="px-4 py-3 font-bold text-right">Commission</th>
                    <th className="px-4 py-3 font-bold">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {lines.map((l) => {
                    const pct = l.total > 0 ? Math.min(100, Math.round((l.paid / l.total) * 100)) : 0;
                    const st = COMMISSION_STATUS_LABELS[l.status];
                    return (
                      <tr key={l.reservationId}>
                        <td className="px-4 py-3">
                          {l.pilgrimId ? (
                            <Link href={`/agency-admin/pilgrims/${l.pilgrimId}`} className="font-semibold text-gray-900 hover:text-primary">
                              {l.pilgrimName}
                            </Link>
                          ) : (
                            <span className="text-gray-400">{l.pilgrimName}</span>
                          )}
                          {l.pilgrimPhone && <p className="text-xs text-gray-400">{formatPhoneDisplay(l.pilgrimPhone)}</p>}
                        </td>
                        <td className="px-4 py-3 text-gray-600">
                          {l.offerTitle}
                          <p className="text-xs text-gray-400">
                            {OFFER_KIND_LABELS[l.offerType]} · saison {l.season}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="text-gray-700">{formatAmount(l.paid)}</span>
                          <p className="text-xs text-gray-400">
                            sur {formatAmount(l.total)} ({pct} %)
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-semibold text-gray-900">{formatAmount(l.commission)}</span>
                          <p className="text-xs text-gray-400">
                            {l.manual
                              ? "montant saisi à la main"
                              : describeRule(l.ruleType ? { type: l.ruleType as "FIXED" | "PERCENT", value: l.ruleValue ?? 0 } : null)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full border ${st.cls}`}>{st.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "transactions" && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          {partner.transactions.length === 0 ? (
            <p className="p-10 text-center text-sm text-gray-500">Aucune opération : paiements, remises et compensations apparaîtront ici.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-gray-400">
                    <th className="px-4 py-3 font-bold">Date</th>
                    <th className="px-4 py-3 font-bold">Opération</th>
                    <th className="px-4 py-3 font-bold text-right">Montant</th>
                    <th className="px-4 py-3 font-bold">Mode</th>
                    <th className="px-4 py-3 font-bold">Détails</th>
                    {canWrite && <th className="px-4 py-3" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {partner.transactions.map((tx) => {
                    const meta = PARTNER_TX_LABELS[tx.type];
                    const color = meta.sign === "out" ? "text-amber-700" : meta.sign === "in" ? "text-green-700" : "text-blue-700";
                    return (
                      <tr key={tx.id}>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDate(tx.occurredAt)}</td>
                        <td className={`px-4 py-3 font-semibold ${color}`}>{meta.label}</td>
                        <td className="px-4 py-3 text-right font-bold text-gray-900">{formatAmount(tx.amount)}</td>
                        <td className="px-4 py-3 text-gray-600">{PAYMENT_METHOD_LABELS[tx.method] ?? tx.method}</td>
                        <td className="px-4 py-3 text-gray-500 text-xs">
                          {tx.reference && <p>Réf. {tx.reference}</p>}
                          {tx.notes && <p className="whitespace-pre-line">{tx.notes}</p>}
                          {tx.receiptUrl && (
                            <a href={tx.receiptUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                              Justificatif
                            </a>
                          )}
                        </td>
                        {canWrite && (
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => deleteTx(tx.id)}
                              disabled={busy === tx.id}
                              className="text-xs font-semibold text-red-500 hover:underline disabled:opacity-50"
                            >
                              Annuler
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "collections" && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          {partner.collections.length === 0 ? (
            <p className="p-10 text-center text-sm text-gray-500">
              Aucun versement de pèlerin encaissé par cet apporteur.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-gray-400">
                    <th className="px-4 py-3 font-bold">Date</th>
                    <th className="px-4 py-3 font-bold">Pèlerin</th>
                    <th className="px-4 py-3 font-bold">Type</th>
                    <th className="px-4 py-3 font-bold text-right">Montant</th>
                    <th className="px-4 py-3 font-bold">Reçu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {partner.collections.map((c) => (
                    <tr key={c.id} className={c.status !== "COMPLETED" ? "opacity-50" : ""}>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDate(c.paidAt)}</td>
                      <td className="px-4 py-3">
                        {c.pilgrimId ? (
                          <Link href={`/agency-admin/pilgrims/${c.pilgrimId}?tab=payments`} className="font-semibold text-gray-900 hover:text-primary">
                            {c.pilgrimName}
                          </Link>
                        ) : (
                          c.pilgrimName
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{PAYMENT_TYPE_LABELS[c.type] ?? c.type}</td>
                      <td className={`px-4 py-3 text-right font-semibold ${c.type === "REFUND" ? "text-red-600" : "text-gray-900"}`}>
                        {c.type === "REFUND" ? "− " : ""}
                        {formatAmount(c.amount)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <a href={`/agency-admin/receipt/${c.id}`} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                          {c.reference ?? "Voir"}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {canWrite && !hasHistory && (
        <button onClick={deletePartner} className="text-sm font-semibold text-red-500 hover:underline">
          Supprimer cet apporteur
        </button>
      )}

      {showEdit && (
        <PartnerFormModal
          partner={partner}
          settings={settings}
          onClose={() => setShowEdit(false)}
          onSaved={() => {
            setShowEdit(false);
            router.refresh();
          }}
        />
      )}

      {txType && (
        <TransactionModal
          partner={{ id: partner.id, name: partner.name }}
          totals={t}
          initialType={txType}
          onClose={() => setTxType(null)}
          onSaved={() => {
            setTxType(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function Row({
  label,
  value,
  hint,
  strong,
  muted,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  strong?: boolean;
  muted?: boolean;
  tone?: "amber" | "red";
}) {
  const color = tone === "amber" ? "text-amber-600" : tone === "red" ? "text-red-600" : muted ? "text-gray-400" : "text-gray-800";
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 ${strong ? "border-t border-gray-100 mt-1 pt-2.5" : ""}`}>
      <span className={`text-sm ${muted ? "text-gray-400" : "text-gray-500"}`}>
        {label}
        {hint && <span className="text-[11px] text-gray-400"> ({hint})</span>}
      </span>
      <span className={`${strong ? "text-lg font-black" : "text-sm font-semibold"} ${color}`}>{value}</span>
    </div>
  );
}
