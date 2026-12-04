"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_PERIOD_MONTHS,
  DEFAULT_TRIAL_DAYS,
  GRACE_DAYS,
  PAYMENT_METHOD_LABELS,
  PLANS,
  PLAN_CODES,
  SMS_ALERT_RATIO,
  SUBSCRIPTION_KIND_LABELS,
  addMonths,
  formatFcfa,
  isPlanCode,
  planName,
  upgradeDifference,
} from "@/lib/plans";
import type { SerializedAccess, SerializedSubscription } from "@/lib/subscription";
import { ACCESS_BADGE } from "../access-badge";

type Props = {
  tenantId: string;
  access: SerializedAccess;
  subscriptions: SerializedSubscription[];
  /** Pèlerins actifs inscrits pendant chaque période, par id d'abonnement. */
  usage: Record<string, number>;
  /** SMS facturés envoyés pendant chaque période, par id d'abonnement. */
  smsUsage: Record<string, number>;
};

/** Montant encaissé (les abonnements antérieurs à `amountPaid` n'ont que `paidAt`). */
function paidOf(s: SerializedSubscription): number {
  if (s.amountPaid > 0) return s.amountPaid;
  return s.paidAt ? s.price : 0;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}
/** endsAt est exclusif : on affiche le dernier jour couvert. */
function lastDay(iso: string) {
  return fmtDate(new Date(new Date(iso).getTime() - 1).toISOString());
}
function toDateInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function fromDateInput(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}
/** Dernier jour inclus d'une période de 12 mois démarrant le `start`. */
function defaultLastDay(start: Date) {
  return new Date(addMonths(start, DEFAULT_PERIOD_MONTHS).getTime() - DAY_MS);
}
/** Champ « dernier jour inclus » → instant de fin exclusif (lendemain 00:00). */
function inclusiveEndToIso(value: string) {
  const d = fromDateInput(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).toISOString();
}

/**
 * Démarrage proposé pour un renouvellement : à la fin du dernier abonnement si
 * l'agence est encore couverte ou en délai de grâce (pas de trou, pas de jour
 * perdu), sinon aujourd'hui (l'agence était passée en lecture seule).
 */
function suggestedStart(subscriptions: SerializedSubscription[]): Date {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const latestEnd = subscriptions
    .filter((s) => s.status === "ACTIVE")
    .map((s) => new Date(s.endsAt))
    .sort((a, b) => b.getTime() - a.getTime())[0];
  if (latestEnd && latestEnd.getTime() >= Date.now() - GRACE_DAYS * DAY_MS) return latestEnd;
  return today;
}

