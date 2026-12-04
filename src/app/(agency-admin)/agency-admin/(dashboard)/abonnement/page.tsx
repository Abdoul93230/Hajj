import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import {
  ACTIVATION_FEE,
  GRACE_DAYS,
  PLANS,
  SMS_PER_PILGRIM,
  SUBSCRIPTION_KIND_LABELS,
  formatFcfa,
  normalizePlan,
  planName,
  pricePerPilgrim,
} from "@/lib/plans";
import {
  balanceDue,
  computeAccess,
  countPeriodPilgrims,
  countPeriodSms,
  periodLimit,
  smsLimit,
} from "@/lib/subscription";
import { PLATFORM_CONTACT_EMAIL, PLATFORM_CONTACT_PHONE, PLATFORM_NAME } from "@/lib/platform-brand";

export const metadata: Metadata = { title: "Mon abonnement" };

function fmt(d: Date) {
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}
/** endsAt est exclusif : dernier jour couvert. */
function lastDay(d: Date) {
  return fmt(new Date(d.getTime() - 1));
}

const STATE_UI: Record<string, { label: string; cls: string }> = {
  ACTIVE:  { label: "Actif",               cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  TRIAL:   { label: "Essai gratuit",       cls: "bg-blue-50 text-blue-700 border-blue-200" },
  GRACE:   { label: "Délai de grâce",      cls: "bg-orange-50 text-orange-700 border-orange-200" },
  EXPIRED: { label: "Lecture seule",       cls: "bg-red-50 text-red-700 border-red-200" },
};

export default async function SubscriptionPage() {
  const session = await getSession();
  if (!session || session.role !== "AGENCY_ADMIN") redirect("/agency-admin");

  const [tenant, subscriptions] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: session.tenantId },
      select: {
        status: true, name: true,
        activationPaidAt: true, activationWaived: true, activationPrice: true,
      },
    }),
    prisma.subscription.findMany({
      where: { tenantId: session.tenantId, status: "ACTIVE" },
      orderBy: { startsAt: "desc" },
    }),
  ]);
  if (!tenant) redirect("/agency-admin/login");

  const access = computeAccess(tenant.status, subscriptions);
  const periods = await Promise.all(
    subscriptions.map(async (s) => ({
      sub: s,
      used: await countPeriodPilgrims(session.tenantId, s),
      limit: periodLimit(s),
      smsUsed: await countPeriodSms(session.tenantId, s),
      smsLimit: smsLimit(s),
    }))
  );

  const reference = access.current ?? access.lastEnded ?? access.next;
  const referencePlan = reference ? normalizePlan(reference.plan) : null;
  const activationDue = !tenant.activationPaidAt && !tenant.activationWaived;
  const state = STATE_UI[access.state];
  const whatsapp = PLATFORM_CONTACT_PHONE.replace(/[^\d]/g, "");
  const renewalText = encodeURIComponent(
    `Bonjour ${PLATFORM_NAME}, je souhaite renouveler l'abonnement de l'agence ${tenant.name}.`
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* ── Formule en cours ── */}
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Formule</p>
            <h2 className="text-2xl font-black text-gray-900 mt-1">
              {reference ? planName(reference.plan) : "—"}
            </h2>
            {reference && (
              <p className="text-gray-500 text-sm mt-1">
                {SUBSCRIPTION_KIND_LABELS[reference.kind]} · du{" "}
                {fmt(reference.startsAt)} au {lastDay(reference.endsAt)}
              </p>
            )}
          </div>
          {state && (
            <span className={`text-sm font-bold px-3 py-1 rounded-full border ${state.cls}`}>{state.label}</span>
          )}
        </div>

        <div className="mt-5 text-sm text-gray-700 bg-gray-50 rounded-xl p-4 leading-relaxed">
          {access.state === "ACTIVE" || access.state === "TRIAL" ? (
            <>
              Votre accès est complet jusqu&apos;au <strong>{lastDay(access.current!.endsAt)}</strong> (
              {access.daysLeft} jours).{" "}
              {access.next
                ? `Votre renouvellement (à partir du ${fmt(access.next.startsAt)}) est déjà enregistré : il prend le relais automatiquement.`
                : "Pensez à renouveler avant l'échéance : un abonnement anticipé démarre exactement à la fin du précédent."}
            </>
          ) : access.state === "UNREGULATED" ? (
            <>Votre abonnement est en cours de mise en place par l&apos;équipe {PLATFORM_NAME}. Votre accès est complet.</>
          ) : access.state === "GRACE" ? (
            <>
              Votre abonnement est échu. Vous gardez un accès complet jusqu&apos;au{" "}
              <strong>{fmt(access.graceEndsAt!)}</strong> ({access.daysLeft} jours). Ensuite, l&apos;espace passera en
              lecture seule.
            </>
          ) : (
            <>
              Votre espace est en <strong>lecture seule</strong> : vous consultez et imprimez tout (registre, reçus,
              badges), mais vous ne pouvez plus créer ni modifier. Vos pèlerins gardent l&apos;accès à leur portail.
              Aucune donnée n&apos;est supprimée.
            </>
          )}
        </div>

        <p className="text-xs text-gray-500 mt-3">
          Mise en service :{" "}
          {tenant.activationPaidAt
            ? `réglée le ${fmt(tenant.activationPaidAt)} — payée une seule fois, à vie.`
            : tenant.activationWaived
              ? "offerte."
              : `${formatFcfa(tenant.activationPrice ?? ACTIVATION_FEE)} à régler (une seule fois, à vie).`}
        </p>
        <p className="text-xs text-gray-400 mt-1">
          À l&apos;échéance : {GRACE_DAYS} jours de délai de grâce avec accès complet, puis lecture seule jusqu&apos;au
          renouvellement — vos données sont conservées.
        </p>
      </section>

      {/* ── Quotas par saison ── */}
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
        <div className="px-6 py-4 border-b border-gray-100">
          <h3 className="font-bold text-gray-900">Pèlerins par période d&apos;abonnement</h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Chaque abonnement couvre 12 mois avec son propre quota : il compte les pèlerins inscrits pendant cette
            période. Vos données passées restent consultables via le sélecteur « Saison ».
          </p>
        </div>
        {periods.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">Aucun abonnement enregistré.</p>
        ) : (
          <div className="divide-y divide-gray-50">
            {periods.map(({ sub, used, limit, smsUsed, smsLimit: smsMax }) => {
              const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
              return (
                <div key={sub.id} className="px-6 py-4 flex flex-wrap items-center gap-4">
                  <div className="w-48">
                    <p className="font-bold text-gray-900 text-sm">
                      {sub.startsAt.toLocaleDateString("fr-FR")} → {new Date(sub.endsAt.getTime() - 1).toLocaleDateString("fr-FR")}
                    </p>
                    <p className="text-xs text-gray-400">{planName(sub.plan)}</p>
                  </div>
                  <div className="flex-1 min-w-[200px]">
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-gray-700 font-semibold">
                        {used} / {limit === null ? "illimité" : limit} pèlerins
                      </span>
                      {limit !== null && (
                        <span className={pct >= 100 ? "text-red-600 font-bold" : "text-gray-400"}>
                          {pct >= 100 ? "Quota atteint" : `${limit - used} place${limit - used > 1 ? "s" : ""} restante${limit - used > 1 ? "s" : ""}`}
                        </span>
                      )}
                    </div>
                    {limit !== null && (
                      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-primary"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                    {sub.extraPilgrims > 0 && (
                      <p className="text-xs text-gray-400 mt-1">dont {sub.extraPilgrims} place(s) d&apos;extension</p>
                    )}
                    <p className="text-xs text-gray-500 mt-1">
                      SMS : {smsUsed} / {smsMax === null ? "illimité" : smsMax} utilisés
                      {smsMax !== null && smsUsed >= smsMax && (
                        <span className="text-red-600 font-semibold"> — crédit épuisé (les SMS automatiques continuent)</span>
                      )}
                    </p>
                  </div>
                  <div className="text-right text-xs text-gray-500 w-36">
                    {sub.price > 0 ? formatFcfa(sub.price) : SUBSCRIPTION_KIND_LABELS[sub.kind]}
                    {sub.price > 0 && (
                      <p className={balanceDue(sub) === 0 ? "text-emerald-600" : "text-amber-600 font-semibold"}>
                        {balanceDue(sub) === 0
                          ? "Réglé"
                          : sub.paidAt || sub.amountPaid > 0
                            ? `Reste ${formatFcfa(balanceDue(sub))} à régler`
                            : "En attente de règlement"}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Formules & renouvellement ── */}
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h3 className="font-bold text-gray-900">Renouveler ou changer de pack</h3>
        <p className="text-sm text-gray-500 mt-1">
          Toutes les fonctionnalités sont incluses dans chaque pack : seul le nombre de pèlerins change. En cours de
          saison, passer au pack supérieur ne coûte que la différence.
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
          {Object.values(PLANS).map((p) => {
            const current = referencePlan === p.code;
            const perPilgrim = pricePerPilgrim(p);
            return (
              <div
                key={p.code}
                className={`rounded-xl border p-4 ${current ? "border-primary bg-primary/5" : "border-gray-100"}`}
              >
                <p className="font-bold text-gray-900 text-sm">
                  {p.pilgrimQuota === null ? "Réseau" : `${p.pilgrimQuota} pèlerins`}
                </p>
                <p className="text-lg font-black text-gray-900 mt-1">
                  {p.onQuote && <span className="text-xs font-medium text-gray-400">dès </span>}
                  {formatFcfa(p.seasonPrice)}
                </p>
                <p className="text-xs text-gray-400">par saison (12 mois)</p>
                <p className="text-xs text-gray-500 mt-2">
                  {perPilgrim ? `≈ ${formatFcfa(perPilgrim)} / pèlerin` : "Pèlerins illimités, plusieurs agences"}
                </p>
                <p className="text-xs text-gray-500">
                  {p.smsIncluded === null ? "SMS illimités" : `${p.smsIncluded.toLocaleString("fr-FR")} SMS inclus`}
                </p>
                {p.customDomain && <p className="text-xs text-gray-500">Domaine propre inclus</p>}
                {current && <p className="text-xs font-bold text-primary mt-2">Votre pack</p>}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-gray-400 mt-3">
          SMS inclus : {SMS_PER_PILGRIM} par pèlerin du pack et par saison (inscription, versements, annonces). Les
          SMS automatiques à vos pèlerins ne s&apos;arrêtent jamais ; les e-mails sont illimités.
          {activationDue && ` Mise en service : ${formatFcfa(tenant.activationPrice ?? ACTIVATION_FEE)}, payée une seule fois.`}
        </p>
        <p className="text-sm text-gray-600 mt-4">
          Paiement par mobile money (Airtel Money, Moov Money, Zamani Cash…), virement ou espèces. Contactez
          l&apos;équipe {PLATFORM_NAME} : votre abonnement est activé dès réception.
        </p>
        <div className="flex flex-wrap gap-3 mt-4">
          {whatsapp && (
            <a
              href={`https://wa.me/${whatsapp}?text=${renewalText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              WhatsApp {PLATFORM_CONTACT_PHONE}
            </a>
          )}
          <a
            href={`mailto:${PLATFORM_CONTACT_EMAIL}?subject=${encodeURIComponent(`Abonnement — ${tenant.name}`)}`}
            className="px-4 py-2 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800"
          >
            {PLATFORM_CONTACT_EMAIL}
          </a>
        </div>
      </section>
    </div>
  );
}
