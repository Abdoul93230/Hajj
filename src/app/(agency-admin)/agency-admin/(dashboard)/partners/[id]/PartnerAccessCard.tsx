"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type PartnerAccess = {
  /** Compte créé et actif. */
  enabled: boolean;
  lastLoginAt: string | null;
  mustChangePassword: boolean;
};

function CopyButton({ value, label = "Copier" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          /* presse-papiers indisponible */
        }
      }}
      className="px-3 py-2 text-xs font-semibold rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 whitespace-nowrap"
    >
      {done ? "Copié ✓" : label}
    </button>
  );
}

/**
 * Lien de recommandation (?ref=CODE) + accès à l'espace apporteur
 * (identifiant = code, mot de passe provisoire affiché une seule fois).
 */
export default function PartnerAccessCard({
  partnerId,
  partnerName,
  partnerPhone,
  agencyName,
  active,
  code,
  signupUrl,
  portalUrl,
  qr,
  referredCount,
  access,
  canWrite,
}: {
  partnerId: string;
  partnerName: string;
  partnerPhone: string | null;
  agencyName: string;
  active: boolean;
  code: string;
  signupUrl: string | null;
  portalUrl: string | null;
  qr: string | null;
  referredCount: number;
  access: PartnerAccess;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [creds, setCreds] = useState<{ code: string; tempPassword: string; portal: string | null } | null>(null);

  async function openAccess() {
    if (access.enabled && !confirm("Générer un nouveau mot de passe ? L'ancien ne fonctionnera plus.")) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/agency-admin/partners/${partnerId}/access`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Opération impossible.");
      setCreds(data);
    } catch {
      setError("Erreur réseau.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!confirm(`Couper l'accès de ${partnerName} à son espace ?`)) return;
    setBusy(true);
    const res = await fetch(`/api/agency-admin/partners/${partnerId}/access`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return setError("Opération impossible.");
    router.refresh();
  }

  const shareText = signupUrl ? `Inscrivez-vous pour le Hajj et la Oumra avec ${agencyName} : ${signupUrl}` : "";
  const phoneDigits = partnerPhone?.replace(/\D/g, "") ?? "";
  const credsText = creds
    ? `Votre espace apporteur ${agencyName}\nAdresse : ${creds.portal ?? "/apporteur"}\nCode : ${creds.code}\nMot de passe provisoire : ${creds.tempPassword}\n(à changer à la première connexion)`
    : "";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Lien de recommandation */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">Lien de recommandation</p>
        <p className="text-xs text-gray-500 mb-3">
          Les pèlerins qui s&apos;inscrivent sur le site avec ce lien lui sont rattachés automatiquement.
          {referredCount > 0 && (
            <span className="font-semibold text-gray-700"> {referredCount} inscrit{referredCount > 1 ? "s" : ""} via ce lien.</span>
          )}
        </p>
        {!active ? (
          <p className="text-sm text-gray-400">Apporteur inactif : son lien ne rattache plus personne.</p>
        ) : signupUrl ? (
          <div className="flex gap-4">
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex gap-2">
                <input
                  readOnly
                  value={signupUrl}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 min-w-0 px-3 py-2 text-xs border border-gray-200 rounded-xl bg-gray-50 text-gray-700"
                />
                <CopyButton value={signupUrl} />
              </div>
              <a
                href={`https://wa.me/${phoneDigits}?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block px-3 py-2 text-xs font-semibold rounded-xl bg-[#25D366] text-white hover:opacity-90"
              >
                Envoyer le lien par WhatsApp
              </a>
            </div>
            {qr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="QR code du lien" className="w-24 h-24 rounded-lg border border-gray-100 flex-shrink-0" />
            )}
          </div>
        ) : (
          <p className="text-sm text-gray-400">Adresse du site non configurée (NEXT_PUBLIC_APP_URL).</p>
        )}
      </div>

      {/* Espace apporteur */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">Espace apporteur</p>
        <p className="text-xs text-gray-500 mb-3">
          Il y voit ses pèlerins, ses commissions et ses paiements (lecture seule). Connexion avec son code{" "}
          <span className="font-semibold text-gray-700">{code}</span> et un mot de passe.
        </p>
        <p className="text-sm mb-3">
          {access.enabled ? (
            <span className="text-green-700 font-semibold">
              Accès ouvert
              <span className="font-normal text-gray-500">
                {" · "}
                {access.lastLoginAt
                  ? `dernière connexion le ${new Date(access.lastLoginAt).toLocaleDateString("fr-FR")}`
                  : "jamais connecté"}
                {access.mustChangePassword && " · mot de passe provisoire"}
              </span>
            </span>
          ) : (
            <span className="text-gray-500">Aucun accès</span>
          )}
        </p>
        {portalUrl && (
          <p className="text-xs text-gray-400 mb-3 break-all">
            Adresse : <a href={portalUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">{portalUrl}</a>
          </p>
        )}
        {canWrite && active && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={openAccess}
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-primary text-white hover:bg-primary-dark disabled:opacity-60"
            >
              {access.enabled ? "Nouveau mot de passe" : "Ouvrir son accès"}
            </button>
            {access.enabled && (
              <button
                onClick={revoke}
                disabled={busy}
                className="px-4 py-2 text-sm font-semibold rounded-xl border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-60"
              >
                Couper l&apos;accès
              </button>
            )}
          </div>
        )}
        {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      </div>

      {creds && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div>
              <h2 className="text-lg font-black text-gray-900">Identifiants de {partnerName}</h2>
              <p className="text-xs text-amber-700 mt-1">
                Le mot de passe n&apos;est affiché qu&apos;une fois. Transmettez-le à l&apos;apporteur : il devra le changer à sa
                première connexion.
              </p>
            </div>
            <div className="rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-2 text-sm">
              <Line label="Adresse" value={creds.portal ?? "/apporteur"} />
              <Line label="Code" value={creds.code} mono />
              <Line label="Mot de passe" value={creds.tempPassword} mono />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <CopyButton value={credsText} label="Copier le tout" />
              <button
                onClick={() => {
                  setCreds(null);
                  router.refresh();
                }}
                className="px-5 py-2 text-sm font-semibold text-white bg-primary rounded-xl"
              >
                J&apos;ai transmis, fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Line({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-gray-500">{label}</span>
      <span className={`font-semibold text-gray-900 break-all text-right ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}
