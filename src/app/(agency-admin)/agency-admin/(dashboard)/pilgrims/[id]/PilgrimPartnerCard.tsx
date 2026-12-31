"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  COMMISSION_STATUS_LABELS,
  commissionAmount,
  commissionStatus,
  describeRule,
  formatAmount,
  type CommissionTrigger,
} from "@/lib/partners";

export type PartnerOption = { id: string; code: string; name: string; active: boolean };

/**
 * Carte « Apporteur » du dossier pèlerin : rattacher la réservation de la
 * saison à un apporteur, voir et corriger la commission.
 */
export default function PilgrimPartnerCard({
  reservation,
  partners,
  trigger,
  canWrite,
  referredBy = null,
}: {
  reservation: {
    id: string;
    partnerId: string | null;
    commissionType: string | null;
    commissionValue: number | null;
    commissionManual: number | null;
    total: number;
    paid: number;
    cancelled: boolean;
  } | null;
  partners: PartnerOption[];
  trigger: CommissionTrigger;
  canWrite: boolean;
  referredBy?: { id: string; name: string } | null;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [editAmount, setEditAmount] = useState<string | null>(null);

  const refNote = referredBy && (
    <p className="text-[11px] text-primary bg-primary/5 rounded-lg px-2.5 py-1.5 mb-3">
      Inscrit en ligne via le lien de <span className="font-semibold">{referredBy.name}</span>
      {reservation ? "" : " : ses réservations lui seront rattachées automatiquement."}
    </p>
  );

  if (!reservation) {
    return (
      <Card>
        {refNote}
        <p className="text-sm text-gray-400">Inscrivez d&apos;abord le pèlerin sur un voyage pour lui rattacher un apporteur.</p>
      </Card>
    );
  }

  const r = reservation;
  const current = partners.find((p) => p.id === r.partnerId) ?? null;
  const amount = commissionAmount(r, r.total);
  const status = commissionStatus({ cancelled: r.cancelled, paid: r.paid, total: r.total, trigger });
  const st = COMMISSION_STATUS_LABELS[status];

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/agency-admin/reservations/${r.id}/partner`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Enregistrement impossible.");
      setEditAmount(null);
      router.refresh();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setSaving(false);
    }
  }

  function changePartner(id: string) {
    if (r.partnerId && id !== r.partnerId) {
      const msg = id
        ? "Changer d'apporteur ? La commission sera recalculée avec le barème du nouvel apporteur."
        : "Retirer l'apporteur ? Sa commission sur ce pèlerin disparaîtra de son compte.";
      if (!confirm(msg)) return;
    }
    patch({ partnerId: id || null });
  }

  // Inactifs proposés seulement s'ils sont déjà l'apporteur du dossier
  const options = partners.filter((p) => p.active || p.id === r.partnerId);

  return (
    <Card>
      {refNote}
      {canWrite ? (
        <select
          value={r.partnerId ?? ""}
          disabled={saving}
          onChange={(e) => changePartner(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
          <option value="">— Venu directement (aucun apporteur) —</option>
          {options.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.code})
            </option>
          ))}
        </select>
      ) : (
        <p className="text-sm font-semibold text-gray-800">{current ? `${current.name} (${current.code})` : "Aucun apporteur"}</p>
      )}

      {options.length === 0 && canWrite && (
        <p className="text-xs text-gray-400 mt-2">
          Aucun apporteur enregistré.{" "}
          <Link href="/agency-admin/partners" className="text-primary underline">
            En créer un
          </Link>
        </p>
      )}

      {current && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500">Commission</span>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${st.cls}`}>{st.label}</span>
          </div>

          {editAmount === null ? (
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-lg font-black text-gray-900">{formatAmount(amount)}</span>
              {canWrite && (
                <button onClick={() => setEditAmount(String(amount))} className="text-xs font-semibold text-primary hover:underline">
                  Modifier
                </button>
              )}
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                step={1000}
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-gray-200 rounded-xl"
                autoFocus
              />
              <button
                onClick={() => patch({ commissionManual: Number(editAmount) || 0 })}
                disabled={saving}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-primary rounded-xl disabled:opacity-60"
              >
                OK
              </button>
              <button onClick={() => setEditAmount(null)} className="px-2 text-xs text-gray-500">
                ×
              </button>
            </div>
          )}

          <p className="text-[11px] text-gray-400">
            {r.commissionManual != null
              ? "Montant saisi à la main."
              : describeRule(r.commissionType ? { type: r.commissionType as "FIXED" | "PERCENT", value: r.commissionValue ?? 0 } : null) +
                " (barème figé au rattachement)."}
          </p>

          {canWrite && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
              {r.commissionManual != null && (
                <button onClick={() => patch({ commissionManual: null })} disabled={saving} className="text-primary hover:underline">
                  Revenir au barème
                </button>
              )}
              <button
                onClick={() => confirm("Recalculer avec le barème actuel de l'apporteur ?") && patch({ refreeze: true, commissionManual: null })}
                disabled={saving}
                className="text-gray-500 hover:underline"
              >
                Appliquer le barème actuel
              </button>
            </div>
          )}

          <Link href={`/agency-admin/partners/${current.id}`} className="block text-xs font-semibold text-primary hover:underline pt-1">
            Voir le compte de {current.name} →
          </Link>
        </div>
      )}

      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-3">Apporteur</p>
      {children}
    </div>
  );
}
