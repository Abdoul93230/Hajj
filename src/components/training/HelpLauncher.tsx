"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, PlayCircle, Search, X } from "lucide-react";
import { getTheme, searchTutorials, tutorialsForPath } from "@/lib/training";

/**
 * Bouton « Aide » flottant : propose les tutoriels de la page où l'on se trouve,
 * une recherche, et l'accès au Centre de formation. Masqué sur la formation.
 */
export default function HelpLauncher({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const list = useMemo(() => {
    const base = query.trim() ? searchTutorials(query) : tutorialsForPath(pathname);
    return base.filter((t) => isAdmin || !t.adminOnly).slice(0, 8);
  }, [query, pathname, isAdmin]);

  if (pathname.includes("/formation")) return null;

  function close() {
    setOpen(false);
    setQuery("");
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="no-print fixed right-5 bottom-5 z-40 flex items-center gap-2 rounded-full bg-primary text-white pl-2.5 pr-4 py-2.5 shadow-xl hover:bg-primary-dark hover:scale-[1.03] transition"
        aria-label="Aide et tutoriels"
      >
        <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-sm font-black">?</span>
        <span className="text-sm font-bold">Aide</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-gray-900/30" onClick={close} />
          <aside className="relative w-full max-w-sm h-full bg-white shadow-2xl flex flex-col" style={{ animation: "helpIn .25s ease-out both" }}>
            <div className="bg-brand-deep text-white p-5">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-2 font-black text-lg">
                  <GraduationCap size={20} className="text-gold-light" /> Besoin d&apos;aide ?
                </p>
                <button onClick={close} className="p-1.5 rounded-lg hover:bg-white/10" aria-label="Fermer">
                  <X size={18} />
                </button>
              </div>
              <p className="text-sm text-white/65 mt-1">Des tutoriels de 2 à 3 minutes, commentés à voix haute.</p>
              <div className="relative mt-4">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Que voulez-vous faire ?"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gold-light"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-2 px-1">
                {query.trim() ? "Résultats" : "Pour cette page"}
              </p>
              {list.length === 0 && <p className="text-sm text-gray-500 px-1">Aucun tutoriel trouvé. Essayez un autre mot.</p>}
              <ul className="space-y-1.5">
                {list.map((t) => {
                  const th = getTheme(t.theme);
                  return (
                    <li key={t.slug}>
                      <Link
                        href={`/agency-admin/formation/${t.slug}`}
                        onClick={close}
                        className="group flex items-center gap-3 rounded-xl p-2.5 hover:bg-gray-50"
                      >
                        <span className={`w-10 h-10 rounded-xl bg-gradient-to-br ${th.color} flex items-center justify-center text-lg flex-shrink-0`}>
                          {th.icon}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-bold text-gray-900 leading-snug group-hover:text-primary">{t.title}</span>
                          <span className="block text-xs text-gray-500">
                            {t.minutes} min · {th.title}
                          </span>
                        </span>
                        <PlayCircle size={20} className="text-gray-300 group-hover:text-primary flex-shrink-0" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="p-4 border-t border-gray-100">
              <Link
                href="/agency-admin/formation"
                onClick={close}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-gray-900 text-white text-sm font-bold hover:bg-gray-800"
              >
                <GraduationCap size={16} /> Tout le Centre de formation
              </Link>
            </div>
          </aside>
          <style>{`@keyframes helpIn { from { transform: translateX(100%) } to { transform: none } }`}</style>
        </div>
      )}
    </>
  );
}
