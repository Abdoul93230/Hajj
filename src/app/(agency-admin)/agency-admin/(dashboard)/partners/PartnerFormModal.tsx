"use client";

import { useEffect, useState } from "react";
import PhoneInput from "@/components/ui/PhoneInput";
import {
  PARTNER_KINDS,
  PARTNER_KIND_LABELS,
  describeRule,
  type CommissionRule,
  type PartnerKind,
  type PartnerSettings,
} from "@/lib/partners";
import RuleFields from "./RuleFields";
import type { PartnerRow } from "./types";

/** Création / modification d'un apporteur. */
export default function PartnerFormModal({
  partner,
  settings,
  onClose,
  onSaved,
}: {
  partner: PartnerRow | null;
  settings: PartnerSettings;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const isEdit = !!partner;
  const [name, setName] = useState(partner?.name ?? "");
  const [phone, setPhone] = useState(partner?.phone ?? "");
  const [email, setEmail] = useState(partner?.email ?? "");
  const [city, setCity] = useState(partner?.city ?? "");
  const [kind, setKind] = useState<PartnerKind>(partner?.kind ?? "INDIVIDUAL");
  const [notes, setNotes] = useState(partner?.notes ?? "");
  const [active, setActive] = useState(partner?.active ?? true);
  const [custom, setCustom] = useState(!!partner?.rules);
  const [hajj, setHajj] = useState<CommissionRule>(partner?.rules?.HAJJ ?? settings.rules.HAJJ);
  const [umrah, setUmrah] = useState<CommissionRule>(partner?.rules?.UMRAH ?? settings.rules.UMRAH);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Le nom est requis.");
    setSaving(true);
    setError("");
    try {
      const res = await fetch(isEdit ? `/api/agency-admin/partners/${partner!.id}` : "/api/agency-admin/partners", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, phone, email, city, kind, notes, active,
          rules: custom ? { HAJJ: hajj, UMRAH: umrah } : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error ?? "Enregistrement impossible.");
      onSaved(data.partner.id);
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
        className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[92vh] overflow-y-auto"
      >
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-black text-gray-900">{isEdit ? "Modifier l'apporteur" : "Nouvel apporteur"}</h2>
            {isEdit && <p className="text-xs text-gray-400 mt-0.5">Code {partner!.code}</p>}
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">
            ×
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={label}>
                Nom complet <span className="text-red-400">*</span>
              </label>
              <input value={name} onChange={(e) => setName(e.target.value)} className={input} autoFocus />
            </div>
            <div>
              <label className={label}>Téléphone</label>
              <PhoneInput value={phone} onChange={setPhone} className="w-full" />
            </div>
            <div>
              <label className={label}>Type</label>
              <select value={kind} onChange={(e) => setKind(e.target.value as PartnerKind)} className={input}>
                {PARTNER_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {PARTNER_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label}>Ville</label>
              <input value={city} onChange={(e) => setCity(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>E-mail</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
            </div>
          </div>

          {/* Barème */}
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={custom}
                onChange={(e) => setCustom(e.target.checked)}
                className="mt-0.5 accent-[var(--brand)]"
              />
              <span>
                <span className="text-sm font-semibold text-gray-800">Barème particulier pour cet apporteur</span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {custom
                    ? "Remplace le barème de l'agence pour ses prochains pèlerins."
                    : `Barème de l'agence : Hajj ${describeRule(settings.rules.HAJJ)} · Oumra ${describeRule(settings.rules.UMRAH)}`}
                </span>
              </span>
            </label>
            {custom && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <RuleFields label="Hajj" value={hajj} onChange={setHajj} />
                <RuleFields label="Oumra" value={umrah} onChange={setUmrah} />
              </div>
            )}
            {isEdit && (
              <p className="text-[11px] text-gray-400">
                Les commissions déjà rattachées gardent leur montant. Pour en recalculer une, ouvrez le dossier du pèlerin.
              </p>
            )}
          </div>

          <div>
            <label className={label}>Notes</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={input} />
          </div>

          {isEdit && (
            <label className="flex items-center gap-2.5 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="accent-[var(--brand)]" />
              Apporteur actif (proposé lors des inscriptions)
            </label>
          )}

          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 rounded-xl hover:bg-gray-50">
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-semibold text-white bg-primary hover:bg-primary-dark rounded-xl disabled:opacity-60"
          >
            {saving ? "Enregistrement…" : isEdit ? "Enregistrer" : "Créer l'apporteur"}
          </button>
        </div>
      </form>
    </div>
  );
}
