"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FileDown,
  Lightbulb,
  Lock,
} from "lucide-react";
import { getTheme, getTutorial, nextTutorial, tutorialsOfTheme } from "@/lib/training";
import TutorialPlayer from "@/components/training/TutorialPlayer";
import { LEVEL_STYLES } from "@/components/training/TutorialCard";
import { useTrainingProgress } from "@/components/training/useTrainingProgress";

export default function TutorialView({
  slug,
  completed,
  isAdmin,
}: {
  slug: string;
  completed: string[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const tutorial = getTutorial(slug)!;
  const theme = getTheme(tutorial.theme);
  const { completed: done, setDone } = useTrainingProgress(completed);
  const isDone = done.has(slug);

  // Suivant accessible à ce membre (on saute les tutoriels réservés à l'admin)
  let next = nextTutorial(slug);
  while (next && next.adminOnly && !isAdmin) next = nextTutorial(next.slug);
  const siblings = tutorialsOfTheme(tutorial.theme).filter((t) => isAdmin || !t.adminOnly);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Fil d'Ariane */}
      <div className="flex items-center gap-2 text-sm">
        <Link href="/agency-admin/formation" className="flex items-center gap-1 text-gray-500 hover:text-primary font-medium">
          <ArrowLeft size={15} /> Centre de formation
        </Link>
        <span className="text-gray-300">/</span>
        <Link href={`/agency-admin/formation#${theme.key}`} className="text-gray-500 hover:text-primary">
          {theme.icon} {theme.title}
        </Link>
      </div>

      {/* En-tête */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-gray-900 leading-tight">{tutorial.title}</h1>
        <p className="text-gray-500 mt-1.5 max-w-3xl">{tutorial.summary}</p>
        <div className="flex flex-wrap items-center gap-2 mt-3 text-xs font-semibold">
          <span className="flex items-center gap-1 text-gray-500 bg-white border border-gray-100 rounded-full px-2.5 py-1">
            <Clock size={13} /> {tutorial.minutes} min
          </span>
          <span className={`rounded-full px-2.5 py-1 capitalize ${LEVEL_STYLES[tutorial.level]}`}>{tutorial.level}</span>
          {tutorial.adminOnly && (
            <span className="flex items-center gap-1 rounded-full px-2.5 py-1 bg-amber-50 text-amber-700">
              <Lock size={11} /> Réservé à l&apos;administrateur
            </span>
          )}
          {isDone && (
            <span className="flex items-center gap-1 rounded-full px-2.5 py-1 bg-emerald-50 text-emerald-700">
              <CheckCircle2 size={13} /> Vu
            </span>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-5 items-start">
        {/* ── Colonne principale ───────────────────────────────────────── */}
        <div className="space-y-5 min-w-0">
          <TutorialPlayer
            key={slug}
            tutorial={tutorial}
            onFinished={() => !isDone && setDone(slug, true)}
            onTry={() => router.push(tutorial.href)}
            nextTitle={next?.title}
            onNext={next ? () => router.push(`/agency-admin/formation/${next.slug}`) : undefined}
          />
          <p className="text-xs text-gray-400 -mt-3 hidden sm:block">
            Raccourcis : <kbd className="font-mono">Espace</kbd> lecture/pause · <kbd className="font-mono">←</kbd>{" "}
            <kbd className="font-mono">→</kbd> étape précédente/suivante
          </p>

          {/* Pas à pas écrit */}
          <section className="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6">
            <h2 className="text-lg font-black text-gray-900 mb-4">Pas à pas</h2>
            <ol className="space-y-4">
              {tutorial.steps.map((s, i) => (
                <li key={i} className="flex gap-3.5">
                  <span className="w-7 h-7 rounded-full bg-primary/10 text-primary text-sm font-black flex items-center justify-center flex-shrink-0">
                    {i + 1}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className="font-bold text-gray-900">{s.title}</p>
                    <p className="text-gray-600 text-[15px] leading-relaxed mt-0.5">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {(tutorial.tips?.length ?? 0) + (tutorial.pitfalls?.length ?? 0) > 0 && (
            <div className="grid sm:grid-cols-2 gap-4">
              {tutorial.tips?.length ? (
                <section className="bg-amber-50/60 border border-amber-100 rounded-2xl p-5">
                  <h3 className="flex items-center gap-2 font-black text-amber-800 mb-3">
                    <Lightbulb size={18} /> Astuces
                  </h3>
                  <ul className="space-y-2 text-sm text-amber-900/80">
                    {tutorial.tips.map((tip) => (
                      <li key={tip} className="flex gap-2">
                        <span className="text-amber-500">•</span>
                        {tip}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {tutorial.pitfalls?.length ? (
                <section className="bg-red-50/60 border border-red-100 rounded-2xl p-5">
                  <h3 className="flex items-center gap-2 font-black text-red-800 mb-3">
                    <AlertTriangle size={18} /> Erreurs à éviter
                  </h3>
                  <ul className="space-y-2 text-sm text-red-900/80">
                    {tutorial.pitfalls.map((p) => (
                      <li key={p} className="flex gap-2">
                        <span className="text-red-400">•</span>
                        {p}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          )}
        </div>

        {/* ── Colonne latérale ─────────────────────────────────────────── */}
        <aside className="space-y-4 lg:sticky lg:top-0">
          <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2.5">
            <Link
              href={tutorial.href}
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary-dark"
            >
              Essayer maintenant <ExternalLink size={15} />
            </Link>
            <button
              onClick={() => setDone(slug, !isDone)}
              className={`flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-sm font-bold border transition ${
                isDone
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                  : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50"
              }`}
            >
              {isDone ? <CheckCircle2 size={16} /> : <Circle size={16} />}
              {isDone ? "Terminé" : "Marquer comme terminé"}
            </button>
            <a
              href={`/agency-admin/formation-guide?t=${slug}`}
              target="_blank"
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50"
            >
              <FileDown size={16} /> Fiche PDF à imprimer
            </a>
          </div>

          {next && (
            <Link
              href={`/agency-admin/formation/${next.slug}`}
              className="group block bg-gray-900 text-white rounded-2xl p-4 hover:bg-gray-800 transition"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/50">Tutoriel suivant</p>
              <p className="font-bold mt-1 flex items-center justify-between gap-2">
                {next.title}
                <ArrowRight size={17} className="flex-shrink-0 group-hover:translate-x-0.5 transition" />
              </p>
              <p className="text-xs text-white/50 mt-0.5">{next.minutes} min</p>
            </Link>
          )}

          <div className="bg-white rounded-2xl border border-gray-100 p-4">
            <p className="text-sm font-black text-gray-900 mb-2">
              {theme.icon} {theme.title}
            </p>
            <ul className="space-y-0.5">
              {siblings.map((t) => (
                <li key={t.slug}>
                  <Link
                    href={`/agency-admin/formation/${t.slug}`}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                      t.slug === slug ? "bg-primary/10 text-primary font-bold" : "text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    {done.has(t.slug) ? (
                      <CheckCircle2 size={14} className="text-emerald-500 flex-shrink-0" />
                    ) : (
                      <Circle size={14} className="text-gray-300 flex-shrink-0" />
                    )}
                    <span className="flex-1 min-w-0 truncate">{t.title}</span>
                    <span className="text-[11px] text-gray-400">{t.minutes}′</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
