import "server-only";
import type { Subscription } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { GRACE_DAYS, RENEWAL_REMINDER_DAYS, SMS_ALERT_RATIO } from "@/lib/plans";

// ─── Moteur d'abonnement ─────────────────────────────────────────────────────
//
// Calculé À LA DEMANDE à partir des abonnements (aucune tâche planifiée) : une
// échéance prend effet à la seconde près, une réactivation aussi.
//
// États d'accès d'une agence :
//   ACTIVE       abonnement en cours                      → accès complet
//   TRIAL        essai en cours                           → accès complet
//   GRACE        échu depuis moins de GRACE_DAYS          → accès complet + alerte
//   EXPIRED      échu au-delà du délai de grâce           → LECTURE SEULE
//   UNREGULATED  aucun abonnement enregistré (agence antérieure au système,
//                tant que le script de conformité n'est pas passé)
//                                                         → comportement historique
//   SUSPENDED    statut administratif SUSPENDED/CANCELLED → bloqué (inchangé)
//
// Principe : en lecture seule, l'agence consulte, imprime reçus et badges, mais
// ne crée ni ne modifie plus rien. Le portail pèlerin n'est JAMAIS coupé : un
// pèlerin ne doit pas perdre son badge à Mina parce que son agence a oublié de
// renouveler.

export type AccessState = "ACTIVE" | "TRIAL" | "GRACE" | "EXPIRED" | "UNREGULATED" | "SUSPENDED";

export type TenantAccess = {
  state: AccessState;
  canWrite: boolean;
  /** Abonnement couvrant aujourd'hui (ACTIVE / TRIAL). */
  current: Subscription | null;
  /** Dernier abonnement échu (GRACE / EXPIRED). */
  lastEnded: Subscription | null;
  /** Prochain abonnement déjà enregistré (renouvellement anticipé). */
  next: Subscription | null;
  /** Jours restants avant échéance (ACTIVE / TRIAL) ou avant lecture seule (GRACE). */
  daysLeft: number | null;
  graceEndsAt: Date | null;
  /** Échéance proche sans renouvellement déjà enregistré. */
  renewalDue: boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function daysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
}

export function graceEnd(sub: Pick<Subscription, "endsAt">): Date {
  return new Date(sub.endsAt.getTime() + GRACE_DAYS * DAY_MS);
}

/** Calcul pur (testable, réutilisé par la console superadmin en liste). */
export function computeAccess(
  tenantStatus: string,
  subscriptions: Subscription[],
  now: Date = new Date()
): TenantAccess {
  const base = {
    current: null,
    lastEnded: null,
    next: null,
    daysLeft: null,
    graceEndsAt: null,
    renewalDue: false,
  };

  if (tenantStatus === "SUSPENDED" || tenantStatus === "CANCELLED") {
    return { ...base, state: "SUSPENDED", canWrite: false };
  }
  if (tenantStatus === "PLATFORM") {
    return { ...base, state: "ACTIVE", canWrite: true };
  }

  const live = subscriptions.filter((s) => s.status === "ACTIVE");
  if (subscriptions.length === 0) {
    return { ...base, state: "UNREGULATED", canWrite: true };
  }

  const t = now.getTime();
  const current =
    live
      .filter((s) => s.startsAt.getTime() <= t && t < s.endsAt.getTime())
      .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())[0] ?? null;
  const next =
    live
      .filter((s) => s.startsAt.getTime() > t)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0] ?? null;

  if (current) {
    const daysLeft = daysBetween(now, current.endsAt);
    // Renouvellement déjà réglé si un abonnement prend le relais sans trou.
    const covered = next !== null && next.startsAt.getTime() <= current.endsAt.getTime() + DAY_MS;
    return {
      ...base,
      state: current.kind === "TRIAL" ? "TRIAL" : "ACTIVE",
      canWrite: true,
      current,
      next,
      daysLeft,
      renewalDue: !covered && daysLeft <= RENEWAL_REMINDER_DAYS,
    };
  }

  const lastEnded =
    live
      .filter((s) => s.endsAt.getTime() <= t)
      .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())[0] ?? null;

  if (lastEnded) {
    const ge = graceEnd(lastEnded);
    if (t < ge.getTime()) {
      return {
        ...base,
        state: "GRACE",
        canWrite: true,
        lastEnded,
        next,
        graceEndsAt: ge,
        daysLeft: daysBetween(now, ge),
        renewalDue: true,
      };
    }
  }

  // Aucun droit en cours (échu, annulé, ou abonnement futur pas encore démarré).
  return { ...base, state: "EXPIRED", canWrite: false, lastEnded, next, renewalDue: true };
}

