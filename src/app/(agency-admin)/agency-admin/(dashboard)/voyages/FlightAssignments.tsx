"use client";

import { useMemo, useState } from "react";
import type { ProgramFlight } from "@/lib/offer-program";
import {
  FLIGHT_KIND_LABEL,
  effectiveFlight,
  flightDirection,
  flightKind,
  flightLabel,
  flightsByDirection,
  seatsTaken,
  type FlightDirection,
} from "@/lib/flights";
import {
  GENDER_OPTIONS,
  PAYMENT_OPTIONS,
  countBy,
  matchGender,
  matchPayment,
  normalizeGender,
  type GenderFilter,
  type PaymentFilter,
  type PaymentState,
} from "@/lib/pilgrim-filters";

export type EnrolledPilgrim = {
  id: string;
  name: string;
  reservationId?: string;
  outboundFlightId?: string | null;
  returnFlightId?: string | null;
  ticketNumber?: string | null;
  pnr?: string | null;
  passportNumberKnown?: boolean;
  gender?: string | null;
  paymentStatus?: PaymentState;
};

type Assignment = {
  reservationId: string;
  outboundFlightId?: string | null;
  returnFlightId?: string | null;
  ticketNumber?: string;
  pnr?: string;
};

const DIRS: { key: FlightDirection; field: "outboundFlightId" | "returnFlightId"; label: string }[] = [
  { key: "OUTBOUND", field: "outboundFlightId", label: "Aller" },
  { key: "RETURN", field: "returnFlightId", label: "Retour" },
];

/**
 * Vols d'un voyage côté agence : état de chaque vol (sièges, passeports,
 * manifeste) puis affectation des pèlerins. Pensé « zéro saisie » : avec un
 * seul vol par sens, tout est automatique ; les choix n'apparaissent que s'il
 * y a plusieurs rotations, et « Répartir automatiquement » les remplit.
 */
