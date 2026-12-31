"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, Copy, LogOut, Share2 } from "lucide-react";
import { formatAmount, type CommissionStatus, type CommissionTrigger, type LedgerTotals, type PartnerTxType } from "@/lib/partners";

type PilgrimRow = {
  id: string;
  name: string;
  trip: string;
  season: number;
  pct: number;
  commission: number;
  status: CommissionStatus;
};

type Operation = { id: string; type: PartnerTxType; amount: number; date: string; reference: string | null };

const STATUS_CLS: Record<CommissionStatus, string> = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  EARNED: "bg-green-50 text-green-700 border-green-200",
  CANCELLED: "bg-gray-100 text-gray-500 border-gray-200",
};

export default function PartnerPortal({
  agencyName,
  partner,
  trigger,
  totals: t,
  pilgrims,
  operations,
  signupUrl,
  qr,
}: {
  agencyName: string;
  partner: { name: string; code: string };
  trigger: CommissionTrigger;
  totals: LedgerTotals;
  pilgrims: PilgrimRow[];
  operations: Operation[];
  signupUrl: string | null;
  qr: string | null;
}) {
  const tr = useTranslations("partnerPortal");
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const dateFmt = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === "ar" ? "ar" : locale, { day: "2-digit", month: "short", year: "numeric" });

  async function copy() {
    if (!signupUrl) return;
    try {
      await navigator.clipboard.writeText(signupUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* presse-papiers indisponible : le lien reste sélectionnable */
    }
  }

  async function logout() {
    setLeaving(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.reload();
  }

  const position =
    Math.abs(t.net) < 1
      ? { text: tr("netOk"), cls: "bg-green-50 border-green-200 text-green-800" }
      : t.net > 0
        ? { text: tr("netOwed", { amount: formatAmount(t.net) }), cls: "bg-amber-50 border-amber-200 text-amber-900" }
        : { text: tr("netDue", { amount: formatAmount(-t.net) }), cls: "bg-red-50 border-red-200 text-red-800" };

  const whatsapp = signupUrl
    ? `https://wa.me/?text=${encodeURIComponent(tr("link.message", { agency: agencyName, url: signupUrl }))}`
    : null;

  return (
    <div className="bg-gray-50 min-h-[60vh] py-10">
      <div className="max-w-4xl mx-auto px-4 space-y-6">
        {/* En-tête */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px]">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">{tr("title")}</p>
            <h1 className="text-2xl font-bold text-gray-900">{tr("hello", { name: partner.name })}</h1>
            <p className="text-sm text-gray-500">
              {agencyName} · {tr("code")} <span className="font-semibold text-gray-700">{partner.code}</span>
            </p>
          </div>
          <button
            onClick={logout}
            disabled={leaving}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl border border-gray-200 text-gray-600 hover:bg-white disabled:opacity-60"
          >
            <LogOut size={16} /> {tr("logout")}
          </button>
        </div>

        <div className={`rounded-2xl border px-5 py-3 text-sm font-semibold ${position.cls}`}>{position.text}</div>

        {/* Soldes */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label={tr("earned")} value={formatAmount(t.earned)} />
          <Stat label={tr("pending")} value={formatAmount(t.pending)} muted />
          <Stat label={tr("paidOut")} value={formatAmount(t.paidOut)} />
          <Stat
            label={t.toPay < 0 ? tr("advance") : tr("toPay")}
            value={formatAmount(Math.abs(t.toPay))}
            strong
          />
        </div>
        {t.cashHeld > 0 && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800 flex justify-between gap-3">
            <span>{tr("cashHeld")}</span>
            <span className="font-bold">{formatAmount(t.cashHeld)}</span>
          </div>
        )}
        <p className="text-xs text-gray-500">{tr(`trigger.${trigger}`)}</p>

        {/* Lien de recommandation */}
        {signupUrl && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-col sm:flex-row gap-5">
            <div className="flex-1 min-w-0 space-y-3">
              <div>
                <p className="font-semibold text-gray-900">{tr("link.title")}</p>
                <p className="text-sm text-gray-500 mt-0.5">{tr("link.help")}</p>
              </div>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={signupUrl}
                  onFocus={(e) => e.target.select()}
                  dir="ltr"
                  className="flex-1 min-w-0 px-3 py-2 text-sm border border-gray-200 rounded-xl bg-gray-50 text-gray-700"
                />
                <button
                  onClick={copy}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-xl bg-primary text-white hover:bg-primary-dark"
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  {copied ? tr("link.copied") : tr("link.copy")}
                </button>
              </div>
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-[#25D366] text-white hover:opacity-90"
                >
                  <Share2 size={16} /> {tr("link.whatsapp")}
                </a>
              )}
            </div>
            {qr && (
              <div className="text-center flex-shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt={tr("link.qr")} className="w-36 h-36 mx-auto rounded-lg border border-gray-100" />
                <p className="text-[11px] text-gray-400 mt-1 max-w-[144px]">{tr("link.qr")}</p>
              </div>
            )}
          </div>
        )}

        {/* Pèlerins */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          <p className="px-5 pt-5 pb-3 font-semibold text-gray-900">
            {tr("pilgrims.title")} ({pilgrims.length})
          </p>
          {pilgrims.length === 0 ? (
            <p className="px-5 pb-6 text-sm text-gray-500">{tr("pilgrims.empty")}</p>
          ) : (
            <ul className="divide-y divide-gray-50">
              {pilgrims.map((p) => (
                <li key={p.id} className="px-5 py-3 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[180px]">
                    <p className="font-semibold text-gray-900">{p.name}</p>
                    <p className="text-xs text-gray-400">
                      {p.trip} · {tr("season", { year: p.season })}
                    </p>
                  </div>
                  <div className="w-32">
                    <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${p.pct >= 100 ? "bg-green-500" : "bg-amber-400"}`}
                        style={{ width: `${p.pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-gray-400 mt-1">{tr("paidPct", { pct: p.pct })}</p>
                  </div>
                  <div className="text-end w-32">
                    <p className="font-bold text-gray-900">{formatAmount(p.commission)}</p>
                    <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full border ${STATUS_CLS[p.status]}`}>
                      {tr(`status.${p.status}`)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Opérations */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
          <p className="px-5 pt-5 pb-3 font-semibold text-gray-900">{tr("operations.title")}</p>
          {operations.length === 0 ? (
            <p className="px-5 pb-6 text-sm text-gray-500">{tr("operations.empty")}</p>
          ) : (
            <ul className="divide-y divide-gray-50">
              {operations.map((o) => (
                <li key={o.id} className="px-5 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-800">{tr(`operations.${o.type}`)}</p>
                    <p className="text-xs text-gray-400">
                      {dateFmt(o.date)}
                      {o.reference ? ` · ${o.reference}` : ""}
                    </p>
                  </div>
                  <p className="font-bold text-gray-900">{formatAmount(o.amount)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${strong ? "bg-primary text-white border-primary" : "bg-white border-gray-100"}`}>
      <p className={`text-xs ${strong ? "text-white/80" : "text-gray-400"}`}>{label}</p>
      <p className={`text-lg font-bold mt-1 ${strong ? "text-white" : muted ? "text-gray-400" : "text-gray-900"}`}>{value}</p>
    </div>
  );
}
