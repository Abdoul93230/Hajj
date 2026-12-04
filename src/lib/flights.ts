// ─────────────────────────────────────────────────────────────────────────────
// Vols d'un voyage : CHARTER (affrété) ou RÉGULIER — règles partagées
//
//   CHARTER  avion (ou bloc de sièges) affrété : dates de rotation imposées,
//            contingent de sièges fixe, pèlerins listés sur un MANIFESTE remis
//            à l'affréteur. Cas majoritaire du Hadj au départ du Niger.
//   REGULAR  ligne commerciale (Turkish, RAM, Air Algérie, Ethiopian…) : billet
//            individuel (n° de billet / PNR), souvent avec escale.
//
// Les segments vivent dans offer.data.flights (voir offer-program.ts), chacun
// avec un `id` stable. Le pèlerin est rattaché par Reservation.outboundFlightId /
// returnFlightId. Principe « zéro saisie » : un voyage qui n'a qu'UN vol aller
// (ou retour) y place automatiquement tous ses pèlerins ; le choix n'est
// demandé qu'en présence de plusieurs rotations.
//
// Fichier sans dépendance serveur : importable côté client.
// ─────────────────────────────────────────────────────────────────────────────

import type { ProgramFlight } from "@/lib/offer-program";

export type FlightKind = "CHARTER" | "REGULAR";
export type FlightDirection = "OUTBOUND" | "RETURN";

export const FLIGHT_KIND_LABEL: Record<FlightKind, string> = {
  CHARTER: "Charter",
  REGULAR: "Régulier",
};

export const FLIGHT_KIND_HINT: Record<FlightKind, string> = {
  CHARTER: "Avion affrété : dates imposées, contingent de sièges, manifeste passagers.",
  REGULAR: "Ligne commerciale : billet individuel (n° de billet / PNR), escale possible.",
};

export function flightKind(f: Pick<ProgramFlight, "kind">): FlightKind {
  return f.kind === "CHARTER" ? "CHARTER" : "REGULAR";
}

/** « Aller » / « Retour » saisis librement → sens normalisé. */
export function flightDirection(f: Pick<ProgramFlight, "direction">): FlightDirection {
  return (f.direction ?? "").toLowerCase().startsWith("r") ? "RETURN" : "OUTBOUND";
}

export function flightsByDirection(flights: ProgramFlight[], direction: FlightDirection) {
  return flights.filter((f) => f.id && flightDirection(f) === direction);
}

/** Résumé du transport d'un voyage (badge de liste). */
export function transportMode(flights: ProgramFlight[]): FlightKind | "MIXED" | null {
  if (flights.length === 0) return null;
  const kinds = new Set(flights.map(flightKind));
  return kinds.size > 1 ? "MIXED" : [...kinds][0];
}

export const TRANSPORT_LABEL: Record<FlightKind | "MIXED", string> = {
  CHARTER: "Vol charter",
  REGULAR: "Vol régulier",
  MIXED: "Charter + régulier",
};

/** Libellé court d'un segment : « Aller · KP 123 · 12/05 · Niamey → Djeddah ». */
export function flightLabel(f: ProgramFlight): string {
  return [
    flightDirection(f) === "RETURN" ? "Retour" : "Aller",
    [f.airline, f.flightNo].filter(Boolean).join(" "),
    f.date,
    f.from || f.to ? `${f.from ?? "?"} → ${f.to ?? "?"}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

type Assignment = { outboundFlightId?: string | null; returnFlightId?: string | null };

/**
 * Vol EFFECTIF d'un pèlerin dans un sens : celui qui lui est affecté s'il existe
 * encore, sinon l'unique vol de ce sens. null = à affecter (plusieurs rotations).
 */
export function effectiveFlight(
  flights: ProgramFlight[],
  reservation: Assignment,
  direction: FlightDirection
): ProgramFlight | null {
  const candidates = flightsByDirection(flights, direction);
  const assignedId = direction === "OUTBOUND" ? reservation.outboundFlightId : reservation.returnFlightId;
  const assigned = assignedId ? candidates.find((f) => f.id === assignedId) : undefined;
  if (assigned) return assigned;
  return candidates.length === 1 ? candidates[0] : null;
}

/** Nombre de pèlerins à bord de chaque segment (affectations effectives). */
export function seatsTaken(flights: ProgramFlight[], reservations: Assignment[]): Record<string, number> {
  const taken: Record<string, number> = {};
  for (const r of reservations) {
    for (const dir of ["OUTBOUND", "RETURN"] as const) {
      const f = effectiveFlight(flights, r, dir);
      if (f?.id) taken[f.id] = (taken[f.id] ?? 0) + 1;
    }
  }
  return taken;
}

/** Identifiant de segment (stable, court). */
export function newFlightId(): string {
  return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// ─── Modèles « un clic » ─────────────────────────────────────────────────────

export function roundTripTemplate(kind: FlightKind, type: string): ProgramFlight[] {
  const destination = type === "HAJJ" ? "Djeddah (JED)" : "Médine (MED)";
  const base = {
    kind,
    airline: "",
    flightNo: "",
    date: "",
    ...(kind === "REGULAR" ? { stopover: "" } : {}),
  };
  return [
    { ...base, id: newFlightId(), direction: "Aller", from: "Niamey (NIM)", to: destination },
    { ...base, id: newFlightId(), direction: "Retour", from: destination, to: "Niamey (NIM)" },
  ];
}

// ─── Manifeste passagers ─────────────────────────────────────────────────────

export type ManifestRow = {
  index: number;
  name: string;
  gender: string;
  birthDate: string;
  nationality: string;
  passportNumber: string;
  passportExpiry: string;
  phone: string;
  ticket: string;
  /** Alertes bloquantes pour l'embarquement (passeport absent, expiré…). */
  issues: string[];
};

export const MANIFEST_COLUMNS: { key: keyof ManifestRow; label: string }[] = [
  { key: "index", label: "N°" },
  { key: "name", label: "Nom et prénoms" },
  { key: "gender", label: "Sexe" },
  { key: "birthDate", label: "Date de naissance" },
  { key: "nationality", label: "Nationalité" },
  { key: "passportNumber", label: "N° passeport" },
  { key: "passportExpiry", label: "Expiration passeport" },
  { key: "phone", label: "Téléphone" },
  { key: "ticket", label: "Billet / PNR" },
];

/** CSV lisible par Excel en français : séparateur « ; », BOM UTF-8. */
export function manifestCsv(rows: ManifestRow[]): string {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [...MANIFEST_COLUMNS.map((c) => c.label), "Alertes"].join(";");
  const body = rows.map((r) =>
    [...MANIFEST_COLUMNS.map((c) => esc(r[c.key])), esc(r.issues.join(" / "))].join(";")
  );
  return "﻿" + [header, ...body].join("\r\n");
}
