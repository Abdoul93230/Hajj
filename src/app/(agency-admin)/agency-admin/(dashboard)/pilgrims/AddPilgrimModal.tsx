"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { PILGRIM_COUNTRIES } from "@/lib/countries";
import PhoneInput from "@/components/ui/PhoneInput";
import type { SerializedPilgrim, SerializedOffer } from "./PilgrimsClient";

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUT_DISPLAY: Record<string, { label: string; color: string }> = {
  NOUVEAU:     { label: "Nouveau",      color: "bg-gray-100 text-gray-500" },
  EN_COURS:    { label: "En cours",     color: "bg-orange-100 text-orange-600" },
  COMPLET:     { label: "Complet",      color: "bg-blue-100 text-blue-700" },
  VISA_DEPOSE: { label: "Visa déposé",  color: "bg-purple-100 text-purple-700" },
  PARTI:       { label: "En voyage",    color: "bg-cyan-100 text-cyan-700" },
  RETOUR:      { label: "Retour",       color: "bg-emerald-100 text-emerald-700" },
  CANCELLED:   { label: "Annulé",       color: "bg-red-100 text-red-600" },
  PENDING:     { label: "Nouveau",      color: "bg-gray-100 text-gray-500" },
  INCOMPLETE:  { label: "En cours",     color: "bg-orange-100 text-orange-600" },
  REGISTERED:  { label: "Complet",      color: "bg-blue-100 text-blue-700" },
  VISA_OK:    { label: "Visa OK",     color: "bg-green-100 text-green-700" },
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface FormData {
  name: string;
  gender: string;
  birthDate: string;
  phone: string;
  email: string;
  profession: string;
  city: string;
  country: string;
  address: string;
  emergencyName: string;
  emergencyPhone: string;
  hasPassport: boolean;
  hasCni: boolean;
  offerId: string;
  partnerId: string;
}

interface AddPilgrimModalProps {
  pilgrim: SerializedPilgrim | null;
  offers: SerializedOffer[];
  onClose: () => void;
  onSaved: () => void;
  /**
   * Ouvre l'onglet Documents du dossier pèlerin (page détail) au lieu de
   * rediriger vers la page globale /agency-admin/documents.
   * Quand non fourni (liste des pèlerins), le lien classique est conservé.
   */
  onManageDocs?: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AddPilgrimModal({
  pilgrim,
  offers,
  onClose,
  onSaved,
  onManageDocs,
}: AddPilgrimModalProps) {
  const isEdit = !!pilgrim;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(pilgrim?.photoUrl ?? null);
  const [photoFile,    setPhotoFile]    = useState<File | null>(null);
  const [uploading,    setUploading]    = useState(false);
  const [submitting,   setSubmitting]   = useState(false);
  const [error,        setError]        = useState("");
  // Identifiants affichés UNE fois après création (mot de passe provisoire).
  const [createdCreds, setCreatedCreds] = useState<{ email: string; password: string } | null>(null);
  const [copiedField,  setCopiedField]  = useState<"email" | "password" | null>(null);

  const currentOfferId = useMemo(
    () => pilgrim?.reservations?.[0]?.offerId ?? "",
    [pilgrim]
  );

  const currentPartnerId = pilgrim?.reservations?.[0]?.partnerId ?? "";

  // Apporteurs proposés à l'inscription (liste vide = bloc masqué)
  const [partnerOptions, setPartnerOptions] = useState<
    { id: string; code: string; name: string; active: boolean }[]
  >([]);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/agency-admin/partners")
      .then((r) => (r.ok ? r.json() : { partners: [] }))
      .then((d) => { if (!cancelled) setPartnerOptions(d.partners ?? []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const [form, setForm] = useState<FormData>({
    name: pilgrim?.name ?? "",
    gender: pilgrim?.gender ?? "",
    birthDate: pilgrim?.birthDate
      ? pilgrim.birthDate.substring(0, 10)
      : "",
    phone: pilgrim?.phone ?? "",
    email: pilgrim?.email?.endsWith(".nomail") ? "" : (pilgrim?.email ?? ""),
    profession: pilgrim?.profession ?? "",
    city: pilgrim?.city ?? "",
    country: pilgrim?.country ?? "",
    address: pilgrim?.address ?? "",
    emergencyName: pilgrim?.emergencyName ?? "",
    emergencyPhone: pilgrim?.emergencyPhone ?? "",
    hasPassport: pilgrim?.hasPassport ?? false,
    hasCni:      pilgrim?.hasCni      ?? false,
    offerId:     currentOfferId,
    partnerId:   currentPartnerId,
  });

  // Champs « recommandés » manquants (jamais bloquants) : ils alimentent le
  // bandeau « Dossier à compléter » et le suivi dans la liste des pèlerins.
  const missingFields = useMemo(() => {
    const missing: string[] = [];
    if (!form.phone.trim()) missing.push("téléphone");
    if (!form.city.trim()) missing.push("ville");
    if (!form.country) missing.push("pays");
    if (!form.emergencyName.trim() || !form.emergencyPhone.trim()) {
      missing.push("contact d'urgence");
    }
    return missing;
  }, [form.phone, form.city, form.country, form.emergencyName, form.emergencyPhone]);

  // Close on Escape — bloqué pendant l'affichage des identifiants : les perdre
  // en fermant obligerait à réinitialiser le mot de passe.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !createdCreds) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, createdCreds]);

  function handleField(field: keyof FormData, value: string | boolean) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setPhotoPreview(ev.target?.result as string);
    reader.readAsDataURL(file);
  }

  async function copyField(field: "email" | "password") {
    const value = field === "email" ? createdCreds?.email : createdCreds?.password;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Presse-papiers indisponible : le texte reste sélectionnable à la main.
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    // ── Champs obligatoires ──────────────────────────────────────────────────
    // Seul le NOM est indispensable en modification : un pèlerin inscrit seul
    // sur le portail public n'a que nom + email, et l'agence ne doit pas être
    // bloquée pour corriger un nom, un statut ou un voyage.
    // À la CRÉATION on demande en plus le téléphone (c'est la donnée dont
    // l'agence a besoin pour joindre le pèlerin). Le reste est « recommandé »
    // → bandeau « Dossier à compléter », jamais bloquant (l'API non plus).
    if (!form.name.trim()) {
      setError("Le nom complet est obligatoire.");
      return;
    }
    if (!isEdit && !form.phone.trim()) {
      setError("Le téléphone est obligatoire à la création du pèlerin.");
      return;
    }

    setSubmitting(true);

    try {
      const payload = {
        name: form.name.trim(),
        gender: form.gender || null,
        birthDate: form.birthDate || null,
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        profession: form.profession.trim() || null,
        city: form.city.trim(),
        country: form.country,
        address: form.address.trim() || null,
        emergencyName: form.emergencyName.trim(),
        emergencyPhone: form.emergencyPhone.trim(),
        // pilgrimStatus : calculé automatiquement depuis les paiements
        // hasPassport / hasCni / hasVaccine : alimentés par la page Documents
      };

      const url = isEdit
        ? `/api/agency-admin/pilgrims/${pilgrim.id}`
        : "/api/agency-admin/pilgrims";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const resData = await res.json();
      if (!res.ok) {
        setError(resData.error ?? "Une erreur est survenue. Veuillez réessayer.");
        return;
      }

      const savedPilgrim = resData.pilgrim;
      const pilgrimId = isEdit ? pilgrim!.id : savedPilgrim?.id;

      // Upload « Photo d'identité » si sélectionnée — MÊME CHAMP que la page
      // Documents : on crée/remplace le document PHOTO (type=PHOTO), qui
      // alimente ensuite l'avatar partout via syncPilgrimFlags → user.photoUrl.
      if (photoFile && pilgrimId) {
        setUploading(true);
        const fd = new FormData();
        fd.append("file", photoFile);
        fd.append("userId", pilgrimId);
        fd.append("type", "PHOTO");
        // Déposé par l'agence elle-même : considéré validé
        fd.append("status", "VALID");
        const upRes = await fetch("/api/agency-admin/documents/upload", { method: "POST", body: fd });
        setUploading(false);
        if (!upRes.ok) {
          setError("Pèlerin sauvegardé mais erreur d'upload de la photo.");
          setSubmitting(false);
          return;
        }
      }

      // Gérer l'assignation voyage
      const offerId = form.offerId;

      if (offerId && pilgrimId) {
        // Assigner (ou changer) le voyage
        const rRes = await fetch("/api/agency-admin/reservations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pilgrimId,
            offerId,
            // Apporteur envoyé seulement s'il change (la commission est figée)
            ...(form.partnerId !== currentPartnerId && { partnerId: form.partnerId || null }),
          }),
        });
        if (!rRes.ok) {
          const rData = await rRes.json();
          setError(rData.error ?? "Pèlerin sauvegardé mais erreur d'assignation voyage.");
          return;
        }
      } else if (!offerId && isEdit && currentOfferId) {
        // Retrait du voyage (le pèlerin avait un voyage, on l'a vidé)
        const existingRes = pilgrim?.reservations?.[0];
        if (existingRes?.id) {
          await fetch("/api/agency-admin/reservations", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ reservationId: existingRes.id }),
          });
        }
      }

      // Création : affiche les identifiants UNE seule fois avant de fermer
      // (le mot de passe provisoire n'est jamais re-obtenable ensuite — il
      // reste le bouton « Réinitialiser » dans la liste si besoin).
      if (!isEdit && resData.tempPassword) {
        setCreatedCreds({
          email: savedPilgrim?.email ?? form.email,
          password: resData.tempPassword,
        });
        return;
      }

      onSaved();
    } catch {
      setError("Erreur réseau. Vérifiez votre connexion.");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Écran « Identifiants » — affiché UNE fois après création ────────────────
  if (createdCreds) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-7">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            </div>
            <div>
              <p className="font-bold text-gray-800 text-base">Pèlerin créé ✓</p>
              <p className="text-gray-400 text-xs mt-0.5">{form.name}</p>
            </div>
          </div>

          <p className="text-sm text-gray-500 leading-relaxed mb-4">
            Voici les identifiants de connexion du pèlerin. Ils ne s&apos;affichent{" "}
            <strong>qu&apos;une seule fois</strong> — transmettez-les lui maintenant :
          </p>

          <div className="space-y-3 mb-4">
            <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                Identifiant (email)
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 text-sm font-semibold text-gray-800 select-all break-all">
                  {createdCreds.email}
                </code>
                <button
                  type="button"
                  onClick={() => copyField("email")}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition flex-shrink-0 ${
                    copiedField === "email"
                      ? "bg-green-100 text-green-700"
                      : "bg-primary/10 text-primary hover:bg-primary/20"
                  }`}
                >
                  {copiedField === "email" ? "Copié ✓" : "Copier"}
                </button>
              </div>
            </div>

            <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">
                Mot de passe provisoire
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-sm font-bold text-gray-800 select-all break-all">
                  {createdCreds.password}
                </code>
                <button
                  type="button"
                  onClick={() => copyField("password")}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition flex-shrink-0 ${
                    copiedField === "password"
                      ? "bg-green-100 text-green-700"
                      : "bg-primary/10 text-primary hover:bg-primary/20"
                  }`}
                >
                  {copiedField === "password" ? "Copié ✓" : "Copier"}
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-100 px-3 py-2 rounded-lg mb-4 leading-snug">
            Le changement de mot de passe sera <strong>imposé</strong> au pèlerin à
            sa première connexion sur son portail. En cas de perte, utilisez le
            bouton « Réinitialiser le mot de passe » dans la liste.
          </p>

          <button
            type="button"
            onClick={onSaved}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-primary hover:bg-primary/90 rounded-xl transition"
          >
            J&apos;ai transmis les identifiants — Terminer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto">
        {/* ── Header ── */}
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between px-6 py-4 border-b border-gray-100 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-primary" />
            <h3 className="font-bold text-gray-800 text-base">
              {isEdit ? "Modifier le Pèlerin" : "Enregistrer un nouveau Pèlerin"}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          {/* ── Dossier à compléter (informatif, jamais bloquant) ── */}
          {missingFields.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 mb-1">
                Dossier à compléter
              </p>
              <p className="text-xs text-amber-800 leading-snug">
                À renseigner quand vous les avez :{" "}
                <span className="font-semibold">{missingFields.join(", ")}</span>. Vous pouvez
                enregistrer dès maintenant — le pèlerin peut aussi les saisir lui-même depuis son
                portail (« Modifier mes informations »).
              </p>
            </div>
          )}

          {/* ── Photo upload ── */}
          <div
            className="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center cursor-pointer hover:border-primary/40 hover:bg-primary/[0.02] transition"
            onClick={() => fileInputRef.current?.click()}
          >
            {photoPreview ? (
              <div className="flex flex-col items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoPreview}
                  alt="Photo"
                  className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-primary/20"
                />
                <p className="text-primary text-xs font-medium">Changer la photo</p>
              </div>
            ) : (
              <>
                <svg
                  className="w-10 h-10 text-gray-300 mx-auto mb-2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2">
                  Photo d&apos;identité
                </p>
                <button
                  type="button"
                  className="text-xs font-semibold text-primary bg-primary/10 px-3 py-1.5 rounded-lg hover:bg-primary/20 transition"
                  onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                >
                  Choisir un fichier
                </button>
                <p className="text-gray-300 text-[10px] mt-2">
                  Format recommandé : JPG/PNG de face
                </p>
              </>
            )}
            <p className="text-gray-400 text-[10px] mt-3 leading-snug">
              C&apos;est le document « Photo d&apos;identité » : la même photo que sur la page
              Documents, utilisée comme avatar partout dans l&apos;espace agence.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handlePhotoChange}
            />
          </div>

          {/* ── NOM + GENRE ── */}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Nom Complet <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => handleField("name", e.target.value)}
                placeholder="Ex: El Hadji Abdoulaye Sall"
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary placeholder:text-gray-300 transition"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Genre <span className="text-gray-400 font-normal normal-case tracking-normal">(facultatif)</span>
              </label>
              <select
                value={form.gender}
                onChange={(e) => handleField("gender", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-gray-700 transition cursor-pointer"
              >
                <option value="">Sélectionner</option>
                <option value="M">Masculin</option>
                <option value="F">Féminin</option>
              </select>
            </div>
          </div>

          {/* ── DATE + TÉLÉPHONE ── */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Date de Naissance <span className="text-gray-400 font-normal normal-case tracking-normal">(facultatif)</span>
              </label>
              <input
                type="date"
                value={form.birthDate}
                onChange={(e) => handleField("birthDate", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-gray-700 transition"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Téléphone{" "}
                {isEdit ? (
                  <span className="text-gray-400 font-normal normal-case tracking-normal">(recommandé)</span>
                ) : (
                  <span className="text-red-400">*</span>
                )}
              </label>
              <PhoneInput
                value={form.phone}
                onChange={(e164) => handleField("phone", e164)}
                countryName={form.country}
                className="w-full"
              />
            </div>
          </div>

          {/* ── EMAIL + PROFESSION ── */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Email
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => handleField("email", e.target.value)}
                placeholder="email@exemple.com"
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary placeholder:text-gray-300 transition"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Profession
              </label>
              <input
                type="text"
                value={form.profession}
                onChange={(e) => handleField("profession", e.target.value)}
                placeholder="Ex: Commerçant"
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary placeholder:text-gray-300 transition"
              />
            </div>
          </div>

          {/* ── VILLE + PAYS ── */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Ville <span className="text-gray-400 font-normal normal-case tracking-normal">(recommandé)</span>
              </label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => handleField("city", e.target.value)}
                placeholder="Ex: Niamey"
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary placeholder:text-gray-300 transition"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                Pays <span className="text-gray-400 font-normal normal-case tracking-normal">(recommandé)</span>
              </label>
              <select
                value={form.country}
                onChange={(e) => handleField("country", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-gray-700 transition cursor-pointer"
              >
                <option value="">Sélectionner</option>
                {PILGRIM_COUNTRIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {/* ── ADRESSE COMPLÈTE ── */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
              Adresse Complète
            </label>
            <textarea
              value={form.address}
              onChange={(e) => handleField("address", e.target.value)}
              placeholder="Quartier, rue, BP..."
              rows={2}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary placeholder:text-gray-300 resize-none transition"
            />
          </div>

          {/* ── CONTACT D'URGENCE ── */}
          <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-orange-600 mb-3 flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              Contact d&apos;urgence (recommandé)
            </p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                  Nom du Contact
                </label>
                <input
                  type="text"
                  value={form.emergencyName}
                  onChange={(e) => handleField("emergencyName", e.target.value)}
                  placeholder="Ex: Aminata Diallo"
                  className="w-full px-3 py-2 text-sm border border-orange-200 bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-300/50 focus:border-orange-400 placeholder:text-gray-300 transition"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                  Téléphone du Contact
                </label>
                <PhoneInput
                  value={form.emergencyPhone}
                  onChange={(e164) => handleField("emergencyPhone", e164)}
                  countryName={form.country}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {/* ── VOYAGE ASSIGNÉ ── */}
          {offers.length > 0 && (
            <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-primary mb-2.5 flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3" />
                </svg>
                Voyage Assigné
              </label>
              <select
                value={form.offerId}
                onChange={(e) => handleField("offerId", e.target.value)}
                className="w-full px-3 py-2 text-sm border border-primary/20 bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-gray-700 transition cursor-pointer"
              >
                <option value="">— Aucun voyage —</option>
                {offers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.type === "HAJJ" ? "🕋" : "🌙"} {o.titleFr} — {new Intl.NumberFormat("fr-FR").format(o.priceAdult)} {o.currency}
                  </option>
                ))}
              </select>
              {form.offerId && (
                <p className="text-[11px] text-primary/60 mt-1.5 flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Une réservation confirmée sera créée automatiquement.
                </p>
              )}
              {form.offerId && partnerOptions.some((p) => p.active || p.id === currentPartnerId) && (
                <div className="mt-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">
                    Amené par (apporteur)
                  </label>
                  <select
                    value={form.partnerId}
                    onChange={(e) => handleField("partnerId", e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-gray-200 bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-gray-700 transition cursor-pointer"
                  >
                    <option value="">— Venu directement —</option>
                    {partnerOptions
                      .filter((p) => p.active || p.id === currentPartnerId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.code})
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* ── DOCUMENTS (lecture seule) + STATUT ── */}
          <div className="grid grid-cols-2 gap-5">
            {/* Documents — indicateurs alimentés par la page Documents */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-2.5 flex items-center gap-1.5">
                Documents reçus
                {isEdit && (onManageDocs ? (
                  <button
                    type="button"
                    onClick={onManageDocs}
                    className="text-primary underline underline-offset-2 font-normal normal-case tracking-normal"
                    style={{ fontSize: "10px" }}
                  >
                    (gérer →)
                  </button>
                ) : (
                  <Link
                    href="/agency-admin/documents"
                    className="text-primary underline underline-offset-2 font-normal normal-case tracking-normal"
                    style={{ fontSize: "10px" }}
                  >
                    (gérer →)
                  </Link>
                ))}
              </p>
              <div className="space-y-2">
                {[
                  { flag: form.hasPassport, label: "Passeport", short: "PASS", optional: false },
                  // CNI : facultative — simple indicateur, jamais bloquante
                  { flag: form.hasCni,      label: "CNI",       short: "CNI",  optional: true  },
                ].map(({ flag, label, short, optional }) => (
                  <div key={short} className="flex items-center gap-2.5">
                    <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 ${
                      flag ? "bg-primary border-primary" : "border-gray-200 bg-gray-50"
                    }`}>
                      {flag && (
                        <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                    <span className={`text-sm ${flag ? "text-gray-700" : "text-gray-400"}`}>
                      {label}
                      {optional && (
                        <span className="text-[9px] font-normal text-gray-300"> · facultatif</span>
                      )}
                    </span>
                    {!isEdit && !flag && (
                      <span className="text-[9px] text-gray-300 ml-auto">via Docs</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Statut — calculé automatiquement */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">Statut</p>
              {isEdit ? (
                <div className="flex flex-col gap-1.5">
                  <span className={`inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-semibold w-fit ${
                    (STATUT_DISPLAY[pilgrim!.pilgrimStatus] ?? STATUT_DISPLAY.PENDING).color
                  }`}>
                    {(STATUT_DISPLAY[pilgrim!.pilgrimStatus] ?? STATUT_DISPLAY.PENDING).label}
                  </span>
                  <p className="text-[10px] text-gray-400 leading-relaxed">
                    Calculé automatiquement depuis les paiements.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <span className="inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-semibold w-fit bg-gray-100 text-gray-500">
                    En attente
                  </span>
                  <p className="text-[10px] text-gray-400 leading-relaxed">
                    Sera mis à jour lors du premier versement.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* ── Error ── */}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl">
              {error}
            </div>
          )}

          {/* ── Footer ── */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-4 text-sm font-medium text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50 transition"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="flex-1 py-2.5 px-4 text-sm font-semibold text-white bg-primary hover:bg-primary-dark rounded-xl transition disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {(submitting || uploading) && (
                <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                </svg>
              )}
              {uploading ? "Upload photo..." : submitting ? "Enregistrement..." : isEdit ? "Enregistrer les modifications" : "Enregistrer le Pèlerin"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

