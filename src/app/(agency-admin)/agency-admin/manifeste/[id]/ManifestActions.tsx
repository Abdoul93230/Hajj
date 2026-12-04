"use client";

/** Barre d'actions du manifeste (masquée à l'impression). */
export default function ManifestActions({ offerId, flightId }: { offerId: string; flightId: string }) {
  return (
    <div className="max-w-[1100px] mx-auto mb-4 flex justify-end gap-2 print:hidden">
      <a
        href={`/api/agency-admin/voyages/${offerId}/manifest?flight=${encodeURIComponent(flightId)}`}
        className="px-4 py-2 rounded-lg bg-white border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50"
      >
        Télécharger Excel
      </a>
      <button
        onClick={() => window.print()}
        className="px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800"
      >
        Imprimer
      </button>
    </div>
  );
}
