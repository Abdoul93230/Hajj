"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  COMMISSION_TRIGGER_LABELS,
  PARTNER_KIND_LABELS,
  describeRule,
  formatAmount,
  type CommissionRule,
  type CommissionTrigger,
  type PartnerSettings,
} from "@/lib/partners";
import { formatPhoneDisplay } from "@/lib/phone";
import PartnerFormModal from "./PartnerFormModal";
import RuleFields from "./RuleFields";
import type { PartnerRow } from "./types";

type Filter = "active" | "toPay" | "cash" | "all" | "inactive";

export default function PartnersClient({
  partners,
  settings,
  canWrite,
  canEditSettings,
}: {
  partners: PartnerRow[];
  settings: PartnerSettings;
  canWrite: boolean;
  canEditSettings: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("active");
  const [showCreate, setShowCreate] = useState(false);

  const kpi = useMemo(() => {
    let pilgrims = 0, toPay = 0, cash = 0, pending = 0;
    for (const p of partners) {
      pilgrims += p.totals.pilgrims;
      toPay += Math.max(0, p.totals.toPay);
      cash += Math.max(0, p.totals.cashHeld);
      pending += p.totals.pending;
    }
    return { active: partners.filter((p) => p.active).length, pilgrims, toPay, cash, pending };
  }, [partners]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return partners.filter((p) => {
      if (filter === "active" && !p.active) return false;
      if (filter === "inactive" && p.active) return false;
      if (filter === "toPay" && p.totals.toPay <= 0) return false;
      if (filter === "cash" && p.totals.cashHeld <= 0) return false;
      if (!q) return true;
      return [p.name, p.code, p.phone, p.city].some((v) => v?.toLowerCase().includes(q));
    });
  }, [partners, query, filter]);

  return (
    <div className="space-y-6 w-full">
      {/* En-tête */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[240px]">
          <h1 className="text-2xl font-black text-gray-900" style={{ fontFamily: "var(--font-playfair,serif)" }}>
            Apporteurs d&apos;affaires
          </h1>
          <p className="text-gray-400 text-sm mt-0.5">
            Les personnes qui vous amènent des pèlerins : commissions, paiements et argent encaissé.
          </p>
        </div>
        {canWrite && (
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 bg-primary hover:bg-primary-dark text-white text-sm font-semibold px-4 py-2 rounded-xl shadow-sm transition active:scale-95"
          >
            <span className="text-lg leading-none">+</span> Nouvel apporteur
          </button>
        )}
      </div>

      {/* Chiffres clés */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi label="Apporteurs actifs" value={String(kpi.active)} sub={`${kpi.pilgrims} pèlerin${kpi.pilgrims > 1 ? "s" : ""} apporté${kpi.pilgrims > 1 ? "s" : ""}`} />
        <Kpi
          label="Commissions à payer"
          value={formatAmount(kpi.toPay)}
          sub="Acquises, pas encore réglées"
          tone={kpi.toPay > 0 ? "amber" : undefined}
          onClick={() => setFilter("toPay")}
        />
        <Kpi label="Commissions en attente" value={formatAmount(kpi.pending)} sub="Pèlerins pas encore soldés" />
        <Kpi
          label="Argent chez les apporteurs"
          value={formatAmount(kpi.cash)}
          sub="Encaissé auprès des pèlerins, pas encore remis"
          tone={kpi.cash > 0 ? "red" : undefined}
          onClick={() => setFilter("cash")}
        />
      </div>

      <SettingsCard settings={settings} canEdit={canEditSettings} />

      {/* Liste */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <div className="p-4 flex flex-wrap items-center gap-3 border-b border-gray-50">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un nom, un code, une ville…"
            className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <div className="flex gap-1 bg-gray-50 rounded-xl p-1 text-xs font-semibold">
            {([
              ["active", "Actifs"],
              ["toPay", "À payer"],
              ["cash", "Détiennent de l'argent"],
              ["inactive", "Inactifs"],
              ["all", "Tous"],
            ] as [Filter, string][]).map(([k, l]) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={`px-3 py-1.5 rounded-lg transition ${filter === k ? "bg-white shadow-sm text-gray-900" : "text-gray-500 hover:text-gray-700"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-gray-500">
              {partners.length === 0
                ? "Aucun apporteur pour l'instant. Créez-en un, puis choisissez-le à l'inscription d'un pèlerin."
                : "Aucun apporteur ne correspond à ce filtre."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-gray-400">
                  <th className="px-4 py-3 font-bold">Apporteur</th>
                  <th className="px-4 py-3 font-bold">Contact</th>
                  <th className="px-4 py-3 font-bold text-right">Pèlerins</th>
                  <th className="px-4 py-3 font-bold text-right">Acquises</th>
                  <th className="px-4 py-3 font-bold text-right">Payé</th>
                  <th className="px-4 py-3 font-bold text-right">Reste à payer</th>
                  <th className="px-4 py-3 font-bold text-right">Détient</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {rows.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => router.push(`/agency-admin/partners/${p.id}`)}
                    className="hover:bg-gray-50/70 cursor-pointer"
                  >
                    <td className="px-4 py-3">
                      <Link href={`/agency-admin/partners/${p.id}`} className="font-semibold text-gray-900 hover:text-primary">
                        {p.name}
                      </Link>
                      <p className="text-xs text-gray-400">
                        {p.code} · {PARTNER_KIND_LABELS[p.kind]}
                        {!p.active && <span className="ml-1.5 text-red-400">· inactif</span>}
                        {p.rules && <span className="ml-1.5 text-primary">· barème particulier</span>}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {p.phone ? formatPhoneDisplay(p.phone) : <span className="text-gray-300">—</span>}
                      {p.city && <p className="text-xs text-gray-400">{p.city}</p>}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-700">
                      {p.totals.pilgrims}
                      {p.totals.cancelled > 0 && <p className="text-[11px] font-normal text-gray-400">{p.totals.cancelled} annulé(s)</p>}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-700">
                      {formatAmount(p.totals.earned)}
                      {p.totals.pending > 0 && (
                        <p className="text-[11px] text-gray-400">+ {formatAmount(p.totals.pending)} en attente</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-500">{formatAmount(p.totals.paidOut)}</td>
                    <td className={`px-4 py-3 text-right font-bold ${p.totals.toPay > 0 ? "text-amber-600" : p.totals.toPay < 0 ? "text-red-600" : "text-gray-400"}`}>
                      {formatAmount(p.totals.toPay)}
                      {p.totals.toPay < 0 && <p className="text-[11px] font-normal">avance</p>}
                    </td>
                    <td className={`px-4 py-3 text-right font-semibold ${p.totals.cashHeld > 0 ? "text-red-600" : "text-gray-400"}`}>
                      {formatAmount(p.totals.cashHeld)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <PartnerFormModal
          partner={null}
          settings={settings}
          onClose={() => setShowCreate(false)}
          onSaved={(id) => {
            setShowCreate(false);
            router.push(`/agency-admin/partners/${id}`);
          }}
        />
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "amber" | "red";
  onClick?: () => void;
}) {
  const color = tone === "amber" ? "text-amber-600" : tone === "red" ? "text-red-600" : "text-gray-900";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 enabled:hover:border-primary/30 transition disabled:cursor-default"
    >
      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{label}</p>
      <p className={`text-xl font-black mt-1 ${color}`}>{value}</p>
      <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
    </button>
  );
}

/** Barème de l'agence + moment où la commission devient due. */
function SettingsCard({ settings, canEdit }: { settings: PartnerSettings; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [hajj, setHajj] = useState<CommissionRule>(settings.rules.HAJJ);
  const [umrah, setUmrah] = useState<CommissionRule>(settings.rules.UMRAH);
  const [trigger, setTrigger] = useState<CommissionTrigger>(settings.trigger);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const notConfigured = settings.rules.HAJJ.value === 0 && settings.rules.UMRAH.value === 0;

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/agency-admin/partners/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trigger, rules: { HAJJ: hajj, UMRAH: umrah } }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error ?? "Enregistrement impossible.");
      setEditing(false);
      router.refresh();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`rounded-2xl border shadow-sm p-5 ${notConfigured ? "bg-amber-50/60 border-amber-200" : "bg-white border-gray-100"}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[220px]">
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Barème de commission de l&apos;agence</p>
          {notConfigured && !editing && (
            <p className="text-sm text-amber-800 mt-1">
              Aucun barème défini : les commissions valent 0 FCFA tant que vous ne l&apos;avez pas réglé.
            </p>
          )}
        </div>
        {canEdit && !editing && (
          <button onClick={() => setEditing(true)} className="text-sm font-semibold text-primary hover:underline">
            Modifier
          </button>
        )}
      </div>

      {!editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-3">
          <Info label="Hajj" value={describeRule(settings.rules.HAJJ)} />
          <Info label="Oumra" value={describeRule(settings.rules.UMRAH)} />
          <Info label="Commission due" value={COMMISSION_TRIGGER_LABELS[settings.trigger].label} />
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <RuleFields label="Hajj" value={hajj} onChange={setHajj} />
            <RuleFields label="Oumra" value={umrah} onChange={setUmrah} />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">La commission est due</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(Object.keys(COMMISSION_TRIGGER_LABELS) as CommissionTrigger[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTrigger(t)}
                  className={`text-left rounded-xl border px-3 py-2.5 transition ${
                    trigger === t ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-gray-200 bg-white hover:bg-gray-50"
                  }`}
                >
                  <p className="text-sm font-semibold text-gray-800">{COMMISSION_TRIGGER_LABELS[t].label}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">{COMMISSION_TRIGGER_LABELS[t].hint}</p>
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-gray-500">
            Le barème s&apos;applique aux prochains pèlerins rattachés : les commissions déjà enregistrées gardent leur montant.
            Le moment où la commission est due s&apos;applique tout de suite à tous les pèlerins.
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-primary hover:bg-primary-dark rounded-xl disabled:opacity-60"
            >
              {saving ? "Enregistrement…" : "Enregistrer le barème"}
            </button>
            <button
              onClick={() => {
                setEditing(false);
                setHajj(settings.rules.HAJJ);
                setUmrah(settings.rules.UMRAH);
                setTrigger(settings.trigger);
              }}
              className="px-4 py-2 text-sm font-semibold text-gray-600 rounded-xl hover:bg-gray-50"
            >
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-sm font-semibold text-gray-800 mt-0.5">{value}</p>
    </div>
  );
}
