import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { isAgencyAdmin, isAgencyMember } from "@/lib/permissions";
import { getTenantBySlug } from "@/lib/tenant-data";
import { themeStyleTag } from "@/lib/tenant-theme";
import { THEMES, getTutorial, tutorialsOfTheme, type Tutorial } from "@/lib/training";
import MockScreen from "@/components/training/MockScreen";
import PrintButton from "../releve-apporteur/[id]/PrintButton";

export const metadata: Metadata = { title: "Guide de formation" };

/**
 * Version imprimable (« Imprimer / PDF » du navigateur) :
 *   ?t=<slug> → la fiche d'un tutoriel ;  sans paramètre → le guide complet.
 */
export default async function FormationGuidePage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const session = await getSession();
  if (!session || !isAgencyMember(session)) redirect("/agency-admin/login");
  const isAdmin = isAgencyAdmin(session);

  const { t } = await searchParams;
  const single = t ? getTutorial(t) : undefined;
  const tenant = await getTenantBySlug((await headers()).get("x-tenant-slug") ?? "");
  const agency = tenant?.name ?? "Votre agence";

  const sections = single
    ? []
    : THEMES.map((th) => ({ ...th, items: tutorialsOfTheme(th.key).filter((x) => isAdmin || !x.adminOnly) })).filter(
        (th) => th.items.length,
      );

  return (
    <>
      <style id="tenant-theme" dangerouslySetInnerHTML={{ __html: themeStyleTag(tenant?.theme) }} />
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              .no-print { display: none !important; }
              body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              @page { margin: 12mm; }
              .page-break { break-before: page; }
              .avoid-break { break-inside: avoid; }
            }`,
        }}
      />
      <div className="min-h-screen bg-gray-100 print:bg-white py-8 print:py-0">
        <div className="no-print max-w-[820px] mx-auto mb-4 px-4 flex items-center justify-between gap-3">
          <a href={single ? `/agency-admin/formation/${single.slug}` : "/agency-admin/formation"} className="text-sm text-gray-500 hover:text-primary">
            ← Retour à la formation
          </a>
          <PrintButton />
        </div>

        <div className="max-w-[820px] mx-auto bg-white shadow-sm print:shadow-none px-10 py-10 print:p-0">
          {single ? (
            <TutorialSheet tutorial={single} agency={agency} />
          ) : (
            <>
              {/* Couverture */}
              <section className="min-h-[880px] print:min-h-[250mm] flex flex-col justify-between">
                <p className="text-sm font-bold uppercase tracking-widest text-primary">{agency}</p>
                <div>
                  <p className="text-6xl mb-6">🎓</p>
                  <h1 className="text-5xl font-black text-gray-900 leading-tight">Guide de formation</h1>
                  <p className="text-xl text-gray-500 mt-3">Utiliser votre espace agence, pas à pas</p>
                </div>
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-gray-400 mb-3">Sommaire</h2>
                  <ol className="grid grid-cols-2 gap-x-8 gap-y-2">
                    {sections.map((th, i) => (
                      <li key={th.key} className="flex items-baseline gap-2 text-gray-800">
                        <span className="font-black text-primary">{i + 1}.</span>
                        <span className="font-bold">{th.title}</span>
                        <span className="text-xs text-gray-400">({th.items.length})</span>
                      </li>
                    ))}
                  </ol>
                  <p className="text-xs text-gray-400 mt-8">
                    Chaque fiche existe aussi en tutoriel vidéo commenté, dans le menu Formation de votre espace.
                  </p>
                </div>
              </section>

              {sections.map((th, i) => (
                <section key={th.key} className="page-break pt-10 print:pt-0">
                  <div className="flex items-center gap-3 border-b-4 border-primary pb-3 mb-6">
                    <span className="text-4xl">{th.icon}</span>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Partie {i + 1}</p>
                      <h2 className="text-3xl font-black text-gray-900">{th.title}</h2>
                    </div>
                  </div>
                  <div className="space-y-12">
                    {th.items.map((tut) => (
                      <TutorialSheet key={tut.slug} tutorial={tut} compact />
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </>
  );
}

function TutorialSheet({ tutorial, agency, compact = false }: { tutorial: Tutorial; agency?: string; compact?: boolean }) {
  return (
    <article>
      <header className="avoid-break mb-5">
        {agency && <p className="text-xs font-bold uppercase tracking-widest text-primary mb-2">{agency} · Fiche de formation</p>}
        <h3 className={`${compact ? "text-2xl" : "text-3xl"} font-black text-gray-900 leading-tight`}>{tutorial.title}</h3>
        <p className="text-gray-500 mt-1">{tutorial.summary}</p>
        <p className="text-xs text-gray-400 mt-1.5">
          {tutorial.minutes} min · niveau {tutorial.level}
          {tutorial.adminOnly ? " · réservé à l'administrateur" : ""}
        </p>
      </header>

      <ol className="space-y-5">
        {tutorial.steps.map((s, i) => (
          <li key={i} className="avoid-break grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-5 items-start">
            <div className="flex gap-3">
              <span className="w-7 h-7 rounded-full bg-primary text-white text-sm font-black flex items-center justify-center flex-shrink-0">
                {i + 1}
              </span>
              <div>
                <p className="font-bold text-gray-900">{s.title}</p>
                <p className="text-sm text-gray-600 leading-relaxed mt-0.5">{s.text}</p>
              </div>
            </div>
            <MockScreen scene={s.scene} playKey={i} animate={false} className="border border-gray-200" />
          </li>
        ))}
      </ol>

      {(tutorial.tips?.length || tutorial.pitfalls?.length) ? (
        <div className="avoid-break grid grid-cols-2 gap-4 mt-6">
          {tutorial.tips?.length ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="font-black text-amber-800 text-sm mb-2">💡 Astuces</p>
              <ul className="space-y-1 text-[13px] text-amber-900/80 list-disc pl-4">
                {tutorial.tips.map((x) => <li key={x}>{x}</li>)}
              </ul>
            </div>
          ) : <div />}
          {tutorial.pitfalls?.length ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="font-black text-red-800 text-sm mb-2">⚠️ Erreurs à éviter</p>
              <ul className="space-y-1 text-[13px] text-red-900/80 list-disc pl-4">
                {tutorial.pitfalls.map((x) => <li key={x}>{x}</li>)}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