export async function getTenantAccess(tenantId: string, now = new Date()): Promise<TenantAccess> {
  const [tenant, subscriptions] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { status: true } }),
    prisma.subscription.findMany({ where: { tenantId } }),
  ]);
  return computeAccess(tenant?.status ?? "CANCELLED", subscriptions, now);
}

// ─── Quota de pèlerins par période d'abonnement ──────────────────────────────
//
// Un abonnement couvre une PÉRIODE (12 mois à partir de la souscription par
// défaut) : son quota s'applique aux pèlerins inscrits pendant cette période.
// Une agence qui s'abonne en octobre a donc 12 mois pleins, pas deux mois.
// La date d'inscription d'un pèlerin est son `createdAt` (même règle que le
// registre). Les pèlerins retirés du registre (active = false) libèrent leur
// place : doublons et erreurs de saisie ne doivent pas coûter de quota.

export type PeriodQuota = {
  subscription: Subscription | null;
  /** null = illimité. */
  limit: number | null;
  used: number;
  remaining: number | null;
  /** Agence antérieure au système : pas de limite tant qu'elle n'est pas régularisée. */
  unregulated: boolean;
};

/** Pèlerins inscrits pendant la période [startsAt, endsAt[ d'un abonnement. */
export function countPeriodPilgrims(tenantId: string, sub: Pick<Subscription, "startsAt" | "endsAt">) {
  return prisma.user.count({
    where: {
      tenantId,
      role: "PILGRIM",
      active: true,
      createdAt: { gte: sub.startsAt, lt: sub.endsAt },
    },
  });
}

export function periodLimit(sub: Pick<Subscription, "pilgrimQuota" | "extraPilgrims">): number | null {
  return sub.pilgrimQuota === null ? null : sub.pilgrimQuota + sub.extraPilgrims;
}

/** L'abonnement (non annulé) qui couvre une date — les périodes ne se chevauchent pas. */
export function findSubscriptionAt(subscriptions: Subscription[], date: Date) {
  const t = date.getTime();
  return (
    subscriptions.find(
      (s) => s.status === "ACTIVE" && s.startsAt.getTime() <= t && t < s.endsAt.getTime()
    ) ?? null
  );
}

/**
 * Date d'inscription donnée à un pèlerin créé depuis l'espace agence : maintenant
 * pour la saison en cours, le 2 janvier pour une saison passée (règle historique
 * du registre — voir /api/agency-admin/pilgrims).
 */
export function pilgrimRegistrationDate(selectedYear: number, now = new Date()): Date {
  return selectedYear === now.getFullYear() ? now : new Date(selectedYear, 0, 2);
}

/** Quota applicable à un pèlerin inscrit à la date `date`. */
export async function getQuotaAt(tenantId: string, date: Date): Promise<PeriodQuota> {
  const subscriptions = await prisma.subscription.findMany({ where: { tenantId } });
  if (subscriptions.length === 0) {
    return { subscription: null, limit: null, used: 0, remaining: null, unregulated: true };
  }

  const subscription = findSubscriptionAt(subscriptions, date);
  if (!subscription) {
    return { subscription: null, limit: 0, used: 0, remaining: 0, unregulated: false };
  }
  const used = await countPeriodPilgrims(tenantId, subscription);
  const limit = periodLimit(subscription);
  return {
    subscription,
    limit,
    used,
    remaining: limit === null ? null : Math.max(0, limit - used),
    unregulated: false,
  };
}

/** Période d'abonnement déjà occupée sur [startsAt, endsAt[ (hors `excludeId`). */
export function findOverlap(tenantId: string, startsAt: Date, endsAt: Date, excludeId?: string) {
  return prisma.subscription.findFirst({
    where: {
      tenantId,
      status: "ACTIVE",
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(excludeId && { id: { not: excludeId } }),
    },
  });
}