export default function SubscriptionPanel({ tenantId, access, subscriptions, usage, smsUsage }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<SerializedSubscription | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const badge = ACCESS_BADGE[access.state] ?? ACCESS_BADGE.UNREGULATED;
  const hasActive = subscriptions.some((s) => s.status === "ACTIVE");

  async function patch(sub: SerializedSubscription, body: Record<string, unknown>) {
    setBusy(sub.id);
    setError("");
    try {
      const res = await fetch(`/api/superadmin/tenants/${tenantId}/subscriptions/${sub.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Erreur HTTP ${res.status}`);
      else router.refresh();
    } finally {
      setBusy(null);
    }
  }

  function cancel(sub: SerializedSubscription) {
    const reason = window.prompt(
      `Annuler l'abonnement ${fmtDate(sub.startsAt)} → ${lastDay(sub.endsAt)} ? Plus aucun pèlerin ne pourra être inscrit sur cette période.\nMotif (facultatif) :`
    );
    if (reason === null) return;
    patch(sub, { status: "CANCELLED", cancelReason: reason });
  }

  return (
    <div className="bg-gray-800 border border-gray-700 rounded-2xl">
      <div className="px-5 py-4 border-b border-gray-700 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-white font-semibold text-sm">Abonnement & quotas</h2>
            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${badge.cls}`}>{badge.label}</span>
          </div>
          <p className="text-gray-400 text-xs mt-1">{accessSummary(access)}</p>
        </div>
        <button
          onClick={() => setEditing("new")}
          className="bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold text-sm px-4 py-2 rounded-xl transition-colors"
        >
          {hasActive ? "Renouveler" : "Nouvel abonnement"}
        </button>
      </div>

      {error && (
        <p role="alert" className="mx-5 mt-4 text-xs text-red-300 bg-red-500/10 border border-red-500/30 px-3 py-2 rounded-xl">
          {error}
        </p>
      )}

      {subscriptions.length === 0 ? (
        <p className="text-gray-500 text-sm text-center py-8 px-5">
          Aucun abonnement : l&apos;agence fonctionne sans limite tant qu&apos;elle n&apos;est pas régularisée
          (script de conformité ou abonnement saisi ici).
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-700/50">
                {["Période", "Pack", "Pèlerins inscrits", "SMS", "Montant", ""].map((h) => (
                  <th key={h} className="text-left text-gray-500 text-xs font-semibold uppercase px-4 py-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700/40">
              {subscriptions.map((s) => {
                const cancelled = s.status === "CANCELLED";
                const limit = s.pilgrimQuota === null ? null : s.pilgrimQuota + s.extraPilgrims;
                const used = usage[s.id] ?? 0;
                const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
                const isCurrent = access.current?.id === s.id;
                return (
                  <tr key={s.id} className={cancelled ? "opacity-50" : ""}>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="text-white text-sm font-semibold">
                        {fmtDate(s.startsAt)} → {lastDay(s.endsAt)}
                        {isCurrent && <span className="ml-2 text-[10px] text-emerald-400 font-bold uppercase">en cours</span>}
                      </p>
                      <p className="text-gray-500 text-[11px]">{SUBSCRIPTION_KIND_LABELS[s.kind]}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-200 text-sm">
                      {planName(s.plan)}
                      {cancelled && (
                        <p className="text-red-400 text-[11px]">Annulé{s.cancelReason ? ` — ${s.cancelReason}` : ""}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 min-w-[150px]">
                      <p className={`text-sm font-semibold ${limit !== null && used > limit ? "text-red-400" : "text-gray-200"}`}>
                        {used} / {limit === null ? "∞" : limit}
                        {s.extraPilgrims > 0 && (
                          <span className="text-amber-400 text-[11px] font-normal ml-1">(+{s.extraPilgrims} ext.)</span>
                        )}
                      </p>
                      {limit !== null && (
                        <div className="bg-gray-700 rounded-full h-1 mt-1">
                          <div
                            className={`h-1 rounded-full ${pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 min-w-[120px]">
                      <SmsCell used={smsUsage[s.id] ?? 0} included={s.smsIncluded} extra={s.extraSms} />
                    </td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">
                      <p className="text-gray-200">{formatFcfa(s.price)}</p>
                      {s.price > 0 &&
                        (paidOf(s) >= s.price ? (
                          <p className="text-emerald-400 text-[11px]">
                            Encaissé{s.paidAt ? ` le ${fmtDate(s.paidAt)}` : ""}
                            {s.paymentRef ? ` · ${s.paymentRef}` : ""}
                          </p>
                        ) : (
                          <p className="text-amber-400 text-[11px] font-semibold">
                            {paidOf(s) > 0
                              ? `Reste ${formatFcfa(s.price - paidOf(s))} à encaisser`
                              : "Non encaissé"}
                          </p>
                        ))}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        {!cancelled && (
                          <button
                            onClick={() => setEditing(s)}
                            className="text-xs font-semibold text-amber-400 hover:text-amber-300"
                          >
                            Gérer
                          </button>
                        )}
                        {cancelled ? (
                          <button
                            disabled={busy === s.id}
                            onClick={() => patch(s, { status: "ACTIVE" })}
                            className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 disabled:opacity-40"
                          >
                            Réactiver
                          </button>
                        ) : (
                          <button
                            disabled={busy === s.id}
                            onClick={() => cancel(s)}
                            className="text-xs font-semibold text-gray-500 hover:text-red-400 disabled:opacity-40"
                          >
                            Annuler
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-gray-600 text-[11px] px-5 py-3 border-t border-gray-700/50">
        Un abonnement couvre {DEFAULT_PERIOD_MONTHS} mois à partir de sa date de début ; son quota compte les pèlerins
        inscrits pendant cette période, son crédit SMS les SMS envoyés pendant cette période (les SMS automatiques
        au pèlerin ne sont jamais bloqués, seuls les envois groupés s&apos;arrêtent à crédit épuisé). Échéance → {GRACE_DAYS} jours de grâce (accès complet) → lecture seule. Les
        données ne sont jamais supprimées et le portail pèlerin reste ouvert.
      </p>

      {editing && (
        <SubscriptionModal
          tenantId={tenantId}
          subscription={editing === "new" ? null : editing}
          defaultStart={suggestedStart(subscriptions)}
          used={editing === "new" ? 0 : usage[editing.id] ?? 0}
          smsUsed={editing === "new" ? 0 : smsUsage[editing.id] ?? 0}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function SmsCell({ used, included, extra }: { used: number; included: number | null; extra: number }) {
  if (included === null) {
    return <p className="text-gray-200 text-sm font-semibold">{used} / ∞</p>;
  }
  const limit = included + extra;
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const tone = used >= limit ? "bg-red-500" : used >= limit * SMS_ALERT_RATIO ? "bg-amber-500" : "bg-emerald-500";
  return (
    <>
      <p className={`text-sm font-semibold ${used >= limit ? "text-red-400" : "text-gray-200"}`}>
        {used} / {limit}
        {extra > 0 && <span className="text-amber-400 text-[11px] font-normal ml-1">(+{extra} offerts)</span>}
      </p>
      <div className="bg-gray-700 rounded-full h-1 mt-1">
        <div className={`h-1 rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </>
  );
}

function accessSummary(a: SerializedAccess): string {
  switch (a.state) {
    case "ACTIVE":
    case "TRIAL": {
      const c = a.current!;
      const base = `${planName(c.plan)} jusqu'au ${lastDay(c.endsAt)} (${a.daysLeft} j).`;
      if (a.next) return `${base} Renouvellement déjà enregistré à partir du ${fmtDate(a.next.startsAt)}.`;
      return a.renewalDue ? `${base} Renouvellement à prévoir.` : base;
    }
    case "GRACE":
      return `Échu le ${lastDay(a.lastEnded!.endsAt)} — lecture seule le ${fmtDate(a.graceEndsAt)} (${a.daysLeft} j).`;
    case "EXPIRED":
      return a.next
        ? `Aucun droit en cours : le prochain abonnement démarre le ${fmtDate(a.next.startsAt)}.`
        : `Échu${a.lastEnded ? ` le ${lastDay(a.lastEnded.endsAt)}` : ""} : l'agence est en lecture seule.`;
    case "SUSPENDED":
      return "Agence suspendue manuellement : aucun accès à l'espace de gestion.";
    default:
      return "Agence antérieure au système d'abonnement : aucune limite appliquée.";
  }
}

// ─── Modale création / gestion ───────────────────────────────────────────────

function SubscriptionModal({
  tenantId,
  subscription,
  defaultStart,
  used,
  smsUsed,
  onClose,
  onSaved,
}: {
  tenantId: string;
  subscription: SerializedSubscription | null;
  defaultStart: Date;
  used: number;
  smsUsed: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = subscription === null;

  // Abonnement de l'ancienne grille : aucun pack présélectionné tant qu'on ne
  // choisit pas d'en changer (ses quotas figés restent inchangés).
  const [plan, setPlan] = useState<string>(subscription?.plan ?? "PACK_50");
  const [kind, setKind] = useState<string>(subscription?.kind ?? "PAID");
  const [trialDays, setTrialDays] = useState(DEFAULT_TRIAL_DAYS);
  const [startsAt, setStartsAt] = useState(
    toDateInput(subscription ? new Date(subscription.startsAt) : defaultStart)
  );
  const [endsAt, setEndsAt] = useState(
    toDateInput(
      subscription ? new Date(new Date(subscription.endsAt).getTime() - 1) : defaultLastDay(defaultStart)
    )
  );
  const [extra, setExtra] = useState(subscription?.extraPilgrims ?? 0);
  const [price, setPrice] = useState<string>(
    subscription ? String(subscription.price) : String(PLANS.PACK_50.seasonPrice)
  );
  const [smsIncluded, setSmsIncluded] = useState<string>(
    subscription
      ? subscription.smsIncluded === null ? "" : String(subscription.smsIncluded)
      : String(PLANS.PACK_50.smsIncluded ?? "")
  );
  const [extraSms, setExtraSms] = useState(subscription?.extraSms ?? 0);
  // Nouvel abonnement : « encaissé » ; existant : « encaisser le reste dû »
  const [paid, setPaid] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(subscription?.paymentMethod ?? "MOBILE_MONEY");
  const [paymentRef, setPaymentRef] = useState(subscription?.paymentRef ?? "");
  const [paidAt, setPaidAt] = useState(
    toDateInput(subscription?.paidAt ? new Date(subscription.paidAt) : new Date())
  );
  const [notes, setNotes] = useState(subscription?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const planChanged = !isNew && plan !== subscription.plan;
  // Pack de l'ancienne grille non modifié : on affiche ses quotas figés
  const planDef = isPlanCode(plan) ? PLANS[plan] : null;
  const baseQuota = planDef ? planDef.pilgrimQuota : subscription?.pilgrimQuota ?? null;
  const limit = baseQuota === null ? null : baseQuota + extra;
  const convertingTrial = !isNew && subscription.kind === "TRIAL" && kind !== "TRIAL";
  const alreadyPaid = subscription ? paidOf(subscription) : 0;
  const priceNumber = Number(price) || 0;
  const due = Math.max(0, priceNumber - alreadyPaid);
  const smsLimit = smsIncluded === "" ? null : Number(smsIncluded) + extraSms;

  function onStart(value: string) {
    setStartsAt(value);
    // Nouvel abonnement : la fin suit le début (12 mois)
    if (isNew && value) setEndsAt(toDateInput(defaultLastDay(fromDateInput(value))));
  }
  function onPlan(code: string) {
    if (!isPlanCode(code)) return;
    setPlan(code);
    setSmsIncluded(PLANS[code].smsIncluded === null ? "" : String(PLANS[code].smsIncluded));
    if (kind !== "PAID") return;
    if (isNew || subscription?.kind !== "PAID") {
      // Prix catalogue proposé (modifiable : remise, devis…)
      setPrice(String(PLANS[code].seasonPrice));
    } else {
      // Changement de pack en cours de saison : l'agence paie la différence
      // (jamais de remboursement automatique en cas de pack inférieur).
      setPrice(String(subscription.price + upgradeDifference(subscription.price, code)));
    }
  }
  function onKind(k: string) {
    setKind(k);
    setPrice(k === "PAID" ? String(planDef?.seasonPrice ?? subscription?.price ?? 0) : "0");
    if (!isNew && subscription.kind === "TRIAL") {
      // Conversion d'un essai : 12 mois à partir d'aujourd'hui, l'essai est offert en plus.
      setEndsAt(
        toDateInput(k === "TRIAL" ? new Date(new Date(subscription.endsAt).getTime() - 1) : defaultLastDay(new Date()))
      );
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    // Nouvel abonnement : encaissé ou non. Existant : on n'envoie l'encaissement
    // que s'il est demandé (reste dû) — sinon le montant déjà encaissé est conservé.
    const payment = paid
      ? { paid: true, paymentMethod, paymentRef, paidAt: fromDateInput(paidAt).toISOString() }
      : isNew
        ? { paid: false }
        : {};
    const sms = { smsIncluded: smsIncluded === "" ? null : Number(smsIncluded), extraSms };
    const period =
      isNew && kind === "TRIAL"
        ? { startsAt: fromDateInput(startsAt).toISOString(), trialDays }
        : { startsAt: fromDateInput(startsAt).toISOString(), endsAt: inclusiveEndToIso(endsAt) };
    const body: Record<string, unknown> = isNew
      ? { plan, kind, ...period, extraPilgrims: extra, ...sms, price, notes, ...payment }
      : {
          ...(planChanged && { plan }),
          ...(kind !== "LEGACY" && kind !== subscription.kind && { kind }),
          ...period,
          extraPilgrims: extra,
          // Le crédit inclus ne s'écrit que s'il change (pack modifié ou devis)
          ...(planChanged || sms.smsIncluded !== subscription.smsIncluded ? { smsIncluded: sms.smsIncluded } : {}),
          extraSms,
          price,
          notes,
          ...payment,
        };
    try {
      const res = await fetch(
        isNew
          ? `/api/superadmin/tenants/${tenantId}/subscriptions`
          : `/api/superadmin/tenants/${tenantId}/subscriptions/${subscription.id}`,
        { method: isNew ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? `Erreur HTTP ${res.status}`);
      else onSaved();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setSaving(false);
    }
  }

  const input =
    "w-full bg-gray-900 border border-gray-600 text-white text-sm rounded-xl px-3 py-2 focus:outline-none focus:border-amber-500";
  const label = "block text-gray-400 text-xs font-semibold mb-1.5";

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <form
        onSubmit={submit}
        className="bg-gray-800 border border-gray-700 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl"
      >
        <div className="px-6 py-4 border-b border-gray-700">
          <h3 className="text-white font-bold">{isNew ? "Nouvel abonnement" : "Gérer l'abonnement"}</h3>
          <p className="text-gray-500 text-xs mt-0.5">
            {isNew
              ? `${DEFAULT_PERIOD_MONTHS} mois à partir de la date de début. Un renouvellement démarre à la fin du précédent.`
              : "Changement de pack, extension de quota, crédit SMS, prolongation, encaissement."}
          </p>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div>
            <label className={label}>Type</label>
            {kind === "LEGACY" ? (
              <p className="text-gray-300 text-sm py-2">{SUBSCRIPTION_KIND_LABELS.LEGACY}</p>
            ) : (
              <select value={kind} onChange={(e) => onKind(e.target.value)} className={input}>
                {["PAID", "TRIAL", "COMPLIMENTARY"].map((k) => (
                  <option key={k} value={k}>{SUBSCRIPTION_KIND_LABELS[k]}</option>
                ))}
              </select>
            )}
            {convertingTrial && (
              <p className="text-emerald-400 text-xs mt-1.5">
                Conversion de l&apos;essai : {DEFAULT_PERIOD_MONTHS} mois à partir d&apos;aujourd&apos;hui, les jours
                d&apos;essai sont offerts en plus.
              </p>
            )}
          </div>

          <div>
            <label className={label}>Pack</label>
            {!isNew && !isPlanCode(subscription.plan) && (
              <p className="text-gray-400 text-xs mb-2">
                Actuel : {planName(subscription.plan)} — quotas figés. Choisir un pack ci-dessous le remplace.
              </p>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PLAN_CODES.map((code) => {
                const p = PLANS[code];
                const active = plan === code;
                return (
                  <button
                    type="button"
                    key={code}
                    onClick={() => onPlan(code)}
                    className={`text-left rounded-xl border px-3 py-2 transition-colors ${
                      active ? "border-amber-500 bg-amber-500/10" : "border-gray-600 hover:border-gray-500"
                    }`}
                  >
                    <p className={`text-xs font-bold ${active ? "text-amber-400" : "text-gray-200"}`}>{p.name}</p>
                    <p className="text-gray-500 text-[11px]">
                      {p.pilgrimQuota === null ? "Illimité" : `${p.pilgrimQuota} pèlerins`}
                    </p>
                    <p className="text-gray-500 text-[11px]">
                      {p.onQuote ? "dès " : ""}
                      {formatFcfa(p.seasonPrice)}
                    </p>
                  </button>
                );
              })}
            </div>
            {planChanged && kind === "PAID" && isPlanCode(plan) && (
              <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 rounded-xl mt-2">
                {upgradeDifference(subscription.price, plan) > 0
                  ? `Changement de pack : ${formatFcfa(upgradeDifference(subscription.price, plan))} de différence à encaisser (les dates ne changent pas).`
                  : "Pack inférieur ou égal : aucune différence à encaisser, pas de remboursement automatique."}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={label}>Début</label>
              <input type="date" value={startsAt} onChange={(e) => onStart(e.target.value)} className={input} />
            </div>
            {isNew && kind === "TRIAL" ? (
              <div>
                <label className={label}>Durée de l&apos;essai (jours)</label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={trialDays}
                  onChange={(e) => setTrialDays(Number(e.target.value))}
                  className={input}
                />
              </div>
            ) : (
              <div>
                <label className={label}>Fin (dernier jour inclus)</label>
                <input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={input} />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={label}>Extension de quota (pèlerins en plus)</label>
              <input
                type="number"
                min={0}
                value={extra}
                disabled={baseQuota === null}
                onChange={(e) => setExtra(Math.max(0, Number(e.target.value)))}
                className={`${input} disabled:opacity-40`}
              />
            </div>
            <div>
              <label className={label}>Quota de la période</label>
              <p className="text-white text-sm font-bold py-2">
                {limit === null ? "Illimité" : `${limit} pèlerins`}
                {!isNew && limit !== null && (
                  <span className={`ml-2 text-xs font-normal ${used > limit ? "text-red-400" : "text-gray-500"}`}>
                    ({used} déjà inscrits)
                  </span>
                )}
              </p>
            </div>
          </div>
          {!isNew && limit !== null && used > limit && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-xl">
              Le quota sera inférieur aux pèlerins déjà inscrits : rien n&apos;est supprimé, mais l&apos;agence ne
              pourra plus en ajouter sur cette période.
            </p>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={label}>SMS inclus {planDef?.onQuote ? "(sur devis)" : ""}</label>
              <input
                type="number"
                min={0}
                value={smsIncluded}
                placeholder="Illimité"
                onChange={(e) => setSmsIncluded(e.target.value)}
                className={input}
              />
            </div>
            <div>
              <label className={label}>SMS offerts en plus</label>
              <input
                type="number"
                min={0}
                value={extraSms}
                onChange={(e) => setExtraSms(Math.max(0, Number(e.target.value)))}
                className={input}
              />
            </div>
          </div>
          <p className="text-gray-500 text-xs -mt-2">
            Crédit de la période : {smsLimit === null ? "illimité" : `${smsLimit} SMS`}
            {!isNew && ` · ${smsUsed} déjà envoyés`}
            {!isNew && smsLimit !== null && (
              <span className="ml-2">
                {[100, 500].map((n) => (
                  <button
                    type="button"
                    key={n}
                    onClick={() => setExtraSms((v) => v + n)}
                    className="ml-1 text-amber-400 hover:text-amber-300 font-semibold"
                  >
                    +{n}
                  </button>
                ))}
              </span>
            )}
          </p>

          <div>
            <label className={label}>Montant (FCFA)</label>
            <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} className={input} />
          </div>

          <div className="rounded-xl border border-gray-700 p-3 space-y-3">
            {!isNew && (
              <p className="text-xs text-gray-400">
                Déjà encaissé : <strong className="text-gray-200">{formatFcfa(alreadyPaid)}</strong>
                {due > 0 ? (
                  <span className="text-amber-400 font-semibold"> · reste {formatFcfa(due)}</span>
                ) : (
                  <span className="text-emerald-400"> · réglé</span>
                )}
                {alreadyPaid > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm("Annuler l'encaissement saisi par erreur ?")) return;
                      const res = await fetch(
                        `/api/superadmin/tenants/${tenantId}/subscriptions/${subscription.id}`,
                        { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paid: false }) }
                      );
                      if (res.ok) onSaved();
                    }}
                    className="ml-2 text-gray-500 hover:text-red-400 underline"
                  >
                    annuler l&apos;encaissement
                  </button>
                )}
              </p>
            )}
            {(isNew || due > 0) && (
              <label className="flex items-center gap-2 text-sm text-gray-200">
                <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
                {isNew ? "Montant encaissé" : `Encaisser le reste (${formatFcfa(due)})`}
              </label>
            )}
            {paid && (
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                  className={input}
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className={input} />
                <input
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="Référence (n° transaction, chèque…)"
                  className={`${input} col-span-2`}
                />
              </div>
            )}
          </div>

          <div>
            <label className={label}>Notes internes</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={input} />
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-700 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-gray-700 text-gray-300 text-sm font-medium hover:bg-gray-600"
          >
            Fermer
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-amber-500 text-gray-900 text-sm font-semibold hover:bg-amber-400 disabled:opacity-50"
          >
            {saving ? "Enregistrement…" : isNew ? "Enregistrer l'abonnement" : "Enregistrer"}
          </button>
        </div>
      </form>
    </div>
  );
}
