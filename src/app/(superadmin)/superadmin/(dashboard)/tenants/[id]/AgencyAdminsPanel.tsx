"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type AgencyAdmin = {
  id: string;
  name: string;
  email: string;
  lastLoginAt: string | null;
  mustChangePassword: boolean;
};

function fmtDate(iso: string | null) {
  if (!iso) return "Jamais connecté";
  return `Dernière connexion : ${new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })}`;
}

/**
 * Administrateurs de l'agence + réinitialisation de leur mot de passe.
 * L'ancien mot de passe cesse de fonctionner dès la validation : d'où l'étape
 * de confirmation, puis le provisoire affiché une seule fois.
 */
export default function AgencyAdminsPanel({
  tenantId,
  admins,
}: {
  tenantId: string;
  admins: AgencyAdmin[];
}) {
  const router = useRouter();
  const [target, setTarget] = useState<AgencyAdmin | null>(null);

  return (
    <div className="bg-gray-800 border border-gray-700 rounded-2xl">
      <div className="px-5 py-4 border-b border-gray-700">
        <h2 className="text-white font-semibold text-sm">Administrateurs de l&apos;agence</h2>
        <p className="text-gray-400 text-xs mt-1">
          En cas de mot de passe perdu : générez ou saisissez un mot de passe provisoire, à transmettre à
          l&apos;administrateur.
        </p>
      </div>

      {admins.length === 0 ? (
        <p className="text-gray-500 text-sm text-center py-8">Aucun administrateur actif pour cette agence.</p>
      ) : (
        <div className="divide-y divide-gray-700/40">
          {admins.map((a) => (
            <div key={a.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-white text-sm font-medium">{a.name}</p>
                <p className="text-gray-400 text-xs break-all">{a.email}</p>
                <p className="text-gray-500 text-[11px] mt-0.5">
                  {fmtDate(a.lastLoginAt)}
                  {a.mustChangePassword && (
                    <span className="text-amber-400"> · Mot de passe provisoire à changer</span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTarget(a)}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300 border border-amber-500/30 hover:bg-amber-500/10 px-3 py-1.5 rounded-lg transition-colors"
              >
                Réinitialiser le mot de passe
              </button>
            </div>
          ))}
        </div>
      )}

      {target && (
        <ResetModal
          tenantId={tenantId}
          admin={target}
          onClose={(changed) => {
            setTarget(null);
            if (changed) router.refresh();
          }}
        />
      )}
    </div>
  );
}

function ResetModal({
  tenantId,
  admin,
  onClose,
}: {
  tenantId: string;
  admin: AgencyAdmin;
  onClose: (changed: boolean) => void;
}) {
  const [useCustom, setUseCustom] = useState(false);
  const [custom, setCustom] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function reset() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/superadmin/tenants/${tenantId}/admins/${admin.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(useCustom ? { password: custom } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : `Erreur HTTP ${res.status}`);
        return;
      }
      setTempPassword(data.tempPassword);
    } catch {
      setError("Erreur réseau : vérifiez votre connexion avant de réessayer.");
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!tempPassword) return;
    try {
      await navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copie impossible : notez le mot de passe manuellement.");
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 w-full max-w-md shadow-2xl">
        {tempPassword ? (
          <>
            <h3 className="text-white font-bold text-lg mb-1">Mot de passe réinitialisé</h3>
            <p className="text-gray-300 text-sm mb-4">
              Transmettez ces identifiants à {admin.name}. Le mot de passe ne s&apos;affichera{" "}
              <strong className="text-white">qu&apos;une seule fois</strong>.
            </p>

            <p className="text-gray-400 text-xs font-semibold mb-1.5">Identifiant</p>
            <p className="text-white text-sm font-mono bg-gray-900 border border-gray-700 rounded-xl px-3 py-2.5 mb-3 break-all">
              {admin.email}
            </p>

            <p className="text-gray-400 text-xs font-semibold mb-1.5">
              {useCustom ? "Mot de passe saisi" : "Mot de passe provisoire"}
            </p>
            <div className="flex items-center gap-2 bg-gray-900 border border-gray-700 rounded-xl px-3 py-2.5 mb-3">
              <code className="flex-1 text-white text-sm font-mono font-bold select-all break-all">{tempPassword}</code>
              <button
                type="button"
                onClick={copy}
                className={`text-xs font-semibold px-3 py-1.5 rounded-lg flex-shrink-0 transition-colors ${
                  copied ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400 hover:bg-amber-500/25"
                }`}
              >
                {copied ? "Copié ✓" : "Copier"}
              </button>
            </div>

            <p className="text-xs text-gray-400 mb-4">
              L&apos;administrateur devra choisir un nouveau mot de passe à sa prochaine connexion.
            </p>
            {error && <p role="alert" className="text-xs text-red-300 mb-3">{error}</p>}

            <button
              type="button"
              onClick={() => onClose(true)}
              className="w-full py-2.5 rounded-xl bg-amber-500 text-gray-900 text-sm font-semibold hover:bg-amber-400 transition-colors"
            >
              J&apos;ai noté, fermer
            </button>
          </>
        ) : (
          <>
            <h3 className="text-white font-bold text-lg mb-1">Réinitialiser le mot de passe ?</h3>
            <p className="text-gray-300 text-sm mb-4">
              Le mot de passe actuel de <strong className="text-white">{admin.name}</strong> ({admin.email}) cessera
              immédiatement de fonctionner et ses sessions ouvertes seront déconnectées.
            </p>

            <div className="space-y-2 mb-4">
              <label className="flex items-start gap-2.5 rounded-xl border border-gray-600 px-3 py-2.5 cursor-pointer hover:bg-gray-700/40 transition-colors">
                <input
                  type="radio"
                  name="reset-mode"
                  checked={!useCustom}
                  onChange={() => setUseCustom(false)}
                  className="mt-0.5 accent-amber-500"
                />
                <span className="text-sm text-gray-200">
                  <strong>Générer un mot de passe</strong>
                  <span className="block text-[11px] text-gray-400">Recommandé : affiché à l&apos;étape suivante.</span>
                </span>
              </label>
              <label className="flex items-start gap-2.5 rounded-xl border border-gray-600 px-3 py-2.5 cursor-pointer hover:bg-gray-700/40 transition-colors">
                <input
                  type="radio"
                  name="reset-mode"
                  checked={useCustom}
                  onChange={() => setUseCustom(true)}
                  className="mt-0.5 accent-amber-500"
                />
                <span className="text-sm text-gray-200">
                  <strong>Saisir le mot de passe</strong>
                  <span className="block text-[11px] text-gray-400">8 caractères minimum.</span>
                </span>
              </label>
              {useCustom && (
                <input
                  type="text"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  placeholder="Nouveau mot de passe (8 caractères min.)"
                  autoComplete="off"
                  autoFocus
                  className="w-full bg-gray-900 border border-gray-600 text-white text-sm rounded-xl px-3 py-2.5 placeholder-gray-500 focus:outline-none focus:border-amber-500"
                />
              )}
            </div>

            {error && (
              <p role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 px-3 py-2 rounded-xl mb-4">
                {error}
              </p>
            )}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => onClose(false)}
                className="flex-1 py-2.5 rounded-xl bg-gray-700 text-gray-300 text-sm font-medium hover:bg-gray-600 transition-colors disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={loading || (useCustom && (custom.length < 8 || !custom.trim()))}
                onClick={reset}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 text-gray-900 text-sm font-semibold hover:bg-amber-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Réinitialisation…" : "Réinitialiser"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
