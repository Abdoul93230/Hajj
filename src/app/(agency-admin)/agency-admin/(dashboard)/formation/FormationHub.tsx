"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, GraduationCap, PlayCircle, Search, X } from "lucide-react";
import {
  ONBOARDING,
  THEMES,
  TUTORIALS,
  getTutorial,
  searchTutorials,
  type ThemeKey,
  type Tutorial,
} from "@/lib/training";
import TutorialCard from "@/components/training/TutorialCard";

export default function FormationHub({
  completed,
  isAdmin,
  firstName,
}: {
  completed: string[];
  isAdmin: boolean;
  firstName: string;
}) {
  const done = useMemo(() => new Set(completed), [completed]);
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState<ThemeKey | "all">("all");

  // Les tutoriels réservés à l'administrateur ne concernent pas les autres membres
  const visible = useMemo(() => TUTORIALS.filter((t) => isAdmin || !t.adminOnly), [isAdmin]);
  const visibleSet = useMemo(() => new Set(visible.map((t) => t.slug)), [visible]);
  const doneCount = visible.filter((t) => done.has(t.slug)).length;
  const percent = visible.length ? Math.round((doneCount / visible.length) * 100) : 0;
  const totalMinutes = visible.reduce((s, t) => s + t.minutes, 0);

  const onboarding = ONBOARDING.map(getTutorial).filter((t): t is Tutorial => !!t);
  const onboardingDone = onboarding.filter((t) => done.has(t.slug)).length;
  const nextOnboarding = onboarding.find((t) => !done.has(t.slug));

  const results = query.trim() ? searchTutorials(query).filter((t) => visibleSet.has(t.slug)) : null;
  const themes = THEMES.filter((th) => theme === "all" || th.key === theme)
    .map((th) => ({ ...th, items: visible.filter((t) => t.theme === th.key) }))
    .filter((th) => th.items.length);

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden rounded-3xl bg-brand-deep text-white p-6 sm:p-8">
        <div className="absolute -right-16 -top-16 w-72 h-72 rounded-full bg-gold-light/10" />
        <div className="absolute right-24 -bottom-24 w-64 h-64 rounded-full bg-white/5" />
        <div className="relative flex flex-col lg:flex-row lg:items-center gap-6">
          <div className="flex-1 min-w-0">
            <p className="flex items-center gap-2 text-gold-light text-sm font-bold uppercase tracking-wider">
              <GraduationCap size={18} /> Centre de formation
            </p>
            <h1 className="text-2xl sm:text-3xl font-black mt-2 leading-tight">
              {firstName ? `${firstName}, maîtrisez` : "Maîtrisez"} tout l&apos;outil en quelques minutes
            </h1>
            <p className="text-white/70 mt-2 max-w-xl">
              {visible.length} tutoriels courts, commentés à voix haute, rangés par thème. Regardez, puis
              essayez directement : chaque tutoriel vous emmène sur la bonne page.
            </p>
            <div className="flex flex-wrap gap-2 mt-5">
              {nextOnboarding ? (
                <Link
                  href={`/agency-admin/formation/${nextOnboarding.slug}`}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gold-light text-brand-deep font-bold text-sm hover:brightness-105"
                >
                  <PlayCircle size={18} />
                  {onboardingDone ? "Continuer la prise en main" : "Commencer la prise en main"}
                </Link>
              ) : (
                <span className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 font-bold text-sm">
                  <CheckCircle2 size={18} className="text-gold-light" /> Prise en main terminée
                </span>
              )}
              <a
                href="/agency-admin/formation-guide"
                target="_blank"
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/25 font-semibold text-sm hover:bg-white/10"
              >
                <Download size={16} /> Guide complet (PDF)
              </a>
            </div>
          </div>

          {/* Anneau de progression */}
          <div className="flex items-center gap-4 lg:flex-col lg:gap-2 flex-shrink-0">
            <ProgressRing percent={percent} />
            <div className="lg:text-center text-sm">
              <p className="font-bold">
                {doneCount} / {visible.length} vus
              </p>
              <p className="text-white/60">≈ {totalMinutes} min au total</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Recherche ────────────────────────────────────────────────────── */}
      <div className="relative">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Que voulez-vous faire ? ex. « reçu », « visa », « rembourser », « commission »…"
          className="w-full pl-11 pr-11 py-3.5 rounded-2xl border border-gray-200 bg-white text-[15px] shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
        />
        {query && (
          <button onClick={() => setQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:bg-gray-100" aria-label="Effacer">
            <X size={16} />
          </button>
        )}
      </div>

      {results ? (
        <section>
          <p className="text-sm text-gray-500 mb-3">
            {results.length ? `${results.length} tutoriel${results.length > 1 ? "s" : ""} pour « ${query.trim()} »` : `Aucun tutoriel pour « ${query.trim()} ». Essayez un autre mot.`}
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {results.map((t) => (
              <TutorialCard key={t.slug} tutorial={t} done={done.has(t.slug)} />
            ))}
          </div>
        </section>
      ) : (
        <>
          {/* ── Parcours de prise en main ──────────────────────────────── */}
          <section className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6">
            <div className="flex items-end justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-black text-gray-900">🚀 Prise en main : l&apos;essentiel en {onboarding.length} étapes</h2>
                <p className="text-sm text-gray-500">Dans l&apos;ordre où vous le ferez pour votre première saison.</p>
              </div>
              <span className="text-sm font-bold text-primary whitespace-nowrap">
                {onboardingDone}/{onboarding.length}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mb-4">
              <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${(onboardingDone / onboarding.length) * 100}%` }} />
            </div>
            <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {onboarding.map((t, i) => {
                const isDone = done.has(t.slug);
                const isNext = t.slug === nextOnboarding?.slug;
                return (
                  <li key={t.slug}>
                    <Link
                      href={`/agency-admin/formation/${t.slug}`}
                      className={`flex items-center gap-3 rounded-xl border p-3 h-full transition ${
                        isNext
                          ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                          : isDone
                            ? "border-emerald-100 bg-emerald-50/50"
                            : "border-gray-100 hover:border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-sm font-black ${
                          isDone ? "bg-emerald-500 text-white" : isNext ? "bg-primary text-white" : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {isDone ? "✓" : i + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-gray-900 leading-snug">{t.title}</span>
                        <span className="block text-xs text-gray-500">
                          {isNext ? "À voir maintenant · " : ""}
                          {t.minutes} min
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* ── Filtres par thème ──────────────────────────────────────── */}
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            <Chip active={theme === "all"} onClick={() => setTheme("all")}>
              Tous les thèmes
            </Chip>
            {THEMES.filter((th) => visible.some((t) => t.theme === th.key)).map((th) => (
              <Chip key={th.key} active={theme === th.key} onClick={() => setTheme(th.key)}>
                {th.icon} {th.title}
              </Chip>
            ))}
          </div>

          {/* ── Thèmes ─────────────────────────────────────────────────── */}
          {themes.map((th) => {
            const n = th.items.filter((t) => done.has(t.slug)).length;
            return (
              <section key={th.key} id={th.key} className="scroll-mt-6">
                <div className="flex items-center gap-3 mb-3">
                  <span className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${th.color} flex items-center justify-center text-xl shadow-sm`}>
                    {th.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-lg font-black text-gray-900">{th.title}</h2>
                    <p className="text-sm text-gray-500">{th.description}</p>
                  </div>
                  <span className={`text-xs font-bold rounded-full px-2.5 py-1 ${n === th.items.length ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
                    {n}/{th.items.length}
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {th.items.map((t) => (
                    <TutorialCard key={t.slug} tutorial={t} done={done.has(t.slug)} />
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}

      <p className="text-center text-xs text-gray-400 pb-4">
        Astuce : sur chaque page de l&apos;outil, le bouton <strong>Aide</strong> en bas à droite propose les tutoriels de la page.
      </p>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`whitespace-nowrap px-3.5 py-2 rounded-full text-sm font-semibold border transition ${
        active ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
      }`}
    >
      {children}
    </button>
  );
}

function ProgressRing({ percent }: { percent: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative w-24 h-24">
      <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="7" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke="var(--color-gold-light)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * percent) / 100}
          style={{ transition: "stroke-dashoffset .8s ease" }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xl font-black">{percent}%</span>
    </div>
  );
}