export function formatPeriod(sub: Pick<Subscription, "startsAt" | "endsAt">): string {
  const last = new Date(sub.endsAt.getTime() - 1);
  return `du ${sub.startsAt.toLocaleDateString("fr-FR")} au ${last.toLocaleDateString("fr-FR")}`;
}

// ─── Contrôles appelés par les API ───────────────────────────────────────────

export type SubscriptionBlock = {
  code: "SUBSCRIPTION_READ_ONLY" | "NO_SUBSCRIPTION" | "PILGRIM_QUOTA_REACHED";
  /** Message destiné à l'agence. */
  message: string;
};

export function readOnlyMessage(access: TenantAccess): string {
  const ended = access.lastEnded?.endsAt;
  const since = ended ? ` depuis le ${ended.toLocaleDateString("fr-FR")}` : "";
  return (
    `Votre abonnement est échu${since} : l'espace est en lecture seule. ` +
    "Vos données restent consultables. Renouvelez votre abonnement auprès de la plateforme pour reprendre la saisie."
  );
}

/**
 * Peut-on inscrire `count` nouveaux pèlerins à la date `date` ?
 * Retourne null si oui, sinon la raison du blocage.
 */
export async function checkPilgrimCapacity(
  tenantId: string,
  date: Date,
  count = 1
): Promise<SubscriptionBlock | null> {
  const access = await getTenantAccess(tenantId);
  if (!access.canWrite) {
    return { code: "SUBSCRIPTION_READ_ONLY", message: readOnlyMessage(access) };
  }

  const quota = await getQuotaAt(tenantId, date);
  if (quota.unregulated) return null;

  if (!quota.subscription) {
    return {
      code: "NO_SUBSCRIPTION",
      message: `Aucun abonnement ne couvre le ${date.toLocaleDateString("fr-FR")} : impossible d'inscrire un pèlerin à cette date.`,
    };
  }
  if (quota.limit !== null && quota.used + count > quota.limit) {
    return {
      code: "PILGRIM_QUOTA_REACHED",
      message:
        `Quota atteint : ${quota.used} / ${quota.limit} pèlerins sur votre abonnement ${formatPeriod(quota.subscription)}. ` +
        "Passez au pack supérieur auprès de la plateforme : vous ne payez que la différence.",
    };
  }
  return null;
}

// ─── Encaissement ────────────────────────────────────────────────────────────

/**
 * Montant encaissé. Les abonnements saisis avant `amountPaid` n'ont que `paidAt` :
 * ils sont considérés comme réglés en totalité.
 */
export function paidAmount(sub: Pick<Subscription, "price" | "amountPaid" | "paidAt">): number {
  if (sub.amountPaid > 0) return sub.amountPaid;
  return sub.paidAt ? sub.price : 0;
}

/** Reste à encaisser (changement de pack non réglé, abonnement à crédit…). */
export function balanceDue(sub: Pick<Subscription, "price" | "amountPaid" | "paidAt">): number {
  return Math.max(0, sub.price - paidAmount(sub));
}

// ─── Crédit SMS de la saison ─────────────────────────────────────────────────
//
// Crédit = smsIncluded (copié du pack à la vente) + extraSms (offert par la
// plateforme). Consommation = segments SMS réellement envoyés pendant la
// période, toutes sources agence confondues (automatiques + manuels) ; les
// messages de la plateforme à l'agence (source PLATFORM) ne comptent pas.
// Seuls les envois manuels/groupés sont bloqués à crédit épuisé : les SMS
// automatiques au pèlerin (bienvenue, versement) partent toujours.

const BILLED_SMS_SOURCES = ["ACCOUNT", "PAYMENT", "MANUAL"];

export function smsLimit(sub: Pick<Subscription, "smsIncluded" | "extraSms">): number | null {
  return sub.smsIncluded === null ? null : sub.smsIncluded + sub.extraSms;
}

/** Segments SMS envoyés pendant la période [startsAt, endsAt[ d'un abonnement. */
export async function countPeriodSms(
  tenantId: string,
  sub: Pick<Subscription, "startsAt" | "endsAt">
): Promise<number> {
  const agg = await prisma.smsMessage.aggregate({
    where: {
      tenantId,
      status: "SENT",
      channel: "SMS",
      source: { in: BILLED_SMS_SOURCES },
      createdAt: { gte: sub.startsAt, lt: sub.endsAt },
    },
    _sum: { segments: true },
  });
  return agg._sum.segments ?? 0;
}

