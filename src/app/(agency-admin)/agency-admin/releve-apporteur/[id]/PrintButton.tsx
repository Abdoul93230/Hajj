"use client";

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="no-print px-5 py-2 text-sm font-semibold text-white bg-primary hover:bg-primary-dark rounded-xl"
    >
      Imprimer / PDF
    </button>
  );
}