export default function FlightAssignments({
  offerId,
  flights,
  enrolled,
  onRemove,
  removingId,
  onChanged,
}: {
  offerId: string;
  flights: ProgramFlight[];
  enrolled: EnrolledPilgrim[];
  onRemove: (reservationId: string) => void;
  removingId: string | null;
  onChanged: () => Promise<void> | void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ outboundFlightId: string; returnFlightId: string }>({
    outboundFlightId: "",
    returnFlightId: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [genderFilter, setGenderFilter] = useState<GenderFilter>("ALL");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("ALL");

  // Liste affichée et sélectionnable : « tout sélectionner » ne prend que
  // les pèlerins visibles (ex. toutes les femmes impayées → une rotation).
  const visible = useMemo(
    () =>
      enrolled.filter(
        (p) => matchGender(genderFilter, p.gender) && matchPayment(paymentFilter, p.paymentStatus ?? "none")
      ),
    [enrolled, genderFilter, paymentFilter]
  );
  // Chaque compteur ignore SON filtre et respecte l'autre (« Hommes » actif
  // laisse « F » à sa vraie valeur) — même règle que le registre.
  const counts = useMemo(() => {
    const paymentOf = (p: EnrolledPilgrim) => p.paymentStatus ?? "none";
    const genders = countBy(
      enrolled.filter((p) => matchPayment(paymentFilter, paymentOf(p))),
      (p) => p.gender,
      paymentOf
    );
    const payments = countBy(
      enrolled.filter((p) => matchGender(genderFilter, p.gender)),
      (p) => p.gender,
      paymentOf
    );
    return { total: visible.length, M: genders.M, F: genders.F, paid: payments.paid, unpaid: payments.unpaid };
  }, [enrolled, visible, genderFilter, paymentFilter]);
  const byDir = useMemo(
    () => ({
      OUTBOUND: flightsByDirection(flights, "OUTBOUND"),
      RETURN: flightsByDirection(flights, "RETURN"),
    }),
    [flights]
  );
  const taken = useMemo(() => seatsTaken(flights, enrolled), [flights, enrolled]);
  const needsChoice = DIRS.filter((d) => byDir[d.key].length > 1);
  const hasRegular = flights.some((f) => flightKind(f) === "REGULAR");

  async function save(assignments: Assignment[]) {
    if (assignments.length === 0) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/agency-admin/voyages/${offerId}/flights`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? "Erreur lors de l'enregistrement");
      else {
        setSelected(new Set());
        await onChanged();
      }
    } catch {
      setError("Erreur réseau");
    } finally {
      setSaving(false);
    }
  }

  /** Place les pèlerins sans vol dans les rotations, dans l'ordre, sans dépasser les contingents. */
  function autoDistribute(dir: (typeof DIRS)[number]) {
    const options = byDir[dir.key];
    const free: Record<string, number> = {};
    for (const f of options) free[f.id!] = f.seats ? Math.max(0, f.seats - (taken[f.id!] ?? 0)) : Infinity;
    const waiting = enrolled
      .filter((p) => p.reservationId && !effectiveFlight(flights, p, dir.key))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    const assignments: Assignment[] = [];
    for (const p of waiting) {
      const target = options.find((f) => free[f.id!] > 0);
      if (!target) break;
      free[target.id!] -= 1;
      assignments.push({ reservationId: p.reservationId!, [dir.field]: target.id! });
    }
    if (assignments.length < waiting.length) {
      setError(
        `${waiting.length - assignments.length} pèlerin(s) n'ont pas pu être placés : plus de sièges disponibles sur les vols ${dir.label.toLowerCase()}.`
      );
    }
    save(assignments);
  }

  function applyBulk() {
    const assignments = [...selected].map((reservationId) => ({
      reservationId,
      ...(bulk.outboundFlightId && { outboundFlightId: bulk.outboundFlightId }),
      ...(bulk.returnFlightId && { returnFlightId: bulk.returnFlightId }),
    }));
    save(assignments);
  }

  const visibleIds = visible.map((p) => p.reservationId!).filter(Boolean);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  return (
    <div className="space-y-4">
      {/* ── État des vols ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
        {flights.map((f) => {
          const kind = flightKind(f);
          const charter = kind === "CHARTER";
          const count = taken[f.id!] ?? 0;
          const pct = f.seats ? Math.min(100, Math.round((count / f.seats) * 100)) : 0;
          const onFlight = enrolled.filter((p) => effectiveFlight(flights, p, flightDirection(f))?.id === f.id);
          const men = onFlight.filter((p) => normalizeGender(p.gender) === "M").length;
          const women = onFlight.filter((p) => normalizeGender(p.gender) === "F").length;
          const missingPassports = enrolled.filter(
            (p) => !p.passportNumberKnown && effectiveFlight(flights, p, flightDirection(f))?.id === f.id
          ).length;
          return (
            <div
              key={f.id}
              className={`rounded-xl border bg-white px-4 py-3 ${charter ? "border-violet-200" : "border-sky-200"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span
                    className={`inline-block text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                      charter ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700"
                    }`}
                  >
                    {FLIGHT_KIND_LABEL[kind]}
                  </span>
                  <p className="text-sm font-semibold text-gray-800 mt-1 truncate">{flightLabel(f)}</p>
                  {(f.operator || f.stopover) && (
                    <p className="text-xs text-gray-500">{charter ? `Affréteur : ${f.operator}` : `Escale : ${f.stopover}`}</p>
                  )}
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <a
                    href={`/agency-admin/manifeste/${offerId}?flight=${encodeURIComponent(f.id!)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-gray-900 text-white hover:bg-gray-700"
                    title="Manifeste passagers imprimable"
                  >
                    Manifeste
                  </a>
                  <a
                    href={`/api/agency-admin/voyages/${offerId}/manifest?flight=${encodeURIComponent(f.id!)}`}
                    className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50"
                    title="Télécharger le manifeste au format Excel"
                  >
                    Excel
                  </a>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                {f.seats ? (
                  <>
                    <div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pct >= 100 ? "bg-red-500" : charter ? "bg-violet-500" : "bg-sky-500"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-xs text-gray-600 whitespace-nowrap">
                      {count} / {f.seats} sièges
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-gray-600">{count} pèlerin{count > 1 ? "s" : ""}</span>
                )}
              </div>
              {count > 0 && (
                <p className="text-[11px] text-gray-500 mt-1">
                  <span className="text-blue-700 font-semibold">{men} homme{men > 1 ? "s" : ""}</span>
                  {" · "}
                  <span className="text-pink-700 font-semibold">{women} femme{women > 1 ? "s" : ""}</span>
                  {count - men - women > 0 && ` · ${count - men - women} non renseigné(s)`}
                </p>
              )}
              {missingPassports > 0 && (
                <p className="text-[11px] text-red-600 mt-1">
                  ⚠ {missingPassports} n° de passeport manquant{missingPassports > 1 ? "s" : ""} pour le manifeste
                </p>
              )}
            </div>
          );
        })}
      </div>

      {needsChoice.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-gray-500">Plusieurs rotations :</span>
          {needsChoice.map((d) => (
            <button
              key={d.key}
              type="button"
              disabled={saving}
              onClick={() => autoDistribute(d)}
              className="px-3 py-1.5 rounded-lg border border-primary/30 text-primary font-semibold hover:bg-primary/5 disabled:opacity-40"
            >
              Répartir automatiquement ({d.label.toLowerCase()})
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-red-600 text-xs bg-red-50 px-3 py-2 rounded-lg">{error}</p>}

      {/* ── Affectation groupée ── */}
      {selected.size > 0 && needsChoice.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 bg-primary/5 border border-primary/20 rounded-xl px-3 py-2 text-xs">
          <span className="font-semibold text-gray-700">{selected.size} sélectionné(s) →</span>
          {needsChoice.map((d) => (
            <select
              key={d.key}
              value={d.key === "OUTBOUND" ? bulk.outboundFlightId : bulk.returnFlightId}
              onChange={(e) =>
                setBulk((b) => ({ ...b, [d.key === "OUTBOUND" ? "outboundFlightId" : "returnFlightId"]: e.target.value }))
              }
              className="border border-gray-200 rounded-lg px-2 py-1.5 bg-white"
            >
              <option value="">{d.label} : inchangé</option>
              {byDir[d.key].map((f) => (
                <option key={f.id} value={f.id}>{flightLabel(f)}</option>
              ))}
            </select>
          ))}
          <button
            type="button"
            disabled={saving || (!bulk.outboundFlightId && !bulk.returnFlightId)}
            onClick={applyBulk}
            className="px-3 py-1.5 rounded-lg bg-primary text-white font-semibold disabled:opacity-40"
          >
            Affecter
          </button>
        </div>
      )}

      {/* ── Filtres + compteurs ── */}
      {enrolled.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as GenderFilter)}
            className={`border rounded-lg px-2 py-1.5 bg-white ${genderFilter === "ALL" ? "border-gray-200" : "border-primary text-primary font-semibold"}`}
          >
            {GENDER_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as PaymentFilter)}
            className={`border rounded-lg px-2 py-1.5 bg-white ${paymentFilter === "ALL" ? "border-gray-200" : "border-primary text-primary font-semibold"}`}
          >
            {PAYMENT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <span className="text-gray-600">
            <strong>{counts.total}</strong> affiché{counts.total > 1 ? "s" : ""} ·{" "}
            <span className="text-blue-700 font-semibold">{counts.M} H</span> ·{" "}
            <span className="text-pink-700 font-semibold">{counts.F} F</span> ·{" "}
            <span className="text-green-700 font-semibold">{counts.paid} soldé{counts.paid > 1 ? "s" : ""}</span> ·{" "}
            <span className="text-orange-700 font-semibold">{counts.unpaid} impayé{counts.unpaid > 1 ? "s" : ""}</span>
          </span>
          {(genderFilter !== "ALL" || paymentFilter !== "ALL") && (
            <button
              type="button"
              onClick={() => {
                setGenderFilter("ALL");
                setPaymentFilter("ALL");
              }}
              className="text-primary font-semibold hover:underline"
            >
              Réinitialiser
            </button>
          )}
        </div>
      )}

      {/* ── Pèlerins ── */}
      {enrolled.length === 0 ? (
        <p className="text-gray-400 text-sm italic py-2">Aucun pèlerin inscrit sur ce voyage.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-gray-400 border-b border-gray-100">
                {needsChoice.length > 0 && (
                  <th className="px-3 py-2 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      title="Sélectionner les pèlerins affichés"
                      onChange={() =>
                        setSelected((s) => {
                          const n = new Set(s);
                          for (const id of visibleIds) {
                            if (allSelected) n.delete(id);
                            else n.add(id);
                          }
                          return n;
                        })
                      }
                    />
                  </th>
                )}
                <th className="px-3 py-2">Pèlerin</th>
                <th className="px-3 py-2">Vol aller</th>
                <th className="px-3 py-2">Vol retour</th>
                {hasRegular && <th className="px-3 py-2">Billet / PNR</th>}
                <th className="px-3 py-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-xs text-gray-400 italic">
                    Aucun pèlerin ne correspond à ces filtres.
                  </td>
                </tr>
              )}
              {visible.map((p) => {
                const rid = p.reservationId!;
                const mine = DIRS.map((d) => effectiveFlight(flights, p, d.key));
                const onRegular = mine.some((f) => f && flightKind(f) === "REGULAR");
                return (
                  <tr key={p.id} className="align-middle">
                    {needsChoice.length > 0 && (
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={selected.has(rid)}
                          onChange={() =>
                            setSelected((s) => {
                              const n = new Set(s);
                              if (n.has(rid)) n.delete(rid);
                              else n.add(rid);
                              return n;
                            })
                          }
                        />
                      </td>
                    )}
                    <td className="px-3 py-2">
                      <p className="font-semibold text-gray-800">
                        {p.name}
                        {normalizeGender(p.gender) !== "UNKNOWN" && (
                          <span
                            className={`ml-1.5 text-[10px] font-bold ${normalizeGender(p.gender) === "F" ? "text-pink-600" : "text-blue-600"}`}
                          >
                            {normalizeGender(p.gender) === "F" ? "F" : "H"}
                          </span>
                        )}
                        {p.paymentStatus && p.paymentStatus !== "paid" && (
                          <span className="ml-1.5 text-[10px] font-semibold text-orange-600">
                            {p.paymentStatus === "partial" ? "reste à payer" : "rien versé"}
                          </span>
                        )}
                      </p>
                      {!p.passportNumberKnown && (
                        <p className="text-[10px] text-red-500">N° de passeport manquant</p>
                      )}
                    </td>
                    {DIRS.map((d, i) => {
                      const options = byDir[d.key];
                      const current = mine[i];
                      if (options.length === 0) return <td key={d.key} className="px-3 py-2 text-xs text-gray-300">—</td>;
                      if (options.length === 1)
                        return (
                          <td key={d.key} className="px-3 py-2 text-xs text-gray-600">
                            {options[0].flightNo || options[0].date || FLIGHT_KIND_LABEL[flightKind(options[0])]}
                            <span className="text-gray-300"> · auto</span>
                          </td>
                        );
                      return (
                        <td key={d.key} className="px-3 py-2">
                          <select
                            value={current?.id ?? ""}
                            disabled={saving}
                            onChange={(e) => save([{ reservationId: rid, [d.field]: e.target.value || null }])}
                            className={`text-xs border rounded-lg px-2 py-1 max-w-[220px] ${
                              current ? "border-gray-200" : "border-amber-300 bg-amber-50 text-amber-800"
                            }`}
                          >
                            <option value="">À affecter</option>
                            {options.map((f) => (
                              <option key={f.id} value={f.id}>{flightLabel(f)}</option>
                            ))}
                          </select>
                        </td>
                      );
                    })}
                    {hasRegular && (
                      <td className="px-3 py-2">
                        {onRegular ? (
                          <div className="flex gap-1">
                            <TicketInput
                              placeholder="N° billet"
                              value={p.ticketNumber ?? ""}
                              onCommit={(v) => save([{ reservationId: rid, ticketNumber: v }])}
                            />
                            <TicketInput
                              placeholder="PNR"
                              value={p.pnr ?? ""}
                              onCommit={(v) => save([{ reservationId: rid, pnr: v }])}
                            />
                          </div>
                        ) : (
                          <span className="text-[11px] text-gray-300">Manifeste charter</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        disabled={removingId === rid}
                        onClick={() => onRemove(rid)}
                        title="Retirer du voyage"
                        className="w-6 h-6 rounded-full bg-red-50 hover:bg-red-500 text-red-400 hover:text-white inline-flex items-center justify-center disabled:opacity-40"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Champ enregistré à la sortie du champ (pas de bouton « Enregistrer »). */
function TicketInput({
  value,
  placeholder,
  onCommit,
}: {
  value: string;
  placeholder: string;
  onCommit: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <input
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft.trim().toUpperCase() !== value && onCommit(draft)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="w-24 text-xs uppercase border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-primary/30"
    />
  );
}
