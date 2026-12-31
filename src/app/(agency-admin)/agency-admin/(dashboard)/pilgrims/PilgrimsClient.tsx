"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import Pagination, { usePagination } from "@/components/ui/Pagination";
import AddPilgrimModal from "./AddPilgrimModal";
import ResetPasswordModal from "./ResetPasswordModal";
import { normalizeProgram } from "@/lib/offer-program";
import { effectiveFlight, flightKind } from "@/lib/flights";
import {
  FLIGHT_OPTIONS,
  GENDER_OPTIONS,
  PAYMENT_OPTIONS,
  countBy,
  matchFlight,
  matchGender,
  matchPayment,
  type FlightFilter,
  type GenderFilter,
  type PaymentFilter,
} from "@/lib/pilgrim-filters";

// ─── Types ────────────────────────────────────────────────────────────────────

export type SerializedOffer = {
  id: string;
  tenantId: string;
  slug: string;
  type: string;
  titleFr: string;
  titleEn: string | null;
  titleAr: string | null;
  descFr: string;
  descEn: string | null;
  descAr: string | null;
  departureDate: string | null;
  returnDate: string | null;
  priceBaby: number | null;
  priceChild: number | null;
  priceAdult: number;
  priceCouple: number | null;
  currency: string;
  provisional: boolean;
  active: boolean;
  data: unknown;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
};

export type SerializedPaymentRecord = {
  id: string;
  amount: number;
  type: string;
  status: string;
  paidAt: string;
};

export type SerializedReservation = {
  id: string;
  tenantId: string;
  userId: string | null;
  offerId: string;
  category: string;
  status: string;
  deposit: number | null;
  totalAmount: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  offer: SerializedOffer;
  payments: SerializedPaymentRecord[];
  outboundFlightId?: string | null;
  returnFlightId?: string | null;
  // Apporteur d'affaires (voir src/lib/partners.ts)
  partnerId?: string | null;
  commissionType?: string | null;
  commissionValue?: number | null;
  commissionManual?: number | null;
};

