import Link from "next/link";
import { CheckCircle2, Clock, Lock } from "lucide-react";
import { getTheme, type Tutorial } from "@/lib/training";

export const LEVEL_STYLES: Record<Tutorial["level"], string> = {
  essentiel: "bg-emerald-50 text-emerald-700",
  courant: "bg-sky-50 text-sky-700",
  avancé: "bg-violet-50 text-violet-700",
};

export default function TutorialCard({ tutorial, done }: { tutorial: Tutorial; done: boolean }) {
  const theme = getTheme(tutorial.theme);
  return (
    <Link
      href={`/agency-admin/formation/${tutorial.slug}`}
      className="group bg-white rounded-2xl border border-gray-100 overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition flex flex-col"
    >
      <div className={`relative h-24 bg-gradient-to-br ${theme.color} flex items-center justify-center`}>
        <span className="text-4xl drop-shadow group-hover:scale-110 transition">{theme.icon}</span>
        <span className="absolute left-3 bottom-2 text-[11px] font-semibold text-white/90">
          ▶ {tutorial.steps.length} étapes
        </span>
        {done && (
          <span className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full bg-white text-emerald-600 text-[11px] font-bold px-2 py-0.5 shadow">
            <CheckCircle2 size={13} /> Vu
          </span>
        )}
      </div>
      <div className="p-4 flex-1 flex flex-col">
        <p className="font-bold text-gray-900 leading-snug group-hover:text-primary transition">{tutorial.title}</p>
        <p className="text-sm text-gray-500 mt-1 line-clamp-2 flex-1">{tutorial.summary}</p>
        <div className="flex flex-wrap items-center gap-1.5 mt-3 text-[11px] font-semibold">
          <span className="flex items-center gap-1 text-gray-500">
            <Clock size={12} /> {tutorial.minutes} min
          </span>
          <span className={`rounded-full px-2 py-0.5 capitalize ${LEVEL_STYLES[tutorial.level]}`}>{tutorial.level}</span>
          {tutorial.adminOnly && (
            <span className="flex items-center gap-1 rounded-full px-2 py-0.5 bg-amber-50 text-amber-700">
              <Lock size={10} /> Admin
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
