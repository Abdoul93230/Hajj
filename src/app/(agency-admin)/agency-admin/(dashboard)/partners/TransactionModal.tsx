"use client";

import { useEffect, useMemo, useState } from "react";
import { PAYMENT_METHOD_LABELS } from "@/lib/plans";
import {
  PARTNER_TX_LABELS,
  PARTNER_TX_TYPES,
  formatAmount,
  type LedgerTotals,
  type PartnerTxType,
} from "@/lib/partners";

/** Montant proposé par défaut selon l'opération et les soldes actuels. */
function suggested(type: PartnerTxType, t: LedgerTotals): number {
  if (type === "PAYOUT") return Math.max(0, t.toPay);
  if (type === "REMITTANCE") return Math.max(0, t.cashHeld);
  return Math.max(0, Math.min(t.toPay, t.cashHeld));
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function TransactionModal({
  partner,
  totals,
  initialType,
  onClose,
  onSaved,
}: {
  partner: { id: string; name: string };
  totals: LedgerTotals;
  initialType: PartnerTxType;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [type, setType] = useState<PartnerTxType>(initialType);
  const [amount, setAmount] = useState<string>(() => String(suggested(initialType, totals) || ""));
  const [occurredAt, setOccurredAt] = useState(todayIso());
  const [method, setMethod] = useState("CASH");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function pickType(next: PartnerTxType) {
    setType(next);
    setAmount(String(suggested(next, totals) || ""));
  }

  const value = Number(amount) || 0;

  // Avertissements (jamais bloquants : une avance est un choix de l'agence)
  const warning = useMemo(() => {
    if (value <= 0) return null;
    if (type === "PAYOUT" && value > Math.max(0, totals.toPay)) {
      return `C'est plus que les commissions dues (${formatAmount(Math.max(0, totals.toPay))}) : la différence sera une avance, visible sur son solde.`;
    }
    if (type === "REMITTANCE" && value > Math.max(0, totals.cashHeld)) {
      return `Il ne détient que ${formatAmount(Math.max(0, totals.cashHeld))} encaissés auprès des pèlerins. Vérifiez que tous ses encaissements sont bien enregistrés.`;
    }
    if (type === "OFFSET" && value > Math.max(0, Math.min(totals.toPay, totals.cashHeld))) {
      return "La compensation dépasse ce qui lui est dû ou ce qu'il détient : vérifiez le montant.";
    }
    return null;
  }, [type, value, totals]);

  async function uploadReceipt(file: File) {
    setUploading(true);
    setError("");
    const fd = new FormData();
    fd.append("file", file);
    if (receiptUrl) fd.append("previousUrl", receiptUrl);
    try {
      const res = await fetch("/api/agency-admin/payments/upload-receipt", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Envoi du justificatif impossible.");
      else setReceiptUrl(data.url);
    } catch {
      setError("Erreur réseau pendant l'envoi du justificatif.");
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (value <= 0) return setError("Saisissez un montant.");
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/agency-admin/partners/${partner.id}/transactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, amount: value, occurredAt, method, reference, notes, receiptUrl }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error ?? "Enregistrement impossible.");
      onSaved();
    } catch {
      setError("Erreur réseau. Vérifiez votre connexion.");
    } finally {
      setSaving(false);
    }
  }

  const input =
    "w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary";
  const label = "block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5";

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[92vh] overflow-y-auto"
      >
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-black text-gray-900">Nouvelle opération</h2>
            <p className="text-xs text-gray-400 mt-0.5">{partner.name}</p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">
            ×
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="space-y-2">
            {PARTNER_TX_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => pickType(t)}
                className={`w-full text-left rounded-xl border px-4 py-3 transition ${
                  type === t ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-gray-200 hover:bg-gray-50"
                }`}
              >
                <p className="text-sm font-semibold text-gray-800">{PARTNER_TX_LABELS[t].label}</p>
                <p className="text-xs text-gray-500 mt-0.5">{PARTNER_TX_LABELS[t].hint}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-gray-50 px-3 py-2">
              <p className="text-gray-400">Reste à lui payer</p>
              <p className={`font-bold ${totals.toPay < 0 ? "text-red-600" : "text-gray-800"}`}>{formatAmount(totals.toPay)}</p>
            </div>
            <div className="rounded-xl bg-gray-50 px-3 py-2">
              <p className="text-gray-400">Argent des pèlerins qu&apos;il détient</p>
              <p className="font-bold text-gray-800">{formatAmount(totals.cashHeld)}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Montant (FCFA)</label>
              <input type="number" min={1} step={500} value={amount} onChange={(e) => setAmount(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Date</label>
              <input type="date" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Mode</label>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
                {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>Référence</label>
              <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="N° transaction…" className={input} />
            </div>
          </div>

          {warning && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{warning}</p>
          )}

          <div>
            <label className={label}>Justificatif (facultatif)</label>
            <div className="flex items-center gap-3">
              <label className="px-3 py-2 text-sm font-semibold rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 cursor-pointer">
                {uploading ? "Envoi…" : receiptUrl ? "Remplacer" : "Joindre un fichier"}
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadReceipt(f);
                    e.target.value = "";
                  }}
                />
              </label>
              {receiptUrl && (
                <a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">
                  Voir le justificatif
                </a>
              )}
            </div>
          </div>

          <div>
            <label className={label}>Notes</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={input} />
          </div>

          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 rounded-xl hover:bg-gray-50">
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="px-5 py-2 text-sm font-semibold text-white bg-primary hover:bg-primary-dark rounded-xl disabled:opacity-60"
          >
            {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </form>
    </div>
  );
}