export type SerializedPilgrim = {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  phone: string | null;
  password: string;
  role: string;
  permissions: string[];
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  gender: string | null;
  birthDate: string | null;
  city: string | null;
  country: string | null;
  address: string | null;
  profession: string | null;
  photoUrl: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  hasPassport: boolean;
  hasCni: boolean;
  pilgrimStatus: string;
  /** true = mot de passe provisoire, changement imposé à la 1re connexion. */
  mustChangePassword?: boolean;
  reservations: SerializedReservation[];
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const AVATAR_COLORS = [
  "var(--brand)",
  "#1e40af",
  "#7c3aed",
  "#c2410c",
  "#be185d",
  "#0e7490",
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?";
  return ((parts[0][0] ?? "") + (parts[parts.length - 1][0] ?? "")).toUpperCase();
}

function getAge(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const today = new Date();
  const birth = new Date(birthDate);
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

function formatPrice(amount: number, currency: string): string {
  return new Intl.NumberFormat("fr-FR").format(amount) + " " + currency;
}

const STATUS_MAP: Record<string, { label: string; className: string }> = {
  NOUVEAU:     { label: "Nouveau",     className: "text-gray-400" },
  EN_COURS:    { label: "En cours",    className: "text-orange-500" },
  COMPLET:     { label: "Complet",     className: "text-blue-600" },
  VISA_DEPOSE: { label: "Visa déposé", className: "text-purple-600 font-semibold" },
  VISA_OK:     { label: "Visa obtenu", className: "text-primary font-semibold" },
  PARTI:       { label: "En voyage",   className: "text-cyan-600 font-semibold" },
  RETOUR:      { label: "Retour",      className: "text-emerald-600" },
  CANCELLED:   { label: "Annulé",      className: "text-red-400" },
  PENDING:     { label: "Nouveau",     className: "text-gray-400" },
  INCOMPLETE:  { label: "En cours",    className: "text-orange-500" },
  REGISTERED:  { label: "Complet",     className: "text-blue-600" },
};

function getPilgrimStatusDisplay(status: string) {
  return STATUS_MAP[status] ?? { label: status, className: "text-gray-400" };
}

// ─── Payment status ────────────────────────────────────────────────────────────

type PaymentStatus = "paid" | "partial" | "none";

function getPaymentStatus(reservation: SerializedReservation | null): PaymentStatus {
  if (!reservation) return "none";
  const total = reservation.totalAmount ?? 0;

  // Utilise la somme réelle des Payment si disponible, sinon fallback sur deposit
  const payments = reservation.payments ?? [];
  const actualPaid = payments.length > 0
    ? payments.reduce((sum, p) => {
        if (p.status !== "COMPLETED") return sum;
        return p.type === "REFUND" ? sum - p.amount : sum + p.amount;
      }, 0)
    : (reservation.deposit ?? 0);

  if (total > 0 && actualPaid >= total) return "paid";
  if (actualPaid > 0)                   return "partial";
  return "none";
}

const PAYMENT_ROW: Record<PaymentStatus, string> = {
  paid:    "bg-green-50  border-l-4 border-l-green-500  hover:bg-green-100/60",
  partial: "bg-orange-50 border-l-4 border-l-orange-400 hover:bg-orange-100/60",
  none:    "bg-white     border-l-4 border-l-transparent hover:bg-gray-50/60",
};

/** Types des vols effectifs du pèlerin (sa dernière réservation). */
function getFlightKinds(reservation: SerializedReservation | null): ("CHARTER" | "REGULAR")[] {
  if (!reservation) return [];
  const flights = normalizeProgram(reservation.offer.data).flights ?? [];
  const kinds = new Set<"CHARTER" | "REGULAR">();
  for (const dir of ["OUTBOUND", "RETURN"] as const) {
    const f = effectiveFlight(flights, reservation, dir);
    if (f) kinds.add(flightKind(f));
  }
  return [...kinds];
}

// ─── Component ────────────────────────────────────────────────────────────────

/** Quota de la saison affichée (abonnement de l'agence). */
export interface PilgrimQuota {
  used: number;
  /** null = illimité (ou agence pas encore régularisée). */
  limit: number | null;
  /** Période de l'abonnement concerné (« du … au … »). */
  period: string | null;
  /** Raison du blocage des ajouts, null si l'ajout est possible. */
  blockedReason: string | null;
}

interface PilgrimsClientProps {
  pilgrims: SerializedPilgrim[];
  offers: SerializedOffer[];
  selectedYear: number;
  tenantSlug: string;
  quota: PilgrimQuota;
}

export default function PilgrimsClient({
  pilgrims,
  offers,
  quota,
}: PilgrimsClientProps) {
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [showModal, setShowModal] = useState(false);
  const [resetTarget, setResetTarget] = useState<SerializedPilgrim | null>(null);
  const [editPilgrim, setEditPilgrim] = useState<SerializedPilgrim | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SerializedPilgrim | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("ALL");
  const [genderFilter, setGenderFilter] = useState<GenderFilter>("ALL");
  const [flightFilter, setFlightFilter] = useState<FlightFilter>("ALL");

  // Paiement et vols calculés une fois par pèlerin (filtres + compteurs)
  const derived = useMemo(
    () =>
      new Map(
        pilgrims.map((p) => {
          const r = p.reservations[0] ?? null;
          return [p.id, { payment: getPaymentStatus(r), flights: getFlightKinds(r) }] as const;
        })
      ),
    [pilgrims]
  );
  const hasFlights = useMemo(() => [...derived.values()].some((d) => d.flights.length > 0), [derived]);

  const today = new Date();
  const dateLabel = today.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Recherche + statut : base commune de la liste et des compteurs
  const searched = useMemo(() => {
    return pilgrims.filter((p) => {
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.city ?? "").toLowerCase().includes(q) ||
        (p.phone ?? "").toLowerCase().includes(q) ||
        (p.country ?? "").toLowerCase().includes(q);
      const normalizedStatus = p.pilgrimStatus === "PENDING" ? "NOUVEAU"
        : p.pilgrimStatus === "INCOMPLETE" ? "EN_COURS"
        : p.pilgrimStatus === "REGISTERED" ? "COMPLET"
        : p.pilgrimStatus;
      const matchStatus = statusFilter === "ALL" || normalizedStatus === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [pilgrims, search, statusFilter]);

  const filtered = useMemo(
    () =>
      searched.filter((p) => {
        const d = derived.get(p.id)!;
        return (
          matchPayment(paymentFilter, d.payment) &&
          matchGender(genderFilter, p.gender) &&
          matchFlight(flightFilter, d.flights)
        );
      }),
    [searched, derived, paymentFilter, genderFilter, flightFilter]
  );

  const hasFilter =
    !!search || statusFilter !== "ALL" || paymentFilter !== "ALL" || genderFilter !== "ALL" || flightFilter !== "ALL";
  function resetFilters() {
    setSearch("");
    setStatusFilter("ALL");
    setPaymentFilter("ALL");
    setGenderFilter("ALL");
    setFlightFilter("ALL");
  }

  // Chaque compteur ignore SON filtre et respecte les autres : « Hommes » actif
  // laisse « Femmes » à sa vraie valeur (ce qu'on obtiendrait en cliquant dessus).
  const counts = useMemo(() => {
    const paymentOf = (p: SerializedPilgrim) => derived.get(p.id)!.payment;
    const flightsOf = (p: SerializedPilgrim) => derived.get(p.id)!.flights;
    const forGender = searched.filter(
      (p) => matchPayment(paymentFilter, paymentOf(p)) && matchFlight(flightFilter, flightsOf(p))
    );
    const forPayment = searched.filter(
      (p) => matchGender(genderFilter, p.gender) && matchFlight(flightFilter, flightsOf(p))
    );
    const forFlight = searched.filter(
      (p) => matchGender(genderFilter, p.gender) && matchPayment(paymentFilter, paymentOf(p))
    );
    const genders = countBy(forGender, (p) => p.gender, paymentOf);
    const payments = countBy(forPayment, (p) => p.gender, paymentOf);
    return {
      total: filtered.length,
      M: genders.M,
      F: genders.F,
      UNKNOWN: genders.UNKNOWN,
      paid: payments.paid,
      unpaid: payments.unpaid,
      charter: forFlight.filter((p) => flightsOf(p).includes("CHARTER")).length,
      regular: forFlight.filter((p) => flightsOf(p).includes("REGULAR")).length,
    };
  }, [searched, filtered, derived, paymentFilter, genderFilter, flightFilter]);

  // Pagination intelligente : aucun paginateur tant que tout tient sur une page,
  // retour automatique en page 1 dès que la recherche ou un filtre change.
  const pagination = usePagination(
    filtered,
    `${search}|${statusFilter}|${paymentFilter}|${genderFilter}|${flightFilter}`
  );

  function openAddModal() {
    if (quota.blockedReason) return;
    setEditPilgrim(null);
    setShowModal(true);
  }

  function openEditModal(p: SerializedPilgrim) {
    setEditPilgrim(p);
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setEditPilgrim(null);
  }

  function onSaved() {
    closeModal();
    router.refresh();
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await fetch(`/api/agency-admin/pilgrims/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setDeleteError(data.error ?? "Erreur lors de la suppression");
        return;
      }
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setDeleteError("Erreur réseau");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5 w-full">
      <QuotaBar quota={quota} />

      {/* ── Toolbar ── */}
      <div className="flex items-center gap-3 flex-wrap">
        {/* Search */}
        <div className="relative flex-1 min-w-[260px]">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            placeholder="Rechercher par nom, ville, téléphone, pays..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-xl bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary placeholder:text-gray-300 transition"
          />
        </div>

        {/* Status filter */}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="py-2 px-3 text-sm border border-gray-200 rounded-xl bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary text-gray-600 cursor-pointer transition"
        >
          <option value="ALL">Tous les statuts</option>
          <option value="NOUVEAU">Nouveau</option>
          <option value="EN_COURS">En cours</option>
          <option value="COMPLET">Complet</option>
          <option value="VISA_DEPOSE">Visa déposé</option>
          <option value="VISA_OK">Visa obtenu</option>
          <option value="PARTI">En voyage</option>
          <option value="RETOUR">Retour</option>
          <option value="CANCELLED">Annulé</option>
        </select>

        {/* Payment filter */}
        <FilterSelect value={paymentFilter} onChange={setPaymentFilter} options={PAYMENT_OPTIONS} />

        {/* Gender filter */}
        <FilterSelect value={genderFilter} onChange={setGenderFilter} options={GENDER_OPTIONS} />

        {/* Flight type filter (dès qu'un voyage a des vols renseignés) */}
        {hasFlights && (
          <FilterSelect value={flightFilter} onChange={setFlightFilter} options={FLIGHT_OPTIONS} />
        )}

        {/* Add button */}
        <button
          onClick={openAddModal}
          disabled={!!quota.blockedReason}
          title={quota.blockedReason ?? undefined}
          className="flex items-center gap-2 bg-primary hover:bg-primary-dark text-white text-sm font-semibold px-4 py-2 rounded-xl shadow-sm transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Ajouter un Pèlerin
        </button>
      </div>

      {/* ── Compteurs (cliquables = filtre direct) ── */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-bold text-gray-800 mr-1">
          {counts.total} pèlerin{counts.total > 1 ? "s" : ""}
        </span>
        <CountChip label="Hommes" value={counts.M} active={genderFilter === "M"} onClick={() => setGenderFilter(genderFilter === "M" ? "ALL" : "M")} tone="blue" />
        <CountChip label="Femmes" value={counts.F} active={genderFilter === "F"} onClick={() => setGenderFilter(genderFilter === "F" ? "ALL" : "F")} tone="pink" />
        {counts.UNKNOWN > 0 && (
          <CountChip label="Sexe non renseigné" value={counts.UNKNOWN} active={genderFilter === "UNKNOWN"} onClick={() => setGenderFilter(genderFilter === "UNKNOWN" ? "ALL" : "UNKNOWN")} tone="gray" />
        )}
        <span className="w-px h-5 bg-gray-200 mx-1" />
        <CountChip label="Soldés" value={counts.paid} active={paymentFilter === "paid"} onClick={() => setPaymentFilter(paymentFilter === "paid" ? "ALL" : "paid")} tone="green" />
        <CountChip label="Impayés" value={counts.unpaid} active={paymentFilter === "unpaid"} onClick={() => setPaymentFilter(paymentFilter === "unpaid" ? "ALL" : "unpaid")} tone="orange" />
        {hasFlights && (
          <>
            <span className="w-px h-5 bg-gray-200 mx-1" />
            <CountChip label="Charter" value={counts.charter} active={flightFilter === "CHARTER"} onClick={() => setFlightFilter(flightFilter === "CHARTER" ? "ALL" : "CHARTER")} tone="violet" />
            <CountChip label="Régulier" value={counts.regular} active={flightFilter === "REGULAR"} onClick={() => setFlightFilter(flightFilter === "REGULAR" ? "ALL" : "REGULAR")} tone="sky" />
          </>
        )}
        {hasFilter && (
          <button onClick={resetFilters} className="ml-auto text-xs font-semibold text-primary hover:underline">
            Réinitialiser les filtres
          </button>
        )}
      </div>

      {/* ── Payment legend ── */}
      <div className="flex items-center gap-5 text-[11px] text-gray-400 px-1">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-green-500 inline-block flex-shrink-0" />
          Payé intégralement
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-orange-400 inline-block flex-shrink-0" />
          Paiement restant
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-gray-200 inline-block flex-shrink-0" />
          Non payé / Remboursement
        </span>
      </div>

      {/* ── Table ── */}
      {filtered.length === 0 ? (
        <EmptyState
          hasFilter={hasFilter}
          onAdd={openAddModal}
          addDisabled={!!quota.blockedReason}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="text-left text-[10px] font-bold uppercase tracking-wider text-gray-400 px-5 py-3">
                    Pèlerin
                  </th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-wider text-gray-400 px-3 py-3">
                    Contact & Adresse
                  </th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-wider text-gray-400 px-3 py-3">
                    Voyage Associé
                  </th>
                  <th className="text-center text-[10px] font-bold uppercase tracking-wider text-gray-400 px-3 py-3">
                    Documents Requis
                  </th>
                  <th className="text-left text-[10px] font-bold uppercase tracking-wider text-gray-400 px-3 py-3">
                    Statut
                  </th>
                  <th className="text-center text-[10px] font-bold uppercase tracking-wider text-gray-400 px-3 py-3">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {pagination.pageItems.map((pilgrim) => (
                  <PilgrimRow
                    key={pilgrim.id}
                    pilgrim={pilgrim}
                    onEdit={() => openEditModal(pilgrim)}
                    onDelete={() => { setDeleteTarget(pilgrim); setDeleteError(""); }}
                    onReset={() => setResetTarget(pilgrim)}
                    onView={() => router.push(`/agency-admin/pilgrims/${pilgrim.id}`)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer : compteurs + pagination intelligente */}
          <div className="px-5 py-3 border-t border-gray-50 flex flex-wrap items-center justify-between gap-3">
            <p className="text-gray-400 text-xs">
              {filtered.length === pilgrims.length
                ? `${pilgrims.length} pèlerin${pilgrims.length > 1 ? "s" : ""} au total`
                : `${filtered.length} pèlerin${filtered.length > 1 ? "s" : ""} sur ${pilgrims.length} · filtres actifs`}
            </p>
            <Pagination pagination={pagination} itemLabel="pèlerin" />
          </div>
        </div>
      )}

      {/* ── Add / Edit Modal ── */}
      {showModal && (
        <AddPilgrimModal
          pilgrim={editPilgrim}
          offers={offers}
          onClose={closeModal}
          onSaved={onSaved}
        />
      )}

      {/* ── Reset password (affiche le mdp provisoire une seule fois) ── */}
      {resetTarget && (
        <ResetPasswordModal
          pilgrim={resetTarget}
          onClose={() => setResetTarget(null)}
          onDone={() => { setResetTarget(null); router.refresh(); }}
        />
      )}

      {/* ── Delete Confirmation ── */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-red-100 rounded-xl flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-red-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <p className="font-bold text-gray-800 text-sm">Supprimer ce pèlerin ?</p>
                <p className="text-gray-400 text-xs mt-0.5">{deleteTarget.name}</p>
              </div>
            </div>
            <p className="text-gray-500 text-sm mb-5">
              Cette action désactivera le compte du pèlerin. Ses données seront conservées.
            </p>
            {deleteError && (
              <p className="text-red-500 text-xs mb-3 bg-red-50 px-3 py-2 rounded-lg">{deleteError}</p>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => { setDeleteTarget(null); setDeleteError(""); }}
                className="flex-1 py-2 px-4 text-sm font-medium text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50 transition"
              >
                Annuler
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 py-2 px-4 text-sm font-semibold text-white bg-red-500 hover:bg-red-600 rounded-xl transition disabled:opacity-60"
              >
                {deleting ? "Suppression..." : "Supprimer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── PilgrimRow ───────────────────────────────────────────────────────────────

function PilgrimRow({
  pilgrim,
  onEdit,
  onDelete,
  onReset,
  onView,
}: {
  pilgrim: SerializedPilgrim;
  onEdit: () => void;
  onDelete: () => void;
  onReset: () => void;
  onView: () => void;
}) {
  const avatarColor = getAvatarColor(pilgrim.name);
  const initials = getInitials(pilgrim.name);
  const age = getAge(pilgrim.birthDate);
  const statusDisplay = getPilgrimStatusDisplay(pilgrim.pilgrimStatus);
  const latestReservation = pilgrim.reservations[0] ?? null;
  const paymentStatus = getPaymentStatus(latestReservation);

  const genderLabel =
    pilgrim.gender === "M" || pilgrim.gender === "Masculin"
      ? "Homme"
      : pilgrim.gender === "F" || pilgrim.gender === "Féminin"
      ? "Femme"
      : null;

  return (
    <tr className={`${PAYMENT_ROW[paymentStatus]} transition group`}>
      {/* PÈLERIN */}
      <td className="px-5 py-4">
        <div className="flex items-center gap-3">
          {/* Avatar */}
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0 shadow-sm"
            style={{ backgroundColor: avatarColor }}
          >
            {pilgrim.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pilgrim.photoUrl} alt={pilgrim.name} className="w-full h-full object-cover rounded-full" />
            ) : (
              initials
            )}
          </div>
          <div>
            <p className="text-gray-800 font-semibold text-sm leading-tight">{pilgrim.name}</p>
            <p className="text-gray-400 text-[11px] mt-0.5">
              {[genderLabel, age !== null ? `${age} ans` : null].filter(Boolean).join(" · ") || "—"}
            </p>
            {pilgrim.mustChangePassword && (
              <span
                title="Mot de passe provisoire : le pèlerin devra le changer à sa prochaine connexion"
                className="inline-block mt-1 text-[9px] font-bold uppercase tracking-wide bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded"
              >
                MDP provisoire
              </span>
            )}
          </div>
        </div>
      </td>

      {/* CONTACT & ADRESSE */}
      <td className="px-3 py-4">
        <p className="text-gray-700 text-sm font-medium">{pilgrim.phone ?? "—"}</p>
        <p className="text-gray-400 text-[11px] mt-0.5">
          {[pilgrim.city, pilgrim.country].filter(Boolean).join(", ") || "—"}
        </p>
      </td>

      {/* VOYAGE */}
      <td className="px-3 py-4">
        {latestReservation ? (
          <div>
            <p className="text-gray-700 text-sm font-medium leading-tight">
              {latestReservation.offer.titleFr}
            </p>
            <p className="text-gray-400 text-[11px] mt-0.5">
              Forfait: {formatPrice(latestReservation.offer.priceAdult, latestReservation.offer.currency)}
            </p>
            {(() => {
              const pmts = latestReservation.payments ?? [];
              const paid = pmts.length > 0
                ? pmts.reduce((s, p) => p.status === "COMPLETED" && p.type !== "REFUND" ? s + p.amount : s, 0)
                : (latestReservation.deposit ?? 0);
              const total = latestReservation.totalAmount ?? 0;
              const currency = latestReservation.offer.currency;
              if (paymentStatus === "paid") return (
                <p className="text-[11px] mt-0.5 font-semibold text-green-600">
                  ✓ Soldé — {formatPrice(paid, currency)}
                </p>
              );
              if (paymentStatus === "partial" && total > 0) return (
                <p className="text-[11px] mt-0.5 font-semibold text-orange-500">
                  Versé {formatPrice(paid, currency)} · Reste {formatPrice(Math.max(0, total - paid), currency)}
                </p>
              );
              return null;
            })()}
          </div>
        ) : (
          <span className="text-gray-300 text-sm">—</span>
        )}
      </td>

      {/* DOCUMENTS */}
      <td className="px-3 py-4">
        <div className="flex items-center justify-center gap-1.5 flex-wrap">
          <DocBadge label="PASS" active={pilgrim.hasPassport} />
          <DocBadge label="CNI"  active={pilgrim.hasCni} optional />
        </div>
      </td>

      {/* STATUT */}
      <td className="px-3 py-4">
        <span className={`text-sm font-medium ${statusDisplay.className}`}>
          {statusDisplay.label}
        </span>
      </td>

      {/* ACTIONS */}
      <td className="px-3 py-4">
        <div className="flex items-center justify-center gap-1">
          {/* Document (placeholder) */}
          <ActionBtn title="Documents" color="text-gray-400">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </ActionBtn>

          {/* Print (placeholder) */}
          <ActionBtn title="Imprimer" color="text-gray-400">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
          </ActionBtn>

          {/* Check (placeholder) */}
          <ActionBtn title="Valider" color="text-gray-400">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </ActionBtn>

          {/* View detail */}
          <button
            onClick={onView}
            title="Voir le dossier"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-blue-500 hover:bg-blue-50 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
          </button>

          {/* Edit */}
          <button
            onClick={onEdit}
            title="Modifier"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-primary hover:bg-primary/10 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>

          {/* Réinitialiser le mot de passe */}
          <button
            onClick={onReset}
            title="Réinitialiser le mot de passe"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-amber-500 hover:bg-amber-50 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
            </svg>
          </button>

          {/* Delete */}
          <button
            onClick={onDelete}
            title="Supprimer"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-red-400 hover:bg-red-50 transition"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </td>
    </tr>
  );
}

function ActionBtn({
  title,
  color,
  children,
}: {
  title: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <button
      title={title}
      className={`w-7 h-7 rounded-lg flex items-center justify-center ${color} hover:bg-gray-100 transition`}
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
        {children}
      </svg>
    </button>
  );
}

function DocBadge({
  label,
  active,
  optional = false,
}: {
  label: string;
  active: boolean;
  /** Document facultatif (ex. CNI) : affiché en pointillés, jamais « manquant ». */
  optional?: boolean;
}) {
  return (
    <span
      title={optional ? `${label} — document facultatif` : label}
      className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
        active
          ? "bg-primary text-white"
          : optional
            ? "bg-gray-50 text-gray-300 border border-dashed border-gray-200"
            : "bg-gray-100 text-gray-400"
      }`}
    >
      {label}
    </span>
  );
}

// ─── EmptyState ───────────────────────────────────────────────────────────────

function EmptyState({
  hasFilter,
  onAdd,
  addDisabled,
}: {
  hasFilter: boolean;
  onAdd: () => void;
  addDisabled: boolean;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm py-20 flex flex-col items-center justify-center gap-4">
      <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center">
        <svg className="w-8 h-8 text-primary/60" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      </div>
      <div className="text-center">
        <p className="text-gray-700 font-semibold text-base">
          {hasFilter ? "Aucun pèlerin ne correspond à votre recherche" : "Aucun pèlerin enregistré"}
        </p>
        <p className="text-gray-400 text-sm mt-1">
          {hasFilter
            ? "Essayez de modifier vos critères de recherche"
            : "Commencez par ajouter votre premier pèlerin"}
        </p>
      </div>
      {!hasFilter && !addDisabled && (
        <button
          onClick={onAdd}
          className="flex items-center gap-2 bg-primary hover:bg-primary-dark text-white text-sm font-semibold px-5 py-2.5 rounded-xl shadow-sm transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Ajouter un Pèlerin
        </button>
      )}
    </div>
  );
}

// ─── Quota de l'abonnement ───────────────────────────────────────────────────────

function QuotaBar({ quota }: { quota: PilgrimQuota }) {
  if (quota.limit === null && !quota.blockedReason) return null;

  const pct = quota.limit ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 100;
  const tone = quota.blockedReason
    ? "border-red-200 bg-red-50"
    : pct >= 80
      ? "border-amber-200 bg-amber-50"
      : "border-gray-100 bg-white";

  return (
    <div className={`rounded-2xl border shadow-sm px-5 py-3 flex flex-wrap items-center gap-x-5 gap-y-2 ${tone}`}>
      {quota.limit !== null && (
        <div className="flex items-center gap-3 min-w-[240px] flex-1">
          <span className="text-sm font-bold text-gray-800 whitespace-nowrap">
            {quota.used} / {quota.limit} pèlerins
          </span>
          <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-primary"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          {quota.period && (
            <span className="text-xs text-gray-500 whitespace-nowrap">Abonnement {quota.period}</span>
          )}
        </div>
      )}
      {quota.blockedReason && <p className="text-sm text-red-700 w-full">{quota.blockedReason}</p>}
    </div>
  );
}

// ─── Filtres : sélecteur + compteur cliquable ─────────────────────────────────

function FilterSelect<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={`py-2 px-3 text-sm border rounded-xl bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary cursor-pointer transition ${
        value === "ALL" ? "border-gray-200 text-gray-600" : "border-primary text-primary font-semibold"
      }`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

const CHIP_TONES: Record<string, string> = {
  blue: "bg-blue-50 text-blue-700 border-blue-200",
  pink: "bg-pink-50 text-pink-700 border-pink-200",
  gray: "bg-gray-50 text-gray-600 border-gray-200",
  green: "bg-green-50 text-green-700 border-green-200",
  orange: "bg-orange-50 text-orange-700 border-orange-200",
  violet: "bg-violet-50 text-violet-700 border-violet-200",
  sky: "bg-sky-50 text-sky-700 border-sky-200",
};

function CountChip({
  label,
  value,
  active,
  onClick,
  tone,
}: {
  label: string;
  value: number;
  active: boolean;
  onClick: () => void;
  tone: keyof typeof CHIP_TONES;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={active ? "Retirer ce filtre" : `Afficher uniquement : ${label.toLowerCase()}`}
      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border transition ${
        CHIP_TONES[tone]
      } ${active ? "ring-2 ring-offset-1 ring-current" : "hover:brightness-95"}`}
    >
      <span className="font-black">{value}</span> {label}
    </button>
  );
}
