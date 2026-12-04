import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { isAgencyMember } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { buildManifest } from "@/lib/manifest";
import { FLIGHT_KIND_LABEL, MANIFEST_COLUMNS, flightDirection, flightKind } from "@/lib/flights";
import { resolveLogoUrl } from "@/lib/tenant-theme";
import ManifestActions from "./ManifestActions";

export const metadata: Metadata = { title: "Manifeste passagers" };

// Page imprimable (hors layout du tableau de bord) : A4 paysage, prête à être
// remise à l'affréteur / la compagnie ou jointe à un dossier officiel.
export default async function ManifestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ flight?: string }>;
}) {
  const session = await getSession();
  if (!session || !isAgencyMember(session)) redirect("/agency-admin/login");
  const { id } = await params;
  const { flight: flightId = "" } = await searchParams;

  const [manifest, tenant] = await Promise.all([
    buildManifest(session.tenantId, id, flightId),
    prisma.tenant.findUnique({
      where: { id: session.tenantId },
      select: { name: true, phone: true, email: true, theme: true },
    }),
  ]);
  if (!manifest) notFound();

  const { offer, flight, rows } = manifest;
  const kind = flightKind(flight);
  const withIssues = rows.filter((r) => r.issues.length > 0).length;
  const logoUrl = resolveLogoUrl(tenant?.theme);

  return (
    <div className="min-h-screen bg-gray-100 print:bg-white py-6 print:py-0">
      <style>{`@page { size: A4 landscape; margin: 10mm; }`}</style>
      <ManifestActions offerId={id} flightId={flightId} />

      <div className="max-w-[1100px] mx-auto bg-white shadow print:shadow-none p-8 print:p-0 text-gray-900">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-6 border-b-2 border-gray-900 pb-4">
          <div className="flex items-center gap-4">
            {logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt="" className="h-12 w-auto object-contain" />
            )}
            <div>
              <p className="font-black text-lg leading-tight">{tenant?.name}</p>
              <p className="text-xs text-gray-600">{[tenant?.phone, tenant?.email].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xl font-black tracking-wide">MANIFESTE PASSAGERS</p>
            <p className="text-sm font-semibold">{offer.titleFr}</p>
          </div>
        </div>

        {/* Vol */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-2 text-sm py-4 border-b border-gray-300">
          <Info label="Sens" value={flightDirection(flight) === "RETURN" ? "Retour" : "Aller"} />
          <Info label="Type de vol" value={FLIGHT_KIND_LABEL[kind]} />
          <Info label={kind === "CHARTER" ? "Affréteur / compagnie" : "Compagnie"} value={[flight.operator, flight.airline].filter(Boolean).join(" — ")} />
          <Info label="N° de vol" value={flight.flightNo} />
          <Info label="Trajet" value={`${flight.from ?? "—"} → ${flight.to ?? "—"}`} />
          <Info label="Date" value={[flight.date, flight.time].filter(Boolean).join(" à ")} />
          {kind === "REGULAR" && <Info label="Escale" value={flight.stopover} />}
          <Info
            label="Passagers"
            value={`${rows.length}${flight.seats ? ` / ${flight.seats} sièges` : ""}`}
          />
        </div>

        {withIssues > 0 && (
          <p className="mt-4 text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2 print:bg-white">
            ⚠ {withIssues} passager{withIssues > 1 ? "s" : ""} à régulariser avant transmission (voir colonne Alertes).
          </p>
        )}

        {/* Tableau */}
        <table className="w-full text-[11px] mt-4 border-collapse">
          <thead>
            <tr className="bg-gray-900 text-white print:bg-gray-200 print:text-gray-900">
              {MANIFEST_COLUMNS.map((c) => (
                <th key={c.key} className="text-left font-bold px-2 py-1.5 border border-gray-400">{c.label}</th>
              ))}
              <th className="text-left font-bold px-2 py-1.5 border border-gray-400">Alertes</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={MANIFEST_COLUMNS.length + 1} className="text-center text-gray-500 py-8 border border-gray-300">
                  Aucun pèlerin sur ce vol.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.index} className={r.issues.length ? "bg-red-50 print:bg-white" : "even:bg-gray-50"}>
                  {MANIFEST_COLUMNS.map((c) => (
                    <td key={c.key} className={`px-2 py-1 border border-gray-300 ${c.key === "name" ? "font-semibold" : ""}`}>
                      {r[c.key] as string | number}
                    </td>
                  ))}
                  <td className="px-2 py-1 border border-gray-300 text-red-700">{r.issues.join(" · ")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Pied */}
        <div className="flex justify-between items-end mt-10 text-xs text-gray-600">
          <p>
            Établi le {new Date().toLocaleDateString("fr-FR")} — {rows.length} passager{rows.length > 1 ? "s" : ""}
          </p>
          <div className="text-center">
            <p className="mb-10">Cachet et signature de l&apos;agence</p>
            <p className="border-t border-gray-400 w-56 pt-1">&nbsp;</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">{label}</p>
      <p className="font-semibold">{value || "—"}</p>
    </div>
  );
}