export type SmsCredit = {
  subscription: Subscription | null;
  /** null = illimité. */
  limit: number | null;
  used: number;
  remaining: number | null;
  /** Consommation ≥ SMS_ALERT_RATIO du crédit. */
  low: boolean;
  /** Agence antérieure au système d'abonnement : pas de plafond. */
  unregulated: boolean;
};

/**
 * Crédit SMS en vigueur : celui de l'abonnement en cours, ou du dernier échu
 * pendant le délai de grâce (l'agence garde alors un accès complet).
 */
export async function getSmsCredit(tenantId: string, now = new Date()): Promise<SmsCredit> {
  const access = await getTenantAccess(tenantId, now);
  if (access.state === "UNREGULATED") {
    return { subscription: null, limit: null, used: 0, remaining: null, low: false, unregulated: true };
  }
  const subscription = access.current ?? (access.state === "GRACE" ? access.lastEnded : null);
  if (!subscription) {
    return { subscription: null, limit: 0, used: 0, remaining: 0, low: true, unregulated: false };
  }
  const used = await countPeriodSms(tenantId, subscription);
  const limit = smsLimit(subscription);
  return {
    subscription,
    limit,
    used,
    remaining: limit === null ? null : Math.max(0, limit - used),
    low: limit !== null && used >= limit * SMS_ALERT_RATIO,
    unregulated: false,
  };
}

/**
 * Un envoi manuel de `segments` SMS tient-il dans le crédit restant ?
 * Retourne null si oui, sinon le message à afficher à l'agence.
 */
export async function checkSmsCredit(tenantId: string, segments: number): Promise<string | null> {
  if (segments <= 0) return null;
  const credit = await getSmsCredit(tenantId);
  if (credit.remaining === null || segments <= credit.remaining) return null;
  return (
    `Crédit SMS insuffisant : cet envoi nécessite ${segments} SMS, il vous en reste ${credit.remaining} ` +
    `sur votre saison (${credit.used} / ${credit.limit} utilisés). Les SMS automatiques à vos pèlerins ` +
    "(inscription, versements) continuent. Pour vos annonces, utilisez l'e-mail ou WhatsApp, ou contactez " +
    "la plateforme pour ajouter du crédit."
  );
}

// ─── Cohérence ───────────────────────────────────────────────────────────────

/**
 * Tenant.plan est un REFLET de l'abonnement en cours (affichage, filtres) :
 * la source de vérité reste Subscription. À appeler après toute écriture.
 */
export async function syncTenantPlan(tenantId: string) {
  const subscriptions = await prisma.subscription.findMany({
    where: { tenantId, status: "ACTIVE" },
    orderBy: { endsAt: "desc" },
  });
  const now = Date.now();
  const reference =
    subscriptions.find((s) => s.startsAt.getTime() <= now && now < s.endsAt.getTime()) ??
    subscriptions[0];
  if (reference) {
    await prisma.tenant.update({ where: { id: tenantId }, data: { plan: reference.plan } });
  }
}

export function serializeSubscription(s: Subscription) {
  return {
    ...s,
    startsAt: s.startsAt.toISOString(),
    endsAt: s.endsAt.toISOString(),
    paidAt: s.paidAt?.toISOString() ?? null,
    cancelledAt: s.cancelledAt?.toISOString() ?? null,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

export type SerializedSubscription = ReturnType<typeof serializeSubscription>;

export function serializeAccess(access: TenantAccess) {
  return {
    state: access.state,
    canWrite: access.canWrite,
    daysLeft: access.daysLeft,
    renewalDue: access.renewalDue,
    graceEndsAt: access.graceEndsAt?.toISOString() ?? null,
    current: access.current ? serializeSubscription(access.current) : null,
    lastEnded: access.lastEnded ? serializeSubscription(access.lastEnded) : null,
    next: access.next ? serializeSubscription(access.next) : null,
  };
}

export type SerializedAccess = ReturnType<typeof serializeAccess>;
