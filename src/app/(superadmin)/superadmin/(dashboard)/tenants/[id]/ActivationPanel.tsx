"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ACTIVATION_FEE, PAYMENT_METHOD_LABELS, formatFcfa } from "@/lib/plans";

export type ActivationInfo = {
  activationPrice: number | null;
  activationPaidAt: string | null;
  activationPaymentMethod: string | null;
  activationPaymentRef: string | null;
  activationWaived: boolean;
  activationNote: string | null;
};

function toDateInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Mise en service : frais UNIQUES (à vie) de l'agence. Suivi commercial
 * uniquement — l'état n'ouvre ni ne ferme aucun accès.
 */
export default function ActivationPanel({ tenantId, info }: { tenantId: string; info: ActivationInfo }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "pay">("view");
  const [amount, setAmount] = useState(String(info.activationPrice || ACTIVATION_FEE));
  const [method, setMethod] = useState(info.activationPaymentMethod ?? "MOBILE_MONEY");
  const [ref, setRef] = useState(info.activationPaymentRef ?? "");
  const [paidAt, setPaidAt] = useState(toDateInput(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const state = info.activationPaidAt ? "PAID" : info.activationWaived ? "WAIVED" : "DUE";
  const badge = {
    PAID: { label: "Encaissée", cls: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" },
    WAIVED: { label: "Offerte", cls: "bg-blue-500/15 text-blue-400 border border-blue-500/30" },
    DUE: { label: "À encaisser", cls: "bg-amber-500/15 text-amber-400 border border-amber-500/30" },
  }[state];

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/superadmin/tenants/${tenantId}/activation`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Erreur HTTP ${res.status}`);
      else {
        setMode("view");
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const input =
    "bg-gray-900 border border-gray-600 text-white text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-amber-500";

  return (
    <div className="bg-gray-800 border border-gray-700 rounded-2xl px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-white font-semibold text-sm">Mise en service</h2>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${badge.cls}`}>{badge.label}</span>
          </div>
          <p className="text-gray-400 text-xs mt-1">
            {state === "PAID" &&
              `${formatFcfa(info.activationPrice ?? 0)} encaissés le ${new Date(info.activationPaidAt!).toLocaleDateString("fr-FR")}` +
                (info.activationPaymentMethod ? ` · ${PAYMENT_METHOD_LABELS[info.activationPaymentMethod] ?? info.activationPaymentMethod}` : "") +
                (info.activationPaymentRef ? ` · ${info.activationPaymentRef}` : "")}
            {state === "WAIVED" && (info.activationNote ?? "Frais de mise en service offerts.")}
            {state === "DUE" &&
              `Frais uniques de ${formatFcfa(info.activationPrice || ACTIVATION_FEE)} (création du portail, marque, sous-domaine, formation) — payés une seule fois, à vie.`}
          </p>
        </div>
        {mode === "view" && (
          <div className="flex items-center gap-3">
            {state !== "PAID" && (
              <button
                onClick={() => setMode("pay")}
                className="bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold text-xs px-3 py-2 rounded-xl"
              >
                Encaisser
              </button>
            )}
            {state === "DUE" && (
              <button
                disabled={busy}
                onClick={() => {
                  const note = window.prompt("Offrir la mise en service ? Motif (facultatif) :");
                  if (note !== null) save({ status: "WAIVED", note: note || "Mise en service offerte." });
                }}
                className="text-xs font-semibold text-blue-400 hover:text-blue-300 disabled:opacity-40"
              >
                Offrir
              </button>
            )}
            {state !== "DUE" && (
              <button
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Repasser la mise en service en « à encaisser » ?")) save({ status: "DUE" });
                }}
                className="text-xs font-semibold text-gray-500 hover:text-red-400 disabled:opacity-40"
              >
                Annuler
              </button>
            )}
          </div>
        )}
      </div>

      {mode === "pay" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save({ status: "PAID", amount, paymentMethod: method, paymentRef: ref, paidAt: new Date(paidAt).toISOString() });
          }}
          className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={input} />
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className={input} />
          <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Référence" className={input} />
          <div className="col-span-2 sm:col-span-4 flex gap-3">
            <button
              type="button"
              onClick={() => setMode("view")}
              className="px-4 py-2 rounded-xl bg-gray-700 text-gray-300 text-sm hover:bg-gray-600"
            >
              Fermer
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-amber-500 text-gray-900 text-sm font-semibold hover:bg-amber-400 disabled:opacity-50"
            >
              {busy ? "Enregistrement…" : "Enregistrer l'encaissement"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-3 text-xs text-red-300 bg-red-500/10 border border-red-500/30 px-3 py-2 rounded-xl">
          {error}
        </p>
      )}
    </div>
  );
}
